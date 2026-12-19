/**
 * sheets.gs — adding a sheet: copy first, inspect the copy, confirm the column mapping, register, master row.
 * The site only ever works on the copy. The original is read once, to copy it.
 */

function tabByGid_(ss, gid) {
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) if (String(sheets[i].getSheetId()) === String(gid)) return sheets[i];
  return null;
}

/** Step 1: copy the pasted sheet, and inspect every tab of the copy (counts only, phones masked). */
function api_addSheetStart(ctx, a) {
  var m = need_(ctx, 'addSheet');
  var id = extractSheetId(a && a.url);
  if (!id) fail_('BAD_LINK', 'Paste the full Google Sheets link.');
  var same = rows_('Sheets').filter(function (s) { return extractSheetId(s.original_url) === id; });
  var dup = same.filter(function (s) { return s.status === 'active'; })[0];
  if (dup) fail_('DUPLICATE', 'This sheet is already on the site as "' + dup.name + '". Its working copy: ' + dup.copy_url);
  // an earlier attempt that never finished: carry on with its copy instead of making another
  var draft = same.filter(function (s) { return s.status === 'draft'; }).pop();
  if (draft) {
    try { openCopy_(draft.copy_id); return { copy_id: draft.copy_id, copy_url: draft.copy_url, name: draft.name, resumed: true, tabs: inspectCopy_(draft.copy_id) }; }
    catch (e) { /* the old copy is gone: make a new one */ }
  }
  var file;
  try { file = DriveApp.getFileById(id); }
  catch (e) { fail_('NO_ACCESS', 'The shared PR account cannot open this sheet. Share it with the PR account (view access is enough) and try again.'); }
  var name = String((a && a.name) || file.getName()).trim().slice(0, 80);
  var section = String((a && a.section) || 'FOR VOLUNTEERS').slice(0, 40);
  var copyName = name + ' (PR copy ' + today_() + ')';
  var folderId = settings_().copies_folder_id, copy;
  copy = folderId ? file.makeCopy(copyName, DriveApp.getFolderById(folderId)) : file.makeCopy(copyName);
  append_('Sheets', { copy_id: copy.getId(), name: name, section: section, original_url: a.url, copy_url: copy.getUrl(), added_by: m.roll, added_at: nowIso_(), status: 'draft' });
  return { copy_id: copy.getId(), copy_url: copy.getUrl(), name: name, tabs: inspectCopy_(copy.getId()) };
}

function inspectCopy_(copyId) {
  var ss = openCopy_(copyId), out = [];
  ss.getSheets().forEach(function (sh) {
    var last = sh.getLastRow(), width = sh.getLastColumn();
    var t = { gid: String(sh.getSheetId()), title: sh.getName(), looksLikeLeads: false, rows: Math.max(0, last - 1) };
    if (last >= 2 && width >= 2) {
      var vals = sh.getRange(1, 1, Math.min(last, 20000), width).getValues();
      var g = guessHeaderRow(vals), det = detectHeaderMap(vals[g.index]);
      var data = vals.slice(g.index + 1);
      t.headerRow = g.index + 1; t.map = det.map; t.unmapped = det.unmapped; t.verify = verifyRows(data, det.map);
      t.looksLikeLeads = det.map.name !== undefined && det.map.contact !== undefined && t.verify.rows >= 1;
      t.sample = data.slice(0, 2).map(function (r) {
        return { name: det.map.name !== undefined ? cellStr_(r[det.map.name]).split(' ')[0] : '', contact: det.map.contact !== undefined ? maskPhone(r[det.map.contact]) : '' };
      });
      t.header = vals[g.index].map(cellStr_);
    }
    out.push(t);
  });
  return out;
}

/**
 * Step 2: register the chosen tabs of the copy.
 * tabs: [{ gid, include, collegeName, headerRow, map }]
 */
function api_addSheetConfirm(ctx, a) {
  var m = need_(ctx, 'addSheet');
  return withLock_(function () {
    var srow = rows_('Sheets').filter(function (s) { return s.copy_id === a.copy_id; })[0];
    if (!srow) fail_('NO_COPY', 'Start again: this copy was not found.');
    if (srow.status === 'active') fail_('ALREADY', 'This sheet was already confirmed.');
    var ss = openCopy_(a.copy_id), report = [], made = [];
    try {
      (a.tabs || []).filter(function (t) { return t.include; }).forEach(function (t) {
        var sh = tabByGid_(ss, t.gid);
        if (!sh) fail_('NO_TAB', 'A chosen tab no longer exists.');
        try { report.push(importTab_(sh, t, srow, m, a.copy_id, made)); }
        catch (e) {
          if (e && e.appError) throw e;
          fail_('IMPORT_FAILED', 'Could not add "' + sh.getName() + '": ' + sheetErrorText_(e) + ' Nothing from this attempt was kept; fix it or untick that tab, then try again.');
        }
      });
    } catch (e) {
      // all or nothing: colleges registered in this attempt are switched off again
      var cols = rows_('Colleges');
      made.forEach(function (id) { var c = cols.filter(function (x) { return x.college_id === id; })[0]; if (c) update_('Colleges', c._row, { status: 'failed' }); });
      throw e;
    }
    if (!report.length) fail_('NOTHING', 'Choose at least one tab to add.');
    update_('Sheets', srow._row, { status: 'active' });
    writeMaster_(srow, m.roll);
    registerEditTrigger_(a.copy_id);
    return { copy_id: a.copy_id, colleges: report };
  });
}

/**
 * Step 2, one tab per call so each call is short and the screen can show progress.
 * Calling it again for a tab that is already added returns that tab's result instead of adding it twice.
 */
function api_addSheetTab(ctx, a) {
  var m = need_(ctx, 'addSheet');
  return withLock_(function () {
    var srow = rows_('Sheets').filter(function (s) { return s.copy_id === a.copy_id; })[0];
    if (!srow) fail_('NO_COPY', 'Start again: this copy was not found.');
    var t = a.tab || {};
    var have = rows_('Colleges').filter(function (c) { return c.copy_id === a.copy_id && c.tab_gid === String(t.gid) && c.status === 'active'; })[0];
    if (have) return { collegeId: have.college_id, college: have.college_name, leads: +have.leads || 0, already: true, statusesFixed: 0, statusesUnknown: 0, linkedAH: 0, linkedVolunteers: 0, unmatchedNames: [], addedColumns: [] };
    var sh = tabByGid_(openCopy_(a.copy_id), t.gid);
    if (!sh) fail_('NO_TAB', 'A chosen tab no longer exists.');
    var made = [];
    try { return importTab_(sh, t, srow, m, a.copy_id, made); }
    catch (e) {
      var cols = rows_('Colleges');
      made.forEach(function (id) { var c = cols.filter(function (x) { return x.college_id === id; })[0]; if (c) update_('Colleges', c._row, { status: 'failed' }); });
      if (e && e.appError) throw e;
      fail_('IMPORT_FAILED', 'Could not add "' + sh.getName() + '": ' + sheetErrorText_(e));
    }
  });
}

/** Step 3: after the tabs are in, mark the sheet active, write the master row and start watching hand edits. */
function api_addSheetFinish(ctx, a) {
  var m = need_(ctx, 'addSheet');
  return withLock_(function () {
    var srow = rows_('Sheets').filter(function (s) { return s.copy_id === a.copy_id; })[0];
    if (!srow) fail_('NO_COPY', 'Start again: this copy was not found.');
    var cols = rows_('Colleges').filter(function (c) { return c.copy_id === a.copy_id && c.status === 'active'; });
    if (!cols.length) fail_('NOTHING', 'No tab was added, so there is nothing to finish.');
    if (srow.status !== 'active') {
      update_('Sheets', srow._row, { status: 'active' });
      writeMaster_(srow, m.roll);
      registerEditTrigger_(a.copy_id);
    }
    return { copy_id: a.copy_id, copy_url: srow.copy_url, colleges: cols.length };
  });
}

/** One tab of a working copy becomes a college. Safe to run again on the same tab after a failed attempt. */
function importTab_(sh, t, srow, m, copyId, made) {
  var map = {}, hr = Math.floor(Number(t.headerRow));
  Object.keys(t.map || {}).forEach(function (k) { var n = Math.floor(Number(t.map[k])); if (HEADER_ALIASES[k] && n >= 0) map[k] = n; });
  if (!(hr >= 1) || map.name === undefined || map.contact === undefined || !(map.name >= 0) || !(map.contact >= 0)) {
    fail_('BAD_MAP', 'Choose the Name and Contact columns for "' + sh.getName() + '".');
  }
  var collegeName = normalizeName(t.collegeName || sh.getName()).slice(0, 60);
  if (activeColleges_().some(function (c) { return nameKey(c.college_name) === nameKey(collegeName); })) {
    collegeName = collegeName + ' (' + srow.name.slice(0, 20) + ')';
  }
  var width = Math.max(1, sh.getLastColumn());
  var header = sh.getRange(hr, 1, 1, width).getValues()[0].map(cellStr_);
  var at = header.indexOf(LEAD_HIDDEN_HEADERS[0]), lastCol, added = [];
  var titles = { status: 'Status', remarks: 'Remarks', volunteer: 'Volunteer', ah: 'AH' };
  if (at >= 0) {
    // an earlier attempt already added the hidden columns: reuse them
    lastCol = at;
    ['status', 'remarks', 'volunteer', 'ah'].forEach(function (f) {
      if (map[f] === undefined) { var i = header.map(function (h) { return h.trim().toLowerCase(); }).indexOf(titles[f].toLowerCase()); if (i >= 0 && i < at) map[f] = i; }
    });
    if (['status', 'remarks', 'volunteer', 'ah'].some(function (f) { return map[f] === undefined; })) fail_('BAD_MAP', 'Choose the Status, Remarks, Volunteer and AH columns for "' + sh.getName() + '".');
  } else {
    lastCol = sh.getLastColumn();
    ['status', 'remarks', 'volunteer', 'ah'].forEach(function (f) { if (map[f] === undefined) { map[f] = lastCol; lastCol++; added.push(f); } });
    var need = lastCol + LEAD_HIDDEN_HEADERS.length;
    if (sh.getMaxColumns() < need) sh.insertColumnsAfter(sh.getMaxColumns(), need - sh.getMaxColumns());
    added.forEach(function (f) { sh.getRange(hr, map[f] + 1).setValue(titles[f]); });
    sh.getRange(hr, lastCol + 1, 1, LEAD_HIDDEN_HEADERS.length).setValues([LEAD_HIDDEN_HEADERS]);
  }
  HIDDEN_KEYS.forEach(function (k, i) { map[k] = lastCol + i; });
  // plain text, so '2026-12-20' follow-up dates and ISO times are never turned into dates by Sheets
  sh.getRange(1, lastCol + 1, sh.getMaxRows(), LEAD_HIDDEN_HEADERS.length).setNumberFormat('@');
  sh.hideColumns(lastCol + 1, LEAD_HIDDEN_HEADERS.length);
  unmergeFillDown_(sh, hr, [map.ah, map.volunteer, map.status, map.remarks]);
  map.statusLabels = sheetStatusWords_(sh, hr, map.status);
  var col = { college_id: uid_('C'), tab_gid: String(sh.getSheetId()), copy_id: copyId, college_name: collegeName, header_row: String(hr),
    column_map: JSON.stringify(map), status: 'active', last_sync_at: nowIso_(), leads: '0' };
  append_('Colleges', col);
  made.push(col.college_id);
  var created = ensureLeadIds_(col);
  var fixed = normalizeStatusColumn_(col);
  var linked = relinkNames_(col);
  var leads = readLeads_(col, true);
  // statuses that already exist are a baseline, so they never count as today's calls
  logMany_(leads.filter(function (l) { return l.status; }).map(function (l) {
    return { actor_roll: 'import', action: 'baseline', college_id: col.college_id, lead_id: l.leadId, field: 'status', old: '', new: l.status, source: 'import' };
  }));
  update_('Colleges', rows_('Colleges').filter(function (c) { return c.college_id === col.college_id; })[0]._row, { leads: String(leads.length) });
  log_({ actor_roll: m.roll, action: 'add_college', college_id: col.college_id, field: 'leads', new: String(leads.length) });
  return { collegeId: col.college_id, college: collegeName, leads: leads.length, newIds: created, statusesFixed: fixed.fixed, statusesUnknown: fixed.unknown,
    linkedAH: linked.ah, linkedVolunteers: linked.vol, unmatchedNames: linked.unmatched, addedColumns: added };
}

/** Sheets often merge the AH cell down a whole block of rows. Split those merges and repeat the name on every row. */
function unmergeFillDown_(sh, hr, cols) {
  var last = sh.getLastRow();
  if (last <= hr) return;
  cols.forEach(function (c) {
    if (c === undefined || c < 0) return;
    var range = sh.getRange(hr + 1, c + 1, last - hr, 1), merged = range.getMergedRanges();
    merged.forEach(function (mr) {
      var v = mr.getValues()[0][0];
      mr.breakApart();
      var n = mr.getNumRows(), fill = [];
      for (var i = 0; i < n; i++) fill.push([v]);
      sh.getRange(mr.getRow(), mr.getColumn(), n, 1).setValues(fill);
    });
  });
}

/** The words this sheet uses for results: from the Status dropdown if it has one, otherwise from the values already typed. */
function sheetStatusWords_(sh, hr, c) {
  var options = [];
  try {
    var rule = sh.getRange(hr + 1, c + 1).getDataValidation();
    if (rule) {
      var type = String(rule.getCriteriaType()), vals = rule.getCriteriaValues() || [];
      if (type === 'VALUE_IN_LIST') options = (vals[0] || []).slice();
      else if (type === 'VALUE_IN_RANGE' && vals[0] && vals[0].getValues) vals[0].getValues().forEach(function (r) { options = options.concat(r); });
    }
  } catch (e) { options = []; }
  // without a dropdown our own spelling is safe (Sheets compares text without case in colour rules)
  return options.length ? statusVocab(options) : {};
}

/** A Sheets error turned into a sentence a Head can act on. */
function sheetErrorText_(e) {
  var msg = String((e && e.message) || e || '');
  if (/data validation/i.test(msg)) return 'a dropdown in the sheet rejected a value (' + msg.replace(/^.*?cell\s+/i, 'cell ').replace(/\s*violates.*$/, '') + '). Check that the Status dropdown has options for Interested, Follow up, Busy and Not interested.';
  if (/protected/i.test(msg)) return 'part of the sheet is protected. Give the PR account edit access to the whole copy.';
  return msg.slice(0, 200);
}

/** Rewrite typo'd statuses ("Intrested ") to the canonical label. Unknown text is left alone and counted. */
function normalizeStatusColumn_(col) {
  var map = JSON.parse(col.column_map), sh = openTab_(col), hr = +col.header_row, last = sh.getLastRow();
  if (last <= hr) return { fixed: 0, unknown: 0 };
  var range = sh.getRange(hr + 1, map.status + 1, last - hr, 1), vals = range.getValues(), fixed = 0, unknown = 0;
  vals.forEach(function (r) {
    var raw = cellStr_(r[0]), code = normalizeStatus(raw);
    if (code === null) { unknown++; return; }
    var label = labelFor(map, code);
    if (label !== raw) { r[0] = label; fixed++; }
  });
  if (fixed) range.setValues(vals);
  return { fixed: fixed, unknown: unknown };
}

/** Pick the single user a typed name refers to, or null when none or several match. */
function resolveName_(text, users, roles) {
  var q = nameKey(text);
  if (!q) return null;
  var hits = searchPeople(users, text, { roles: roles, statuses: ['active'], limit: 5 }).filter(function (p) { return p.score >= 80; });
  return hits.length === 1 ? hits[0] : null;
}

/** Existing sheets already have names in the AH and Volunteer columns. Turn unambiguous names into rolls. Never clears anything. */
function relinkNames_(col) {
  var leads = readLeads_(col, true), users = rows_('Users'), byRoll = {};
  users.forEach(function (u) { byRoll[u.roll] = u; });
  var patches = [], cache = {}, unmatched = {}, ah = 0, vol = 0;
  function lookup(text, roles) {
    var k = roles.join(',') + '|' + nameKey(text);
    if (!(k in cache)) cache[k] = resolveName_(text, users, roles);
    return cache[k];
  }
  leads.forEach(function (l) {
    var p = { leadId: l.leadId }, changed = false;
    if (!l.ahRoll && l.ahName) {
      var r = lookup(l.ahName, ['ah']);
      if (r) { p.ahRoll = r.roll; changed = true; ah++; } else unmatched[l.ahName] = (unmatched[l.ahName] || 0) + 1;
    }
    if (!l.volRoll && l.volName) {
      var v = lookup(l.volName, ['volunteer']);
      if (v) {
        p.volRoll = v.roll; changed = true; vol++;
        if (!l.ahRoll && !p.ahRoll && byRoll[v.roll] && byRoll[v.roll].ah_roll) p.ahRoll = byRoll[v.roll].ah_roll;
      } else unmatched[l.volName] = (unmatched[l.volName] || 0) + 1;
    }
    if (changed) { p.updatedAt = nowIso_(); patches.push(p); }
  });
  applyPatches_(col, patches);
  var list = Object.keys(unmatched).map(function (n) { return { name: n, count: unmatched[n] }; })
    .sort(function (x, y) { return y.count - x.count; }).slice(0, 10);
  return { ah: ah, vol: vol, unmatched: list };
}

/** Heads can run this after more people have registered. */
function api_relinkNames(ctx, a) {
  need_(ctx, 'addSheet');
  return withLock_(function () {
    var col = collegeById_(String(a && a.collegeId || ''));
    return relinkNames_(col);
  });
}

/** Record the copy in the team's master sheet, if one is configured. The hub's Sheets tab always has it. */
function writeMaster_(srow, byRoll) {
  var id = settings_().master_sheet_id;
  if (!id) return false;
  try {
    var ss = SpreadsheetApp.openById(id), sh = ss.getSheetByName('PR copies') || ss.insertSheet('PR copies');
    if (sh.getLastRow() === 0) sh.appendRow(['Name', 'Section', 'Original sheet', 'Working copy', 'Added by', 'Added on']);
    sh.appendRow([srow.name, srow.section, srow.original_url, srow.copy_url, byRoll, today_()].map(function (v) { return safeCell_(v); }));
    return true;
  } catch (e) {
    console.error('master sheet write failed: ' + e);
    return false;
  }
}
