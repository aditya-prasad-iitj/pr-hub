/**
 * calendar.js — IST days, leave validation and merging, and the day state of the team calendar.
 * Day strings are always 'YYYY-MM-DD' in Asia/Kolkata.
 */

function istDay(input) {
  var t = input instanceof Date ? input.getTime() : new Date(input).getTime();
  return new Date(t + 330 * 60000).toISOString().slice(0, 10);
}

function dayToUtcMs(day) {
  var p = day.split('-');
  return Date.UTC(+p[0], +p[1] - 1, +p[2]);
}

function addDays(day, n) {
  return new Date(dayToUtcMs(day) + n * 86400000).toISOString().slice(0, 10);
}

function isDay(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  return new Date(dayToUtcMs(s)).toISOString().slice(0, 10) === s;
}

function daysBetween(start, end) {
  var out = [];
  for (var d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** All days of a month 'YYYY-MM'. */
function monthDays(ym) {
  var p = ym.split('-'), y = +p[0], m = +p[1];
  var n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  var out = [];
  for (var i = 1; i <= n; i++) out.push(ym + '-' + (i < 10 ? '0' + i : i));
  return out;
}

var LEAVE_TITLE_MAX = 40;
var LEAVE_DESC_MAX = 500;
var LEAVE_MAX_DAYS = 60;

/**
 * Validate a leave request. opts: { backfillDays: 7, allowOlder: false }.
 * Volunteers may add up to 7 past days; an AH (allowOlder) may add older dates.
 */
function validateLeave(req, today, opts) {
  opts = opts || {};
  var back = opts.backfillDays == null ? 7 : opts.backfillDays;
  var errors = [];
  var title = String(req.title || '').trim();
  var desc = String(req.description || '').trim();
  if (!title) errors.push('Add a short title.');
  if (title.length > LEAVE_TITLE_MAX) errors.push('Title is longer than ' + LEAVE_TITLE_MAX + ' characters.');
  if (desc.length > LEAVE_DESC_MAX) errors.push('Description is longer than ' + LEAVE_DESC_MAX + ' characters.');
  if (!isDay(req.start) || !isDay(req.end)) {
    errors.push('Pick valid dates.');
  } else {
    if (req.end < req.start) errors.push('The end date is before the start date.');
    if (!opts.allowOlder && req.start < addDays(today, -back)) errors.push('Leave can be added for at most ' + back + ' past days. Ask your AH for older dates.');
    if (req.end >= req.start && daysBetween(req.start, req.end).length > LEAVE_MAX_DAYS) errors.push('A single leave can be at most ' + LEAVE_MAX_DAYS + ' days.');
  }
  return { ok: errors.length === 0, errors: errors, title: title, description: desc };
}

function activeLeaves(leaves) {
  return leaves.filter(function (l) { return !l.cancelled_at; });
}

/** Overlapping or touching active leaves of one person are merged into one, so the calendar never shows doubles. */
function planLeave(existing, roll, start, end) {
  var mine = activeLeaves(existing).filter(function (l) { return l.roll === roll; });
  var hits = mine.filter(function (l) { return l.start_date <= addDays(end, 1) && l.end_date >= addDays(start, -1); });
  if (!hits.length) return { action: 'create', start: start, end: end };
  var s = start, e = end;
  hits.forEach(function (l) { if (l.start_date < s) s = l.start_date; if (l.end_date > e) e = l.end_date; });
  hits.sort(function (a, b) { return a.start_date < b.start_date ? -1 : 1; });
  return { action: 'merge', keep: hits[0].leave_id, cancel: hits.slice(1).map(function (l) { return l.leave_id; }), start: s, end: e };
}

function leaveOnDay(leaves, roll, day) {
  var l = activeLeaves(leaves).filter(function (x) { return x.roll === roll && x.start_date <= day && x.end_date >= day; });
  return l.length ? l[0] : null;
}

/**
 * Day state for one person.
 * calls: { 'YYYY-MM-DD': count }.  firstBlockDay: first day they had an assignment ('' = never).
 */
function dayStates(roll, days, calls, leaves, firstBlockDay, today) {
  return days.map(function (day) {
    var leave = leaveOnDay(leaves, roll, day);
    var n = (calls && calls[day]) || 0;
    var s = { day: day, state: 'nocalls', calls: n };
    if (leave) { s.state = 'leave'; s.title = leave.title; s.leave_id = leave.leave_id; }
    else if (!firstBlockDay || day < firstBlockDay) s.state = 'noblock';
    else if (n > 0) s.state = 'called';
    else if (day > today) s.state = 'future';
    return s;
  });
}

/** One summary row per AH for the Head and Mentor view: how many on leave and how many called, per day. */
function summaryByDay(teamRows, days) {
  return days.map(function (day, i) {
    var onLeave = 0, called = 0;
    teamRows.forEach(function (r) {
      var st = r.days[i].state;
      if (st === 'leave') onLeave++;
      if (st === 'called') called++;
    });
    return { day: day, onLeave: onLeave, called: called, members: teamRows.length };
  });
}
