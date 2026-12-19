/**
 * calls.gs — the calling screens: my leads, updating a lead, and the live dashboards.
 */

function api_myLeads(ctx) {
  var m = needActive_(ctx);
  if (m.role !== 'volunteer' && m.role !== 'ah') fail_('FORBIDDEN', 'Only volunteers and AHs have calling blocks.');
  var blocks = [], follow = [], today = today_();
  var sum = { assigned: 0, called: 0, green: 0, blue: 0, red: 0, yellow: 0 };
  activeColleges_().forEach(function (col) {
    var mine = ownCallingLeads(m, readLeads_(col, false)).sort(function (x, y) { return x.seq - y.seq; });
    if (!mine.length) return;
    var views = mine.map(function (l) { return leadView_(col, l, m); });
    var pr = blockProgress(mine);
    Object.keys(sum).forEach(function (k) { sum[k] += pr[k]; });
    var nx = nextUncalled(mine);
    blocks.push(withInfo_({ collegeId: col.college_id, college: col.college_name, progress: pr, heat: heatmapString(mine), nextLeadId: nx ? nx.leadId : '', leads: views }, col));
    views.forEach(function (v) { if (v.status === 'followup') follow.push(v); });
  });
  follow.sort(function (x, y) { return (x.followUp || '9999') < (y.followUp || '9999') ? -1 : 1; });
  return { blocks: blocks, followUps: follow, summary: sum, today: today };
}

function canEditLead_(m, lead) {
  if (lead.volRoll === m.roll) return true;
  if (m.role === 'ah' && lead.ahRoll === m.roll) return true;
  return false;
}

function api_updateLead(ctx, a) {
  var m = need_(ctx, 'updateOwnLead');
  return withLock_(function () {
    var col = collegeById_(String(a && a.collegeId || ''));
    var lead = readLeads_(col, true).filter(function (l) { return l.leadId === String(a && a.leadId || ''); })[0];
    if (!lead) fail_('NOT_FOUND', 'This contact is no longer in the sheet.');
    if (!canEditLead_(m, lead)) fail_('FORBIDDEN', 'This contact is not assigned to you.');
    var patch = { leadId: lead.leadId, updatedAt: nowIso_() }, entries = [];
    if (a.status !== undefined) {
      var st = String(a.status);
      if (st !== '' && STATUS_CODES.indexOf(st) < 0) fail_('BAD_STATUS', 'Unknown status.');
      if (st !== lead.status) {
        patch.status = st;
        entries.push({ actor_roll: m.roll, action: 'status', college_id: col.college_id, lead_id: lead.leadId, field: 'status', old: lead.status, new: st });
      }
    }
    if (a.remarks !== undefined) {
      var rem = String(a.remarks).trim();
      if (rem.length > 500) fail_('TOO_LONG', 'Remarks can be at most 500 characters.');
      if (rem !== lead.remarks) {
        patch.remarks = rem;
        entries.push({ actor_roll: m.roll, action: 'remarks', college_id: col.college_id, lead_id: lead.leadId, field: 'remarks', old: lead.remarks.slice(0, 80), new: rem.slice(0, 80) });
      }
    }
    if (a.followUp !== undefined) {
      var fu = String(a.followUp);
      if (fu !== '' && !isDay(fu)) fail_('BAD_DATE', 'Pick a valid follow-up date.');
      if (fu !== lead.followUp) patch.followUp = fu;
    }
    if (Object.keys(patch).length > 2) {
      applyPatches_(col, [patch]);
      if (entries.length) logMany_(entries);
    }
    var fresh = readLeads_(col, true).filter(function (l) { return l.leadId === lead.leadId; })[0];
    return { lead: leadView_(col, fresh, m) };
  });
}

function leaveToday_(leaves, roll, day) {
  var l = leaveOnDay(leaves, roll, day);
  return l ? { title: l.title, start: l.start_date, end: l.end_date } : null;
}

function personBlocks_(person, colleges, leadsByCollege) {
  var blocks = [], all = [];
  colleges.forEach(function (col) {
    var leads = leadsByCollege[col.college_id];
    var mine = leads.filter(function (l) { return l.volRoll === person.roll; });
    if (!mine.length) return;
    all = all.concat(mine);
    var nx = nextUncalled(mine);
    var latest = mine.reduce(function (mx, l) { return l.updatedAt > mx ? l.updatedAt : mx; }, '');
    blocks.push(withInfo_({
      collegeId: col.college_id, college: col.college_name, heat: heatmapString(mine), progress: blockProgress(mine),
      nextUrl: sheetLink(col.copy_id, col.tab_gid, (nx || mine[0]).row, 'A'), nextSeq: nx ? nx.seq : 0, done: !nx, lastUpdate: latest
    }, col));
  });
  return { blocks: blocks, totals: blockProgress(all), lastUpdate: blocks.reduce(function (mx, b) { return b.lastUpdate > mx ? b.lastUpdate : mx; }, '') };
}

/**
 * Live dashboards.
 * AH: their volunteers' heatmaps. Head or Mentor: pass ahRoll to see one AH's view, or nothing for the overview.
 */
function api_dashboardData(ctx, a) {
  var m = needActive_(ctx);
  var ahRoll = null;
  if (m.role === 'ah') ahRoll = m.roll;
  else if (m.role === 'head' || m.role === 'mentor' || m.isAdmin) ahRoll = a && a.ahRoll ? String(a.ahRoll) : null;
  else fail_('FORBIDDEN', 'Your role has no dashboard.');
  var colleges = activeColleges_(), byCol = {};
  colleges.forEach(function (c) { byCol[c.college_id] = readLeads_(c, false); });
  var users = rows_('Users'), leaves = rows_('Leave'), today = today_();
  var pr = currentPriorities_(), list = colleges.map(function (c) { return collegeStats_(c, byCol[c.college_id]); });

  if (ahRoll) {
    var ah = users.filter(function (u) { return u.roll === ahRoll && u.role === 'ah'; })[0];
    if (!ah) fail_('NOT_FOUND', 'No such AH.');
    var people = [{ roll: ah.roll, name: ah.name, kind: 'AH' }].concat(teamOf(ahRoll, users).map(function (u) { return { roll: u.roll, name: u.name, kind: 'Volunteer' }; }));
    people = people.map(function (p) {
      var b = personBlocks_(p, colleges, byCol);
      return Object.assign(p, b, { onLeave: leaveToday_(leaves, p.roll, today) });
    });
    var pool = colleges.map(function (c) {
      var mine = byCol[c.college_id].filter(function (l) { return l.ahRoll === ahRoll; });
      return withInfo_({ collegeId: c.college_id, college: c.college_name, total: mine.length, remaining: mine.filter(function (l) { return !l.volRoll; }).length }, c);
    }).filter(function (p) { return p.total > 0; });
    return { mode: 'ah', ah: { roll: ah.roll, name: ah.name }, people: people, pool: pool, priorities: pr, banner: bannerText(list, pr), today: today, serverTime: nowIso_() };
  }

  var ahs = users.filter(function (u) { return u.role === 'ah' && u.status === 'active'; }).map(function (u) {
    var mine = [];
    colleges.forEach(function (c) { mine = mine.concat(byCol[c.college_id].filter(function (l) { return l.ahRoll === u.roll; })); });
    var team = teamOf(u.roll, users);
    return Object.assign({ roll: u.roll, name: u.name, volunteers: team.length,
      onLeave: team.concat([u]).filter(function (t) { return leaveOnDay(leaves, t.roll, today); }).length }, blockProgress(mine));
  });
  var totals = { total: 0, unassigned: 0, called: 0 };
  list.forEach(function (s) { totals.total += s.total; totals.unassigned += s.unassigned; totals.called += s.called; });
  list.forEach(function (s) {
    var c = colleges.filter(function (x) { return x.college_id === s.id; })[0];
    var p = blockProgress(byCol[s.id]);
    s.green = p.green; s.blue = p.blue; s.red = p.red; s.yellow = p.yellow;
  });
  return { mode: 'overview', colleges: orderColleges(list, pr, 'volunteer'), ahs: ahs, totals: totals, priorities: pr, banner: bannerText(list, pr), today: today, serverTime: nowIso_() };
}
