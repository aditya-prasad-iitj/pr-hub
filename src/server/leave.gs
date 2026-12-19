/**
 * leave.gs — leave (single day or range, with a short title and a description) and the team calendar.
 * Leave is visible to the person, their AH, Heads and Mentors; never to other volunteers.
 */

/** Last `n` rows of the Log as objects. Keeps reads small as the Log grows. */
function logTail_(n) {
  var sh = tab_('Log'), cols = SCHEMA.Log, last = sh.getLastRow();
  if (last < 2) return [];
  var start = Math.max(2, last - n + 1);
  var vals = sh.getRange(start, 1, last - start + 1, cols.length).getValues();
  return vals.map(function (r) {
    var o = {};
    cols.forEach(function (c, j) { o[c] = cellStr_(r[j]); });
    return o;
  });
}

function api_addLeave(ctx, a) {
  var m = need_(ctx, 'addOwnLeave');
  var targetRoll = String((a && a.roll) || m.roll);
  var target = userByRoll_(targetRoll);
  if (!target) fail_('NOT_FOUND', 'No such person.');
  var other = targetRoll !== m.roll;
  if (other) {
    var ok = m.isAdmin || m.role === 'head' || (m.role === 'ah' && target.ah_roll === m.roll);
    if (!ok) fail_('FORBIDDEN', 'You can add leave only for yourself or your own team.');
  }
  var v = validateLeave({ title: a.title, description: a.description, start: a.start, end: a.end }, today_(), { allowOlder: other });
  if (!v.ok) fail_('BAD_LEAVE', v.errors.join(' '));
  return withLock_(function () {
    var all = rows_('Leave'), plan = planLeave(all, targetRoll, a.start, a.end), now = nowIso_(), id;
    if (plan.action === 'create') {
      id = uid_('LV');
      append_('Leave', { leave_id: id, roll: targetRoll, start_date: plan.start, end_date: plan.end, title: v.title, description: v.description, created_by: m.roll, created_at: now, cancelled_at: '' });
    } else {
      id = plan.keep;
      var keepRow = all.filter(function (l) { return l.leave_id === plan.keep; })[0];
      update_('Leave', keepRow._row, { start_date: plan.start, end_date: plan.end });
      plan.cancel.forEach(function (cid) { update_('Leave', all.filter(function (l) { return l.leave_id === cid; })[0]._row, { cancelled_at: now }); });
    }
    log_({ actor_roll: m.roll, action: 'leave_add', field: 'leave', lead_id: '', old: targetRoll, new: plan.start + '..' + plan.end });
    return { leaveId: id, start: plan.start, end: plan.end, merged: plan.action === 'merge' };
  });
}

function api_cancelLeave(ctx, a) {
  var m = needActive_(ctx);
  return withLock_(function () {
    var l = rows_('Leave').filter(function (x) { return x.leave_id === String(a && a.leaveId || '') && !x.cancelled_at; })[0];
    if (!l) fail_('NOT_FOUND', 'This leave was not found.');
    var target = userByRoll_(l.roll);
    var ok = l.roll === m.roll || m.isAdmin || m.role === 'head' || (m.role === 'ah' && target && target.ah_roll === m.roll);
    if (!ok) fail_('FORBIDDEN', 'You cannot cancel this leave.');
    update_('Leave', l._row, { cancelled_at: nowIso_() });
    log_({ actor_roll: m.roll, action: 'leave_cancel', field: 'leave', old: l.roll, new: l.start_date + '..' + l.end_date });
    return { leaveId: l.leave_id };
  });
}

function api_myLeave(ctx) {
  var m = needActive_(ctx);
  var from = addDays(today_(), -30);
  var list = activeLeaves(rows_('Leave')).filter(function (l) { return l.roll === m.roll && l.end_date >= from; })
    .sort(function (x, y) { return x.start_date < y.start_date ? 1 : -1; })
    .map(function (l) { return { leaveId: l.leave_id, start: l.start_date, end: l.end_date, title: l.title, description: l.description }; });
  return { leave: list, today: today_() };
}

function callsByPersonDay_(month) {
  var first = month + '-01', events = logTail_(60000), calls = {};
  var lo = addDays(first, -1);
  events.forEach(function (e) {
    if (e.action !== 'status' || !e.new) return;
    if (e.ts < lo) return;
    var day = istDay(e.ts);
    if (day.slice(0, 7) !== month) return;
    var p = e.actor_roll;
    calls[p] = calls[p] || {};
    calls[p][day] = calls[p][day] || {};
    calls[p][day][e.lead_id] = 1;
  });
  var out = {};
  Object.keys(calls).forEach(function (p) {
    out[p] = {};
    Object.keys(calls[p]).forEach(function (d) { out[p][d] = Object.keys(calls[p][d]).length; });
  });
  return out;
}

function firstBlockDays_() {
  var first = {};
  rows_('Assignments').forEach(function (r) {
    if (r.undone_at) return;
    var d = istDay(r.created_at);
    if (!first[r.assignee_roll] || d < first[r.assignee_roll]) first[r.assignee_roll] = d;
  });
  return first;
}

function calendarRowsFor_(people, month, calls, leaves, firstDays) {
  var days = monthDays(month), today = today_();
  return people.map(function (p) {
    var mine = activeLeaves(leaves).filter(function (l) { return l.roll === p.roll && l.start_date <= days[days.length - 1] && l.end_date >= days[0]; });
    return {
      roll: p.roll, name: p.name, kind: p.kind,
      days: dayStates(p.roll, days, calls[p.roll] || {}, leaves, firstDays[p.roll] || '', today),
      leaves: mine.map(function (l) { return { leaveId: l.leave_id, start: l.start_date, end: l.end_date, title: l.title, description: l.description }; })
    };
  });
}

/**
 * Calendar. Volunteers see their own row. An AH sees their team. Heads and Mentors see one summary row per AH,
 * and can open one AH's full calendar with ahRoll.
 */
function api_calendarData(ctx, a) {
  var m = needActive_(ctx);
  var month = a && /^\d{4}-\d{2}$/.test(String(a.month)) ? a.month : today_().slice(0, 7);
  var users = rows_('Users'), leaves = rows_('Leave'), calls = callsByPersonDay_(month), firsts = firstBlockDays_();
  var days = monthDays(month);
  function team(ahRoll) {
    var ah = users.filter(function (u) { return u.roll === ahRoll; })[0];
    var list = ah ? [{ roll: ah.roll, name: ah.name, kind: 'AH' }] : [];
    return list.concat(teamOf(ahRoll, users).map(function (u) { return { roll: u.roll, name: u.name, kind: 'Volunteer' }; }));
  }
  if (m.role === 'volunteer') {
    return { month: month, days: days, today: today_(), scope: 'self', rows: calendarRowsFor_([{ roll: m.roll, name: m.name, kind: 'Volunteer' }], month, calls, leaves, firsts) };
  }
  if (m.role === 'ah') {
    return { month: month, days: days, today: today_(), scope: 'team', rows: calendarRowsFor_(team(m.roll), month, calls, leaves, firsts) };
  }
  if (a && a.self) {
    return { month: month, days: days, today: today_(), scope: 'self', rows: calendarRowsFor_([{ roll: m.roll, name: m.name, kind: 'Head' }], month, calls, leaves, firsts) };
  }
  if (a && a.ahRoll) {
    return { month: month, days: days, today: today_(), scope: 'team', ahRoll: a.ahRoll, rows: calendarRowsFor_(team(String(a.ahRoll)), month, calls, leaves, firsts) };
  }
  var summaries = users.filter(function (u) { return u.role === 'ah' && u.status === 'active'; }).map(function (ah) {
    var rows = calendarRowsFor_(team(ah.roll), month, calls, leaves, firsts);
    return { roll: ah.roll, name: ah.name, members: rows.length, summary: summaryByDay(rows, days) };
  });
  return { month: month, days: days, today: today_(), scope: 'summary', summaries: summaries };
}
