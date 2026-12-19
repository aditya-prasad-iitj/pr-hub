// An in-memory stand-in for the Google services the server uses. It is strict on purpose:
// wrong range sizes throw, nested locks throw, and un-formatted cells auto-convert like real Sheets would.
const crypto = require('crypto');

function colLetters(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }

function makeGas(opts = {}) {
  const state = { email: '', tokens: {}, spreadsheets: {}, files: {}, props: {}, cache: new Map(), mails: [], triggers: [], lockHeld: false, calls: { getRange: 0, setValues: 0, getValues: 0 }, trashed: [], formulaWrites: [] };
  let gidCounter = 100;

  function convert(v, textFmt) {
    if (textFmt || typeof v !== 'string') return v;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(v + 'T00:00:00.000Z');          // Sheets turns this into a date
    if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v)) return new Date(v);                    // and this into a date-time
    if (/^\d{1,15}$/.test(v) && !/^0/.test(v)) return Number(v);                       // and this into a number
    return v;
  }

  class Range {
    constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
    getValues() { state.calls.getValues++; const out = []; for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) { const v = (this.sh.cells[this.r + i - 1] || [])[this.c + j - 1]; row.push(v === undefined ? '' : v); } out.push(row); } return out; }
    getValue() { return this.getValues()[0][0]; }
    setValues(vals) {
      state.calls.setValues++;
      if (!Array.isArray(vals) || vals.length !== this.nr || vals.some(r => !Array.isArray(r) || r.length !== this.nc)) throw new Error(`setValues dimension mismatch: range ${this.nr}x${this.nc}, data ${vals.length}x${vals[0] && vals[0].length}`);
      for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sh._set(this.r + i, this.c + j, vals[i][j]);
      return this;
    }
    setValue(v) { this.sh._set(this.r, this.c, v); return this; }
    setNumberFormat(f) { if (f === '@') this.sh.textRects.push([this.r, this.c, this.r + this.nr - 1, this.c + this.nc - 1]); return this; }
    getDataValidation() { const v = this.sh._validationAt(this.r, this.c); return v ? { getCriteriaType: () => 'VALUE_IN_LIST', getCriteriaValues: () => [v.list.slice(), true] } : null; }
    getMergedRanges() { const r2 = this.r + this.nr - 1, c2 = this.c + this.nc - 1; return this.sh.merges.filter(m => m.r1 <= r2 && m.r2 >= this.r && m.c1 <= c2 && m.c2 >= this.c).map(m => new Range(this.sh, m.r1, m.c1, m.r2 - m.r1 + 1, m.c2 - m.c1 + 1)); }
    breakApart() { const r2 = this.r + this.nr - 1, c2 = this.c + this.nc - 1; this.sh.merges = this.sh.merges.filter(m => !(m.r1 >= this.r && m.r2 <= r2 && m.c1 >= this.c && m.c2 <= c2)); return this; }
    getRow() { return this.r; } getColumn() { return this.c; } getNumRows() { return this.nr; }
  }

  class Sheet {
    constructor(ss, name, gid) { this.ss = ss; this.name = name; this.gid = gid; this.cells = []; this.textRects = []; this.maxRows = 1000; this.maxCols = 26; this.hidden = []; this.validations = []; this.merges = []; }
    _validationAt(r, c) { return this.validations.find(v => r >= v.r1 && r <= v.r2 && c >= v.c1 && c <= v.c2) || null; }
    _mergeAt(r, c) { return this.merges.find(m => r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2) || null; }
    _isText(r, c) { return this.textRects.some(t => r >= t[0] && c >= t[1] && r <= t[2] && c <= t[3]); }
    _set(r, c, v) {
      if (r > this.maxRows) this.maxRows = r;
      if (c > this.maxCols) throw new Error(`write beyond the last column (${c} > ${this.maxCols}); call insertColumnsAfter first`);
      while (this.cells.length < r) this.cells.push([]);
      const row = this.cells[r - 1]; while (row.length < c) row.push('');
      if (typeof v === 'string' && /^[=+\-@]/.test(v) && !this._isText(r, c)) state.formulaWrites.push({ sheet: this.name, r, c, v });   // real Sheets would evaluate this
      if (typeof v === 'string' && /^'[=+\-@]/.test(v)) v = v.slice(1);   // a leading apostrophe makes the cell literal text
      const val = this._validationAt(r, c);   // like Sheets with "reject input": a value outside a dropdown list fails the whole write
      if (val && v !== '' && v !== null && v !== undefined && val.list.indexOf(String(v)) < 0) throw new Error('The data you entered in cell ' + colLetters(c) + r + ' violates the data validation rules set on this cell.');
      const mg = this._mergeAt(r, c); if (mg && (mg.r1 !== r || mg.c1 !== c)) return;   // only the top-left cell of a merge keeps a value
      row[c - 1] = v === null || v === undefined ? '' : convert(v, this._isText(r, c));
    }
    getRange(r, c, nr = 1, nc = 1) { state.calls.getRange++; if (r < 1 || c < 1 || nr < 1 || nc < 1) throw new Error(`bad range ${r},${c},${nr},${nc}`); return new Range(this, r, c, nr, nc); }
    getDataRange() { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
    getLastRow() { for (let i = this.cells.length - 1; i >= 0; i--) if (this.cells[i].some(v => v !== '' && v !== undefined)) return i + 1; return 0; }
    getLastColumn() { let m = 0; this.cells.forEach(r => { for (let j = r.length - 1; j >= 0; j--) if (r[j] !== '' && r[j] !== undefined) { m = Math.max(m, j + 1); break; } }); return m; }
    getMaxRows() { return this.maxRows; }
    getMaxColumns() { return this.maxCols; }
    insertColumnsAfter(pos, n) { this.maxCols += n; }
    appendRow(arr) { const r = this.getLastRow() + 1; arr.forEach((v, j) => { if (j + 1 > this.maxCols) this.maxCols = j + 1; this._set(r, j + 1, v); }); }
    deleteRow(n) { this.cells.splice(n - 1, 1); }
    hideColumns(c, n) { this.hidden.push([c, n]); }
    setFrozenRows() {}
    getSheetId() { return this.gid; }
    getName() { return this.name; }
  }

  class Spreadsheet {
    constructor(name, id) { this.name = name; this.id = id || 'S' + crypto.randomBytes(14).toString('hex'); this.sheets = []; state.spreadsheets[this.id] = this; state.files[this.id] = this; }
    getId() { return this.id; } getName() { return this.name; } getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id + '/edit'; }
    getSheets() { return this.sheets; }
    getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
    insertSheet(n) { const s = new Sheet(this, n, gidCounter++); this.sheets.push(s); return s; }
    deleteSheet(s) { this.sheets = this.sheets.filter(x => x !== s); }
    // file API
    makeCopy(name) {
      const c = new Spreadsheet(name || 'Copy of ' + this.name);
      this.sheets.forEach(s => { const n = c.insertSheet(s.name); n.cells = JSON.parse(JSON.stringify(s.cells, (k, v) => v)); n.maxCols = s.maxCols; n.maxRows = s.maxRows; n.textRects = s.textRects.map(t => t.slice()); n.validations = JSON.parse(JSON.stringify(s.validations)); n.merges = JSON.parse(JSON.stringify(s.merges)); });
      return c;
    }
    setTrashed(b) { if (b) state.trashed.push(this.id); }
  }

  const SpreadsheetApp = {
    create: (n) => new Spreadsheet(n),
    openById: (id) => { if (!state.spreadsheets[id]) throw new Error('No spreadsheet ' + id); return state.spreadsheets[id]; }
  };
  const DriveApp = {
    getFileById: (id) => { if (!state.files[id]) throw new Error('No access to file ' + id); return state.files[id]; },
    getFolderById: (id) => ({ id })
  };
  const LockService = { getScriptLock: () => ({
    waitLock() { if (state.lockHeld) throw new Error('NESTED LOCK: waitLock while this execution already holds the lock'); state.lockHeld = true; },
    tryLock() { if (state.lockHeld) return false; state.lockHeld = true; return true; },
    releaseLock() { state.lockHeld = false; } }) };
  const CacheService = { getScriptCache: () => ({
    get: k => (state.cache.has(k) ? state.cache.get(k) : null),
    getAll: ks => { const o = {}; ks.forEach(k => { if (state.cache.has(k)) o[k] = state.cache.get(k); }); return o; },
    put: (k, v) => { if (String(v).length > 102400) throw new Error('value too large'); state.cache.set(k, String(v)); },
    putAll: (m) => { Object.keys(m).forEach(k => { if (String(m[k]).length > 102400) throw new Error('value too large'); state.cache.set(k, String(m[k])); }); },
    remove: k => state.cache.delete(k), removeAll: ks => ks.forEach(k => state.cache.delete(k)) }) };
  const PropertiesService = { getScriptProperties: () => ({ getProperty: k => (k in state.props ? state.props[k] : null), setProperty: (k, v) => { state.props[k] = v; } }) };
  const Session = { getActiveUser: () => ({ getEmail: () => state.email }), getEffectiveUser: () => ({ getEmail: () => 'pr-account@iitj.ac.in' }) };
  const Utilities = { getUuid: () => crypto.randomUUID(), DigestAlgorithm: { SHA_256: 'sha256' },
    computeDigest: (alg, s) => Array.from(crypto.createHash(alg).update(String(s)).digest()).map(b => (b > 127 ? b - 256 : b)),
    base64EncodeWebSafe: (bytes) => Buffer.from(bytes.map(b => (b < 0 ? b + 256 : b))).toString('base64').replace(/\+/g, '-').replace(/\//g, '_') };
  // Google's tokeninfo endpoint: tests register fake tokens in state.tokens[token] = payload
  const UrlFetchApp = { fetch: (url) => {
    state.calls.fetch = (state.calls.fetch || 0) + 1;
    const m = /id_token=([^&]+)/.exec(url), t = m && decodeURIComponent(m[1]), p = t && state.tokens[t];
    return { getResponseCode: () => (p ? 200 : 400), getContentText: () => JSON.stringify(p || { error: 'invalid_token' }) };
  } };
  const MailApp = { sendEmail: (to, subject, body) => state.mails.push({ to, subject, body }) };
  const ScriptApp = {
    getProjectTriggers: () => state.triggers,
    deleteTrigger: t => { state.triggers = state.triggers.filter(x => x !== t); },
    newTrigger: (fn) => { const t = { fn, kind: 'time', source: '', getHandlerFunction() { return fn; }, getTriggerSourceId() { return t.source; } };
      const b = { forSpreadsheet: id => { t.source = id; t.kind = 'sheet'; return b; }, onEdit: () => b, timeBased: () => b, everyMinutes: () => b, atHour: () => b, everyDays: () => b, create: () => { state.triggers.push(t); return t; } }; return b; }
  };
  const HtmlService = { createTemplateFromFile: () => ({ evaluate: () => ({ setTitle() { return this; }, addMetaTag() { return this; }, setXFrameOptionsMode() { return this; } }) }), XFrameOptionsMode: { ALLOWALL: 1 }, createHtmlOutputFromFile: () => ({ getContent: () => '' }) };
  const ContentService = { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) };

  return { state, globals: { UrlFetchApp, SpreadsheetApp, DriveApp, LockService, CacheService, PropertiesService, Session, Utilities, MailApp, ScriptApp, HtmlService, ContentService }, Spreadsheet };
}
module.exports = { makeGas, colLetters };
