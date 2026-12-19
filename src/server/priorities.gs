/**
 * priorities.gs — college priorities set by Heads, visible to AHs.
 *   volunteerCalling: ranked 1st, 2nd, 3rd.   ahCalling: 2 to 3 colleges for the AH's own calling.
 * Guidance only. Nothing here blocks an assignment.
 */

/** The active lists, with colleges that were archived since filtered out. No permission check: used by drop downs. */
function currentPriorities_() {
  var active = rows_('Priorities').filter(function (r) { return !r.cleared_at; });
  var valid = {};
  activeColleges_().forEach(function (c) { valid[c.college_id] = true; });
  var vol = active.filter(function (r) { return r.kind === 'volunteer_calling' && valid[r.college_id]; })
    .sort(function (a, b) { return (+a.rank) - (+b.rank); }).map(function (r) { return r.college_id; });
  var ah = active.filter(function (r) { return r.kind === 'ah_calling' && valid[r.college_id]; })
    .sort(function (a, b) { return a._row - b._row; }).map(function (r) { return r.college_id; });
  var last = active.reduce(function (mx, r) { return r.set_at > mx.set_at ? r : mx; }, { set_at: '', set_by: '' });
  return { volunteerCalling: vol, ahCalling: ah, setBy: last.set_by, setAt: last.set_at };
}

function api_getPriorities(ctx) {
  var m = needActive_(ctx);
  if (!can(m.role, m.isAdmin, 'viewPriorities')) fail_('FORBIDDEN', 'Your role cannot see the priorities.');
  var pr = currentPriorities_(), users = usersMap_();
  var colleges = activeColleges_().map(function (c) { return collegeStats_(c, readLeads_(c, false)); });
  return {
    priorities: pr, setByName: pr.setBy ? nameOf_(pr.setBy, users) : '', banner: bannerText(colleges, pr),
    colleges: colleges.map(function (c) { return { id: c.id, name: c.name, unassigned: c.unassigned }; }),
    canEdit: can(m.role, m.isAdmin, 'setPriorities')
  };
}

/** Only Heads (and admins) can save. Replaces both lists in one step and keeps the old rows as history. */
function api_setPriorities(ctx, a) {
  var m = need_(ctx, 'setPriorities');
  var ids = activeColleges_().map(function (c) { return c.college_id; });
  var p = { volunteerCalling: (a && a.volunteerCalling) || [], ahCalling: (a && a.ahCalling) || [] };
  var v = validatePriorities(p, ids);
  if (!v.ok) fail_('BAD_PRIORITIES', v.errors.join(' '));
  return withLock_(function () {
    var now = nowIso_();
    rows_('Priorities').filter(function (r) { return !r.cleared_at; }).forEach(function (r) { update_('Priorities', r._row, { cleared_at: now }); });
    var rowsOut = [];
    p.volunteerCalling.forEach(function (id, i) { rowsOut.push({ priority_id: uid_('P'), kind: 'volunteer_calling', rank: String(i + 1), college_id: id, set_by: m.roll, set_at: now, cleared_at: '' }); });
    p.ahCalling.forEach(function (id) { rowsOut.push({ priority_id: uid_('P'), kind: 'ah_calling', rank: '', college_id: id, set_by: m.roll, set_at: now, cleared_at: '' }); });
    appendMany_('Priorities', rowsOut);
    log_({ actor_roll: m.roll, action: 'set_priorities', field: 'priorities', new: 'vol:' + p.volunteerCalling.join('>') + ' ah:' + p.ahCalling.join(',') });
    return { saved: true, priorities: currentPriorities_() };
  });
}
