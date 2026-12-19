/**
 * triggers.gs — keeping the site and the sheets in step, backups, and error emails.
 * onEdit does NOT fire for edits made by the script itself, so the site's own writes never loop.
 * Edits made by people in a sheet are picked up by onSheetEdit (right away) and by reconcileAll (every 10 minutes).
 * Conflict rule: the latest edit wins. The overwritten value stays in the Log.
 */

function safeRun_(name, fn) {
  try { return fn(); }
  catch (e) {
    // "busy" only means another change held the lock; the next run catches up, so it is not worth an email
    if (e && e.appError && e.code === 'BUSY') { console.log(name + ' skipped: busy'); return null; }
    var msg = (e && e.message) || (e && e.message === undefined && e.appError ? e.code + ': ' + e.message : String(e));
    console.error(name + ' failed: ' + msg);
    try {
      // at most one email per kind of error per hour
      var key = 'mail:' + name + ':' + String(msg).slice(0, 80), cache = CacheService.getScriptCache();
      if (cache.get(key)) return null;
      cache.put(key, '1', 3600);
      var to = settings_().error_email || Session.getEffectiveUser().getEmail();
      if (to) MailApp.sendEmail(to, 'PR Hub error in ' + name, msg + '\n\n' + ((e && e.stack) || ''));
    } catch (e2) { /* email quota or no address: the execution log still has it */ }
    return null;
  }
}

/** Compare the sheet with what the site last knew. Log changes people made by hand. Fix status typos. */
function reconcileCollege_(col) {
  var cmap = JSON.parse(col.column_map);
  var added = ensureLeadIds_(col);
  var leads = readLeads_(col, true);
  var users = rows_('Users');
  var last = {};
  logTail_(60000).forEach(function (e) {
    if ((e.action === 'status' || e.action === 'baseline') && e.college_id === col.college_id) last[e.lead_id] = e.new;
  });
  var now = nowIso_(), patches = [], entries = [], statusChanges = 0, assignChanges = 0;
  leads.forEach(function (l) {
    var p = { leadId: l.leadId }, changed = false;
    var code = normalizeStatus(l.statusText);
    if (code !== null) {
      var known = last[l.leadId] || '';
      if (code !== known) {
        entries.push({ actor_roll: l.volRoll || l.ahRoll || 'sheet', action: 'status', college_id: col.college_id, lead_id: l.leadId, field: 'status', old: known, new: code, source: 'sheet' });
        p.updatedAt = now; changed = true; statusChanges++;
      }
      if (code && labelFor(cmap, code) !== l.statusText) { p.status = code; changed = true; }
    }
    // a person cleared the Volunteer or AH name by hand: free the lead, but only if it was never called
    if (l.volRoll && !l.volName && !l.status) {
      p.volRoll = ''; p.updatedAt = now; changed = true; assignChanges++;
      entries.push({ actor_roll: 'sheet', action: 'sheet_unassign', college_id: col.college_id, lead_id: l.leadId, field: 'volRoll', old: l.volRoll, new: '', source: 'sheet' });
    }
    if (!l.volRoll && l.volName) {
      var v = resolveName_(l.volName, users, ['volunteer']);
      if (v) { p.volRoll = v.roll; p.updatedAt = now; changed = true; assignChanges++; if (!l.ahRoll && v.ah_roll) p.ahRoll = v.ah_roll; }
    }
    if (!l.ahRoll && l.ahName) {
      var h = resolveName_(l.ahName, users, ['ah']);
      if (h) { p.ahRoll = h.roll; p.updatedAt = now; changed = true; assignChanges++; }
    }
    if (changed) patches.push(p);
  });
  if (patches.length) applyPatches_(col, patches);
  if (entries.length) logMany_(entries);
  var row = rows_('Colleges').filter(function (c) { return c.college_id === col.college_id; })[0];
  update_('Colleges', row._row, { last_sync_at: now, leads: String(leads.length) });
  return { added: added, statusChanges: statusChanges, assignChanges: assignChanges };
}

function reconcileAll() {
  return safeRun_('reconcileAll', function () {
    resetRuntime_();
    var out = [];
    activeColleges_().forEach(function (col) {
      try { out.push(withLock_(function () { return reconcileCollege_(col); })); }
      catch (e) { if (e && e.appError && e.code === 'BUSY') { out.push({ skipped: col.college_id }); return; } throw e; }
    });
    return out;
  });
}

/** Installable onEdit trigger, one per working copy. */
function onSheetEdit(e) {
  safeRun_('onSheetEdit', function () {
    resetRuntime_();
    var id = e && e.source && e.source.getId();
    if (!id) return;
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(3000)) return; // busy: the 10 minute reconcile will catch it
    try {
      activeColleges_().filter(function (c) { return c.copy_id === id; }).forEach(function (c) {
        var sheetId = e.range && e.range.getSheet ? String(e.range.getSheet().getSheetId()) : c.tab_gid;
        if (sheetId === String(c.tab_gid)) reconcileCollege_(c);
      });
    } finally { lock.releaseLock(); }
  });
}

function registerEditTrigger_(copyId) {
  try {
    var have = ScriptApp.getProjectTriggers().some(function (t) {
      return t.getHandlerFunction() === 'onSheetEdit' && t.getTriggerSourceId() === copyId;
    });
    if (!have) ScriptApp.newTrigger('onSheetEdit').forSpreadsheet(copyId).onEdit().create();
    return true;
  } catch (e) {
    console.error('could not create the edit trigger for ' + copyId + ': ' + e);
    return false;
  }
}

/** Run once from the editor after runSetup(): timers, plus an edit trigger for each working copy. */
function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var f = t.getHandlerFunction();
    if (f === 'reconcileAll' || f === 'dailyBackup') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('reconcileAll').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('dailyBackup').timeBased().atHour(2).everyDays(1).create();
  rows_('Sheets').filter(function (s) { return s.status === 'active'; }).forEach(function (s) { registerEditTrigger_(s.copy_id); });
}

function backupFile_(fileId, label, keepKey, keep) {
  var file = DriveApp.getFileById(fileId), folderId = settings_().backups_folder_id;
  var copyName = label + ' backup ' + today_();
  var copy = folderId ? file.makeCopy(copyName, DriveApp.getFolderById(folderId)) : file.makeCopy(copyName);
  var props = PropertiesService.getScriptProperties();
  var list = JSON.parse(props.getProperty(keepKey) || '[]');
  list.push(copy.getId());
  while (list.length > keep) {
    try { DriveApp.getFileById(list.shift()).setTrashed(true); } catch (e) { /* already gone */ }
  }
  props.setProperty(keepKey, JSON.stringify(list));
  return copy;
}

function dailyBackup() {
  return safeRun_('dailyBackup', function () {
    resetRuntime_();
    var keep = +settings_().backups_kept || 7, done = 0;
    rows_('Sheets').filter(function (s) { return s.status === 'active'; }).forEach(function (s) {
      var c = backupFile_(s.copy_id, s.name, 'BACKUPS_' + s.copy_id, keep);
      update_('Sheets', s._row, { backup_url: c.getUrl(), last_backup_at: nowIso_() });
      done++;
    });
    backupFile_(PropertiesService.getScriptProperties().getProperty('HUB_ID'), 'PR Hub', 'BACKUPS_HUB', keep);
    return done;
  });
}
