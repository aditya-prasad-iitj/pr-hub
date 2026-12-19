/**
 * report.js — daily counts, the heatmap cells, and the WhatsApp text format.
 * Daily counts use the LAST status per lead per day (IST).
 * Colours: Green = interested, Blue = follow up, Red = not interested, Yellow = busy / not answering.
 */

var COUNT_KEYS = { interested: 'green', followup: 'blue', not_interested: 'red', busy: 'yellow' };

/**
 * events: [{ ts, leadId, collegeId, person, status }] where status is a status code (or '' when cleared).
 * Returns the last event per lead on `day`, dropping cleared ones.
 */
function lastPerLeadForDay(events, day) {
  var best = {};
  events.forEach(function (e) {
    if (istDay(e.ts) !== day) return;
    var k = e.leadId;
    if (!best[k] || new Date(e.ts) >= new Date(best[k].ts)) best[k] = e;
  });
  return Object.keys(best).map(function (k) { return best[k]; }).filter(function (e) { return e.status; });
}

function emptyCounts() { return { total: 0, green: 0, blue: 0, red: 0, yellow: 0 }; }

function addCount(c, status) {
  var k = COUNT_KEYS[status];
  if (!k) return c;
  c[k]++; c.total++;
  return c;
}

function conversion(c) { return c.total ? Math.round((c.green / c.total) * 1000) / 1000 : 0; }

/** Counts per person and college for one day: { 'roll|collegeId': {person, collegeId, ...counts} } as a list. */
function tallyDay(events, day) {
  var map = {};
  lastPerLeadForDay(events, day).forEach(function (e) {
    var k = e.person + '|' + e.collegeId;
    if (!map[k]) map[k] = Object.assign({ person: e.person, collegeId: e.collegeId }, emptyCounts());
    addCount(map[k], e.status);
  });
  return Object.keys(map).map(function (k) { return map[k]; });
}

/**
 * Build a report.
 * input: { day, ah: {roll, name}, rows: [{ person, name, kind:'AH'|'Volunteer', collegeId, college, assigned, counts }] }
 */
function buildReport(input) {
  var rows = input.rows.map(function (r) {
    var c = Object.assign(emptyCounts(), r.counts || {});
    return Object.assign({}, r, { counts: c, conversion: conversion(c) });
  });
  var totals = emptyCounts();
  rows.forEach(function (r) { ['total', 'green', 'blue', 'red', 'yellow'].forEach(function (k) { totals[k] += r.counts[k]; }); });
  var volunteers = {};
  rows.forEach(function (r) { if (r.kind === 'Volunteer') volunteers[r.person] = 1; });
  return {
    day: input.day, ah: input.ah, rows: rows, totals: totals, conversion: conversion(totals),
    volunteerCount: Object.keys(volunteers).length, text: reportText({ day: input.day, rows: rows })
  };
}

var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function prettyDay(day) { var p = day.split('-'); return +p[2] + ' ' + MONTHS[+p[1] - 1] + ' ' + p[0]; }

function countsLine(r) {
  var c = r.counts;
  return 'Out of ' + r.assigned + ' (' + r.college + '), ' + c.green + ' Green / ' + c.blue + ' Blue / ' + c.red + ' Red / ' + c.yellow + ' Yellow';
}

/** The WhatsApp text. Change the wording here if the team's format changes. */
function reportText(r) {
  var lines = ["Today's Report (" + prettyDay(r.day) + ')', '', 'AH:'];
  var ahRows = r.rows.filter(function (x) { return x.kind === 'AH'; });
  var vRows = r.rows.filter(function (x) { return x.kind === 'Volunteer'; });
  if (!ahRows.length) lines.push('No calls today');
  ahRows.forEach(function (x) { lines.push(countsLine(x)); });
  lines.push('', 'Volunteers:');
  if (!vRows.length) lines.push('No calls today');
  var seen = {};
  vRows.forEach(function (x) {
    if (!seen[x.person]) { seen[x.person] = 1; lines.push(x.name + ':'); }
    lines.push(countsLine(x));
  });
  return lines.join('\n');
}

/** Rows for the "AHs daily calling data" tab: Date, College Name, Volunteer/AH, Volunteer Count, Total calls, Red, Blue, Green, Yellow, Conversion Ratio. */
function dailyDataRows(report) {
  return report.rows.map(function (r) {
    return [report.day, r.college, r.kind, r.kind === 'AH' ? report.volunteerCount : 1,
      r.counts.total, r.counts.red, r.counts.blue, r.counts.green, r.counts.yellow, r.conversion];
  });
}

/** One letter per lead in seq order for the heatmap: g b r y, '.' for uncalled. */
function heatmapString(leads) {
  return leads.slice().sort(function (a, b) { return a.seq - b.seq; })
    .map(function (l) { return STATUS_LETTER[l.status || '']; }).join('');
}

/** The next uncalled lead of a person's block, in seq order. */
function nextUncalled(leads) {
  var sorted = leads.slice().sort(function (a, b) { return a.seq - b.seq; });
  for (var i = 0; i < sorted.length; i++) if (!sorted[i].status) return sorted[i];
  return null;
}

function blockProgress(leads) {
  var c = { assigned: leads.length, called: 0, green: 0, blue: 0, red: 0, yellow: 0 };
  leads.forEach(function (l) {
    if (!l.status) return;
    c.called++;
    c[COUNT_KEYS[l.status]]++;
  });
  return c;
}
