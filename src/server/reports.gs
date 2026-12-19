/**
 * reports.gs — the daily report: counts, trend, written insights, text copy, and finalizing.
 * Counts use the last status per lead per day in IST, from the Log. Pre-existing statuses (baseline) never count.
 */

function statusEvents_() {
  var owners = {};
  activeColleges_().forEach(function (col) {
    readLeads_(col, false).forEach(function (l) { owners[l.leadId] = { person: l.volRoll || l.ahRoll, collegeId: col.college_id }; });
  });
  return logTail_(60000).filter(function (e) { return e.action === 'status'; }).map(function (e) {
    var o = owners[e.lead_id];
    return { ts: e.ts, leadId: e.lead_id, collegeId: e.college_id, person: (o && o.person) || e.actor_roll, status: e.new };
  });
}

function reportRowsForAH_(ah, users, colleges, byCol, tallies) {
  var people = [{ roll: ah.roll, name: ah.name, kind: 'AH' }].concat(teamOf(ah.roll, users).map(function (u) { return { roll: u.roll, name: u.name, kind: 'Volunteer' }; }));
  var rows = [];
  people.forEach(function (p) {
    colleges.forEach(function (col) {
      var leads = byCol[col.college_id];
      var assigned = leads.filter(function (l) { return l.volRoll === p.roll; }).length;
      var t = tallies.filter(function (x) { return x.person === p.roll && x.collegeId === col.college_id; })[0];
      if (!assigned && !t) return;
      rows.push(withInfo_({ person: p.roll, name: p.name, kind: p.kind, collegeId: col.college_id, college: col.college_name, assigned: assigned,
        counts: t ? { total: t.total, green: t.green, blue: t.blue, red: t.red, yellow: t.yellow } : emptyCounts() }, col));
    });
  });
  return rows;
}

function insights_(report, trend, onLeaveRolls) {
  var out = [], t = report.totals;
  var prev = trend.length >= 2 ? trend[trend.length - 2] : null;
  out.push('Total calls: ' + t.total + (prev ? ' (' + prev.total + ' the day before)' : '') + '. Interested: ' + t.green + '.');
  var vols = report.rows.filter(function (r) { return r.kind === 'Volunteer'; });
  var best = vols.slice().sort(function (a, b) { return b.counts.green - a.counts.green; })[0];
  if (best && best.counts.green > 0) out.push(best.name + ' got the most interested contacts (' + best.counts.green + ' in ' + best.college + ').');
  var silent = {};
  vols.forEach(function (r) { silent[r.person] = (silent[r.person] || 0) + r.counts.total; });
  var quiet = Object.keys(silent).filter(function (p) { return silent[p] === 0 && onLeaveRolls.indexOf(p) < 0; });
  if (quiet.length) out.push(quiet.length + (quiet.length === 1 ? ' volunteer has' : ' volunteers have') + ' made no calls today and ' + (quiet.length === 1 ? 'is' : 'are') + ' not on leave.');
  return out;
}

function api_reportData(ctx, a) {
  var m = needActive_(ctx);
  if (!can(m.role, m.isAdmin, 'ahReport') && !can(m.role, m.isAdmin, 'viewAllReports')) fail_('FORBIDDEN', 'Your role has no reports.');
  var day = a && isDay(a.day) ? a.day : today_();
  var users = rows_('Users'), colleges = activeColleges_(), byCol = {};
  colleges.forEach(function (c) { byCol[c.college_id] = readLeads_(c, false); });
  var events = statusEvents_(), tallies = tallyDay(events, day);
  var ahs;
  var wantAll = m.role !== 'ah' && !(a && a.ahRoll);
  if (m.role === 'ah') ahs = users.filter(function (u) { return u.roll === m.roll; });
  else if (wantAll) ahs = users.filter(function (u) { return u.role === 'ah' && u.status === 'active'; });
  else ahs = users.filter(function (u) { return u.roll === String(a.ahRoll) && u.role === 'ah'; });
  if (!ahs.length) fail_('NOT_FOUND', 'No AH to report on.');
  var rows = [];
  ahs.forEach(function (ah) { rows = rows.concat(reportRowsForAH_(ah, users, colleges, byCol, tallies)); });
  var who = wantAll ? { roll: 'all', name: 'All AHs' } : { roll: ahs[0].roll, name: ahs[0].name };
  var report = buildReport({ day: day, ah: who, rows: rows });
  var people = {};
  rows.forEach(function (r) { people[r.person] = 1; });
  var trend = [];
  for (var i = 6; i >= 0; i--) {
    var d = addDays(day, -i), c = emptyCounts();
    tallyDay(events, d).filter(function (x) { return people[x.person]; }).forEach(function (x) { ['total', 'green', 'blue', 'red', 'yellow'].forEach(function (k) { c[k] += x[k]; }); });
    trend.push({ day: d, total: c.total, green: c.green, blue: c.blue, red: c.red, yellow: c.yellow });
  }
  var leaves = rows_('Leave');
  var onLeave = Object.keys(people).filter(function (p) { return leaveOnDay(leaves, p, day); });
  var fin = who.roll === 'all' ? null : (rows_('Reports').filter(function (r) { return r.date === day && r.ah_roll === who.roll; })[0] || null);
  return { report: report, trend: trend, insights: insights_(report, trend, onLeave), onLeave: onLeave,
    finalized: fin ? { at: fin.finalized_at } : null, canFinalize: who.roll !== 'all' && (m.role === 'ah' || m.role === 'head' || m.isAdmin) };
}

/** Save the report. It becomes the AH's daily row, and is added to the daily data sheet when one is configured. */
function api_finalizeReport(ctx, a) {
  var m = need_(ctx, 'ahReport');
  var ahRoll = m.role === 'ah' ? m.roll : String((a && a.ahRoll) || '');
  if (!ahRoll) fail_('NEED_AH', 'Pick an AH.');
  var day = a && isDay(a.day) ? a.day : today_();
  if (day > today_()) fail_('FUTURE', 'You cannot finalize a day that has not happened.');
  var data = api_reportData(ctx, { day: day, ahRoll: ahRoll });
  return withLock_(function () {
    var existing = rows_('Reports').filter(function (r) { return r.date === day && r.ah_roll === ahRoll; });
    if (existing.length) {
      if (!(a && a.replace && (m.role === 'head' || m.isAdmin))) fail_('ALREADY_FINALIZED', 'This report was already finalized.');
      existing.map(function (r) { return r._row; }).sort(function (x, y) { return y - x; }).forEach(function (rn) { tab_('Reports').deleteRow(rn); });
    }
    var rep = data.report, now = nowIso_();
    var out = rep.rows.map(function (r, i) {
      return { date: day, ah_roll: ahRoll, finalized_at: now, college: r.college, volunteer_count: String(r.kind === 'AH' ? rep.volunteerCount : 1),
        total: r.counts.total, red: r.counts.red, blue: r.counts.blue, green: r.counts.green, yellow: r.counts.yellow, conversion: r.conversion, text: i === 0 ? rep.text : '' };
    });
    if (!out.length) out.push({ date: day, ah_roll: ahRoll, finalized_at: now, college: '', volunteer_count: '0', total: 0, red: 0, blue: 0, green: 0, yellow: 0, conversion: 0, text: rep.text });
    appendMany_('Reports', out);
    log_({ actor_roll: m.roll, action: 'finalize_report', field: 'report', new: day + ' ' + ahRoll });
    var daily = writeDailyData_(rep, rows_('Users').filter(function (u) { return u.roll === ahRoll; })[0]);
    return { finalized: true, text: rep.text, dailySheet: daily };
  });
}

function writeDailyData_(rep, ah) {
  var id = settings_().daily_data_sheet_id;
  if (!id) return 'not configured';
  try {
    var ss = SpreadsheetApp.openById(id), tabName = String(ah.name).split(' ')[0];
    var sh = ss.getSheetByName(tabName) || ss.insertSheet(tabName);
    if (sh.getLastRow() === 0) sh.appendRow(['Date', 'College Name', 'Volunteer/AH', 'Volunteer Count', 'Total calls', 'Red', 'Blue', 'Green', 'Yellow', 'Conversion Ratio']);
    var rows = dailyDataRows(rep).map(function (r) { return r.map(function (v) { return typeof v === 'string' ? safeCell_(v) : v; }); });
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
    return 'saved to ' + tabName;
  } catch (e) {
    console.error('daily data sheet write failed: ' + e);
    return 'failed: ' + e;
  }
}
