/**
 * store.gs — the PR Hub spreadsheet as a small database, plus locking and chunked caching.
 */

var _hub = null;
var _settings = null;

function resetRuntime_() { _hub = null; _settings = null; }

function hub_() {
  if (!_hub) {
    var id = PropertiesService.getScriptProperties().getProperty('HUB_ID');
    if (!id) fail_('NO_HUB', 'The PR Hub is not set up yet. Run runSetup() once from the Apps Script editor.');
    _hub = SpreadsheetApp.openById(id);
  }
  return _hub;
}

function tab_(name) {
  var s = hub_().getSheetByName(name);
  if (!s) fail_('NO_TAB', 'The PR Hub is missing the tab ' + name + '. Run runSetup() again.');
  return s;
}

/** Text typed by people must never become a spreadsheet formula (=IMPORTXML(...), =HYPERLINK(...)). */
function safeCell_(v) {
  var s = v === null || v === undefined ? '' : String(v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function cellStr_(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

/** All rows of a hub tab as objects. _row is the 1-based sheet row. */
/* Users and Settings are read on every call; keep a 30 s copy in the script cache, dropped on every write. */
var CACHED_TABS = { Users: 1, Settings: 1, Sheets: 1, Colleges: 1 };
function rowsKey_(name) { return 'rows:' + name; }
function bustRows_(name) {
  if (!CACHED_TABS[name]) return;
  try { CacheService.getScriptCache().remove(rowsKey_(name)); } catch (e) { /* cache is optional */ }
  if (name === 'Settings') _settings = null;
}
function rows_(name) {
  if (CACHED_TABS[name]) {
    try {
      var hit = CacheService.getScriptCache().get(rowsKey_(name));
      if (hit) return JSON.parse(hit);
    } catch (e) { /* fall through to the sheet */ }
    var fresh = readRows_(name);
    try { var str = JSON.stringify(fresh); if (str.length < 90000) CacheService.getScriptCache().put(rowsKey_(name), str, 30); } catch (e) { /* too big or cache down */ }
    return fresh;
  }
  return readRows_(name);
}
function readRows_(name) {
  var sh = tab_(name), cols = SCHEMA[name], last = sh.getLastRow();
  if (last < 2) return [];
  var vals = sh.getRange(2, 1, last - 1, cols.length).getValues();
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    var o = { _row: i + 2 }, empty = true;
    for (var j = 0; j < cols.length; j++) { o[cols[j]] = cellStr_(vals[i][j]); if (o[cols[j]] !== '') empty = false; }
    if (!empty) out.push(o);
  }
  return out;
}

function rowValues_(name, obj) {
  return SCHEMA[name].map(function (c) { return obj[c] === undefined || obj[c] === null ? '' : obj[c]; });
}

function append_(name, obj) {
  // setValues on a text-formatted row, not appendRow: appendRow parses "+91..." into a number and ISO times into dates
  var sh = tab_(name), cols = SCHEMA[name], r = sh.getLastRow() + 1;
  var range = sh.getRange(r, 1, 1, cols.length);
  range.setNumberFormat('@');
  range.setValues([rowValues_(name, obj)]);
  bustRows_(name);
  return obj;
}

function appendMany_(name, objs) {
  if (!objs.length) return;
  var sh = tab_(name), cols = SCHEMA[name];
  var start = sh.getLastRow() + 1;
  var range = sh.getRange(start, 1, objs.length, cols.length);
  range.setNumberFormat('@');
  range.setValues(objs.map(function (o) { return rowValues_(name, o); }));
  bustRows_(name);
}

function update_(name, rowNum, patch) {
  var sh = tab_(name), cols = SCHEMA[name];
  var range = sh.getRange(rowNum, 1, 1, cols.length);
  var cur = range.getValues()[0];
  cols.forEach(function (c, j) { if (patch[c] !== undefined) cur[j] = patch[c]; });
  range.setValues([cur]);
  bustRows_(name);
}

function settings_() {
  if (_settings) return _settings;
  var s = Object.assign({}, DEFAULT_SETTINGS);
  rows_('Settings').forEach(function (r) { if (r.key) s[r.key] = r.value; });
  _settings = s;
  return s;
}

function setSetting_(key, value) {
  var rows = rows_('Settings'), hit = rows.filter(function (r) { return r.key === key; })[0];
  if (hit) update_('Settings', hit._row, { value: value }); else append_('Settings', { key: key, value: value });
  _settings = null;
}

function adminList_() {
  return String(settings_().admin_rolls || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
}

/** Run fn while holding the script lock; at most ~100 simultaneous users, writes are short. */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(LOCK_WAIT_MS); } catch (e) { fail_('BUSY', 'The site is busy right now. Please try again in a few seconds.'); }
  try { return fn(); } finally { lock.releaseLock(); }
}

/* In test mode an admin may act as someone else; their own roll is kept in the log's source column. */
var _actingAdmin = '';
function logSource_() { return _actingAdmin ? 'test:' + _actingAdmin : 'site'; }
function log_(entry) {
  append_('Log', Object.assign({ ts: nowIso_(), source: logSource_() }, entry));
}
function logMany_(entries) {
  var ts = nowIso_();
  appendMany_('Log', entries.map(function (e) { return Object.assign({ ts: ts, source: logSource_() }, e); }));
}

// ---- chunked cache (CacheService values are limited to 100 KB each) ----
var CHUNK = 90000;

function cachePutBig_(key, str, ttl) {
  var c = CacheService.getScriptCache(), n = Math.max(1, Math.ceil(str.length / CHUNK));
  var map = {};
  for (var i = 0; i < n; i++) map[key + ':' + i] = str.slice(i * CHUNK, (i + 1) * CHUNK);
  map[key + ':n'] = String(n);
  try { c.putAll(map, ttl); } catch (e) { /* too big or cache full: skip, reads fall back to the sheet */ }
}

function cacheGetBig_(key) {
  var c = CacheService.getScriptCache(), n = c.get(key + ':n');
  if (!n) return null;
  var keys = []; for (var i = 0; i < +n; i++) keys.push(key + ':' + i);
  var got = c.getAll(keys), out = '';
  for (var j = 0; j < keys.length; j++) { if (got[keys[j]] === undefined || got[keys[j]] === null) return null; out += got[keys[j]]; }
  return out;
}

function cacheDel_(key) {
  var c = CacheService.getScriptCache(), n = c.get(key + ':n');
  var keys = [key + ':n']; for (var i = 0; i < +(n || 0); i++) keys.push(key + ':' + i);
  c.removeAll(keys);
}

// ---- setup (run once from the editor) ----
function ensureSchema_(ss) {
  Object.keys(SCHEMA).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    var cols = SCHEMA[name];
    sh.getRange(1, 1, 1, cols.length).setValues([cols]);
    sh.setFrozenRows(1);
    // plain text everywhere so '2026-12-20' and phone numbers are never turned into dates or numbers
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');
  });
  var first = ss.getSheetByName('Sheet1');
  if (first && ss.getSheets().length > 1) ss.deleteSheet(first);
}

function setupHub_(adminRolls) {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('HUB_ID'), ss;
  if (id) ss = SpreadsheetApp.openById(id);
  else { ss = SpreadsheetApp.create('Prometeo PR Hub (do not edit by hand)'); props.setProperty('HUB_ID', ss.getId()); }
  ensureSchema_(ss);
  resetRuntime_();
  var have = {};
  rows_('Settings').forEach(function (r) { have[r.key] = true; });
  Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
    if (have[k]) return;
    append_('Settings', { key: k, value: k === 'admin_rolls' ? adminRolls : DEFAULT_SETTINGS[k] });
  });
  if (adminRolls && have.admin_rolls) setSetting_('admin_rolls', adminRolls);
  return ss.getUrl();
}

/** Run this once from the editor. Returns nothing; check Execution log for the Hub link. */
function runSetup() {
  var url = setupHub_(ADMIN_ROLLS_AT_SETUP);
  console.log('PR Hub ready: ' + url);
  return url;
}
