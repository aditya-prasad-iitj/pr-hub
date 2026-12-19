/**
 * assign.gs — contiguous block assignment with preview, lock, undo, and reassign.
 * Heads give blocks to AHs (any Head, any AH). An AH gives blocks of their own block to their volunteers.
 * Whatever an AH does not give away is their own calling block.
 */

function assignParties_(ctx, a) {
  var level = a && a.level === 'ah_to_volunteer' ? 'ah_to_volunteer' : 'head_to_ah';
  var m = need_(ctx, level === 'head_to_ah' ? 'assignToAH' : 'assignToVolunteer');
  var assignee = userByRoll_(String(a && a.assigneeRoll || ''));
  if (!assignee || assignee.status !== 'active') fail_('NOT_FOUND', 'Pick a registered, approved person.');
  if (level === 'head_to_ah' && assignee.role !== 'ah') fail_('BAD_ASSIGNEE', 'Heads give blocks to AHs.');
  // an AH may also give a block to themselves: that becomes their own calling list
  var self = assignee.roll === m.roll;
  if (level === 'ah_to_volunteer' && !self && (assignee.role !== 'volunteer' || assignee.ah_roll !== m.roll)) fail_('BAD_ASSIGNEE', 'Pick yourself or one of your own volunteers.');
  var count = Math.floor(Number(a && a.count));
  if (!(count >= 1 && count <= 5000)) fail_('BAD_COUNT', 'Enter how many contacts (1 to 5000).');
  return { level: level, m: m, assignee: assignee, count: count, assignerRoll: level === 'head_to_ah' ? m.roll : m.roll };
}

function api_previewAssignment(ctx, a) {
  var p = assignParties_(ctx, a);
  var col = collegeById_(String(a && a.collegeId || ''));
  var leads = readLeads_(col, false);
  var pv = previewBlock(leads, p.level, p.assignerRoll, p.count, !!(a && a.allowPartial));
  var out = { college: col.college_name, source: colInfo_(col).source, collegeId: col.college_id, level: p.level, assignee: { roll: p.assignee.roll, name: p.assignee.name }, preview: pv, assigner: p.m.roll };
  if (pv.ok) {
    out.afterRemaining = pv.remaining - pv.count;
    out.firstLead = (leads.filter(function (l) { return l.seq === pv.from; })[0] || {}).name || '';
    out.lastLead = (leads.filter(function (l) { return l.seq === pv.to; })[0] || {}).name || '';
    out.offList = offList(col.college_id, currentPriorities_(), 'volunteer');
  }
  return out;
}

function api_confirmAssignment(ctx, a) {
  var p = assignParties_(ctx, a);
  var from = Math.floor(Number(a.from)), to = Math.floor(Number(a.to));
  if (!(from >= 1 && to >= from)) fail_('BAD_RANGE', 'Preview again.');
  return withLock_(function () {
    var col = collegeById_(String(a.collegeId || ''));
    var leads = readLeads_(col, true);
    if (!blockStillValid(leads, p.level, p.assignerRoll, from, to)) fail_('CHANGED', 'These contacts were changed by someone else while you were looking. Preview again.');
    if (to - from + 1 !== Math.floor(Number(a.count)) && !a.allowPartial) fail_('BAD_RANGE', 'Preview again.');
    var now = nowIso_();
    var next = applyBlock(leads, p.level, p.assignerRoll, p.assignee.roll, from, to, now);
    var patches = [];
    next.forEach(function (l, i) {
      if (l.seq < from || l.seq > to) return;
      var pt = { leadId: l.leadId, updatedAt: now };
      if (p.level === 'head_to_ah') { pt.ahRoll = p.assignee.roll; pt.ahName = p.assignee.name; }
      else { pt.volRoll = p.assignee.roll; pt.volName = p.assignee.name; }
      patches.push(pt);
    });
    var res = applyPatches_(col, patches);
    var aid = uid_('A');
    append_('Assignments', { assignment_id: aid, college_id: col.college_id, from_seq: String(from), to_seq: String(to), count: String(to - from + 1),
      assigner_roll: p.m.roll, assignee_roll: p.assignee.roll, level: p.level, created_at: now, undone_at: '' });
    log_({ actor_roll: p.m.roll, action: 'assign', college_id: col.college_id, field: 'block', old: '', new: from + '-' + to + ' to ' + p.assignee.roll, assignment_id: aid });
    return { assignmentId: aid, count: to - from + 1, applied: res.applied, missing: res.missing, college: col.college_name, assignee: p.assignee.name };
  });
}

function api_undoAssignment(ctx, a) {
  var m = needActive_(ctx);
  return withLock_(function () {
    var row = rows_('Assignments').filter(function (r) { return r.assignment_id === String(a && a.assignmentId || ''); })[0];
    if (!row) fail_('NOT_FOUND', 'No such assignment.');
    if (row.undone_at) fail_('ALREADY', 'This assignment was already undone.');
    var allowed = row.assigner_roll === m.roll || m.role === 'head' || m.isAdmin;
    if (!allowed) fail_('FORBIDDEN', 'Only the person who assigned it, or a Head, can undo it.');
    var col = collegeById_(row.college_id), now = nowIso_();
    var leads = readLeads_(col, true);
    var r = undoBlock(leads, row.level, row.assignee_roll, +row.from_seq, +row.to_seq, now);
    var patches = [];
    leads.forEach(function (l, i) {
      var n = r.leads[i];
      if (n.ahRoll === l.ahRoll && n.volRoll === l.volRoll) return;
      patches.push({ leadId: l.leadId, ahRoll: n.ahRoll, volRoll: n.volRoll, ahName: n.ahRoll ? l.ahName : '', volName: n.volRoll ? l.volName : '', updatedAt: now });
    });
    applyPatches_(col, patches);
    update_('Assignments', row._row, { undone_at: now });
    log_({ actor_roll: m.roll, action: 'undo_assign', college_id: col.college_id, field: 'block', old: row.from_seq + '-' + row.to_seq, assignment_id: row.assignment_id });
    return { cleared: r.cleared, kept: r.kept };
  });
}

/** Recent assignments the caller may undo, newest first. */
function api_myAssignments(ctx) {
  var m = needActive_(ctx);
  var users = usersMap_(), cols = {};
  rows_('Colleges').forEach(function (c) { cols[c.college_id] = c.college_name; });
  var list = rows_('Assignments').filter(function (r) { return m.isAdmin || m.role === 'head' || m.role === 'mentor' || r.assigner_roll === m.roll; })
    .sort(function (x, y) { return x.created_at < y.created_at ? 1 : -1; }).slice(0, 30)
    .map(function (r) {
      return { assignmentId: r.assignment_id, college: cols[r.college_id] || '', from: +r.from_seq, to: +r.to_seq, count: +r.count, level: r.level,
        assignee: nameOf_(r.assignee_roll, users), assigner: nameOf_(r.assigner_roll, users), createdAt: r.created_at, undone: !!r.undone_at,
        canUndo: !r.undone_at && (r.assigner_roll === m.roll || m.role === 'head' || m.isAdmin) };
    });
  return { assignments: list };
}

/** An AH moves a volunteer's uncalled contacts to another volunteer, or back to themselves (toVol = their own roll). */
function api_reassign(ctx, a) {
  var m = need_(ctx, 'reassign');
  return withLock_(function () {
    var from = userByRoll_(String(a && a.fromVol || '')), toRoll = String(a && a.toVol || '');
    if (!from || from.ah_roll !== m.roll) fail_('NOT_FOUND', 'Pick a volunteer from your team.');
    var to = null;
    if (toRoll !== m.roll) {
      to = userByRoll_(toRoll);
      if (!to || to.role !== 'volunteer' || to.ah_roll !== m.roll || to.status !== 'active') fail_('NOT_FOUND', 'Pick another volunteer from your team, or yourself.');
      if (to.roll === from.roll) fail_('SAME', 'Pick a different person.');
    }
    var limit = a && a.limit ? Math.floor(Number(a.limit)) : 0;
    var moved = 0, now = nowIso_();
    activeColleges_().filter(function (c) { return !a.collegeId || c.college_id === a.collegeId; }).forEach(function (col) {
      var leads = readLeads_(col, true);
      var r = reassignUncalled(leads, m.roll, from.roll, to ? to.roll : '', now, limit ? limit - moved : 0);
      if (!r.moved) return;
      var patches = [];
      leads.forEach(function (l, i) {
        if (r.leads[i].volRoll !== l.volRoll) patches.push({ leadId: l.leadId, volRoll: r.leads[i].volRoll, volName: to ? to.name : '', updatedAt: now });
      });
      applyPatches_(col, patches);
      moved += r.moved;
      log_({ actor_roll: m.roll, action: 'reassign', college_id: col.college_id, field: 'volRoll', old: from.roll, new: to ? to.roll : m.roll });
    });
    return { moved: moved, to: to ? to.name : 'you' };
  });
}
