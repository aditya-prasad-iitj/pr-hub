/* AH screens: live dashboard, assign, team. Heads reuse the dashboard and assign screens. */

function bannerHtml(b) {
  if (!b || (!b.volunteer && !b.ah)) return '';
  return '<div class="banner" role="note"><div class="small muted">College priorities from the Heads</div>' +
    (b.volunteer ? '<div><div class="small muted">Volunteer blocks</div><b>' + esc(b.volunteer) + '</b></div>' : '') +
    (b.ah ? '<div><div class="small muted">Your own calling</div><b>' + esc(b.ah) + '</b></div>' : '') + '</div>';
}
function heatNext(heat) { return heat.indexOf('.'); }

function personCard(p, isHeadView) {
  var t = p.totals, leave = p.onLeave;
  var out = '<div class="card person"><div class="row between"><div class="row" style="gap:10px"><h2>' + esc(p.name) + '</h2><span class="pill">' + (p.kind === 'AH' ? 'AH, own calling' : 'Volunteer') + '</span>' +
    (leave ? '<span class="pill leave" title="' + esc(leave.title) + '">On leave: ' + esc(leave.title) + '</span>' : '') + '</div>' +
    (p.blocks.length ? '<span class="mono small"><b>' + t.called + '</b><span class="muted"> / ' + t.assigned + ' called</span></span>' : '') + '</div>';
  if (!p.blocks.length) return out + '<p class="muted small" style="margin-top:12px">No contacts given yet.</p></div>';
  out += '<div class="small muted" style="margin-top:4px">Last update ' + esc(ago(p.lastUpdate)) + '</div>' + stackBar(t, t.assigned);
  p.blocks.forEach(function (b) {
    var pr = b.progress;
    out += '<div class="coach"><span class="row" style="gap:8px"><span class="code">' + esc(b.college) + '</span>' + sheetBtn(b.sheetUrl, b.college) + '</span><span>' + countsLine(pr) + '</span></div>' +
      heatHtml(b.heat, heatNext(b.heat)) +
      '<div class="row"><a class="btn small' + (b.done ? '' : ' primary') + '" href="' + esc(b.nextUrl) + '" target="_blank" rel="noopener">' + (b.done ? 'Open sheet' : 'Open sheet at next contact') + '</a>' +
      (p.kind === 'Volunteer' && !isHeadView ? '<button class="btn small ghost" data-act="reassignOpen" data-roll="' + esc(p.roll) + '">Reassign uncalled</button>' : '') + '</div>';
  });
  return out + '</div>';
}

VIEWS.dash = function () {
  var d = S.view.dash;
  if (d.mode === 'overview') return VIEWS.over();
  var all = { assigned: 0, called: 0, green: 0, blue: 0, red: 0, yellow: 0 };
  d.people.forEach(function (p) { Object.keys(all).forEach(function (k) { all[k] += p.totals[k] || 0; }); });
  var vols = d.people.filter(function (p) { return p.kind !== 'AH'; }).length;
  var back = S.ahPick ? '<button class="btn small" data-act="backOver">&larr; All AHs</button>' : '';
  var out = pageHead(S.ahPick ? d.ah.name + '\u2019s team' : 'Team dashboard', vols + ' volunteer' + (vols === 1 ? '' : 's') + (S.ahPick ? '' : ' and you') + '. Updates every few seconds.', back + '<span class="pill live" title="This page refreshes itself from the sheets every few seconds">Auto-updating</span>');
  out += figs([['Called', all.called + '<small> / ' + all.assigned + '</small>', pct(all.called, all.assigned) + '% of given contacts'], ['Interested', String(all.green), pct(all.green, all.called) + '% of calls', true], ['Follow up', String(all.blue), ''], ['Not interested', String(all.red), '']]);
  out += bannerHtml(d.banner);
  if (d.pool.length) out += '<div class="card"><div class="row between" style="margin-bottom:12px"><h2>Not given to a volunteer yet</h2></div><table class="t"><tr><th>College</th><th style="text-align:right">Left</th></tr>' + d.pool.map(function (p) { return '<tr><td><span class="row" style="gap:8px">' + srcHtml(p.source, p.college) + sheetBtn(p.sheetUrl, p.college) + '</span></td><td class="mono" style="text-align:right"><b>' + p.remaining + '</b><span class="muted"> of ' + p.total + '</span></td></tr>'; }).join('') + '</table></div>';
  out += '<div class="section-h"><h2>People</h2>' + legendHtml().replace('class="legend"', 'class="legend" style="margin:0"') + '</div>';
  out += '<div class="grid">' + d.people.map(function (p) { return personCard(p, !!S.ahPick); }).join('') + '</div>';
  return out;
};
ACT.backOver = function () { S.ahPick = null; go('over'); };

ACT.reassignOpen = function (el) {
  var from = el.dataset.roll, d = S.view.dash;
  var opts = d.people.filter(function (p) { return p.roll !== from; }).map(function (p) { return '<option value="' + esc(p.roll) + '">' + esc(p.kind === 'AH' ? p.name + ' (keep for myself)' : p.name) + (p.onLeave ? ' - on leave' : '') + '</option>'; }).join('');
  var name = d.people.filter(function (p) { return p.roll === from; })[0].name;
  window.__from = from;
  openModal('<h2>Reassign uncalled contacts</h2><p class="muted small">Moves only the contacts <b>' + esc(name) + '</b> has not called yet. Called ones stay.</p>' +
    '<div class="field"><label for="ra-to">Give them to</label><select id="ra-to">' + opts + '</select></div>' +
    '<div class="field"><label for="ra-n">How many (leave empty for all)</label><input id="ra-n" type="number" min="1" inputmode="numeric"></div>' +
    '<div class="row"><button class="btn primary" data-act="reassignGo">Reassign</button><button class="btn" data-act="closeModal">Cancel</button></div>');
};
ACT.reassignGo = function (el) {
  var args = { fromVol: window.__from, toVol: val('ra-to') }; if (val('ra-n')) args.limit = val('ra-n');
  run(el, 'reassign', args).then(function (r) { if (r) { closeModal(); toast(r.moved + ' contacts moved to ' + r.to + '.'); loadTab(true); } });
};

/* ---------- assign (head to AH, AH to volunteer) ---------- */
function collegeOptions(list) {
  return list.map(function (c) {
    var tag = (c.badge ? c.badge + ' · ' : '') + srcLabel(c.source, c.name) + ' (' + (c.noLeadsLeft ? 'none left' : c.unassigned + ' left') + ')';
    return '<option value="' + esc(c.id) + '">' + esc(tag) + '</option>';
  }).join('');
}

VIEWS.assign = function () {
  var isAH = S.me.role === 'ah', cols = S.view.cols;
  if (S.me.role === 'mentor') return '<div class="card">Mentors can look but not assign.</div>';
  if (!cols.colleges.length) return '<div class="card center"><h1>No sheets yet</h1><p class="muted">A Head adds sheets first.</p></div>';
  var targets = isAH ? [{ roll: S.me.roll, name: 'Myself (my calls)' }].concat(S.view.team.filter(function (t) { return t.status === 'active'; }).map(function (t) { return { roll: t.roll, name: t.name }; })) : S.view.ahs.map(function (a) { return { roll: a.roll, name: a.name }; });
  var out = pageHead(isAH ? 'Assign contacts' : 'Assign to AHs', 'A block is an unbroken run of contacts in sheet order. ' + (isAH ? 'Give blocks to your volunteers, or to yourself to call them under My calls. The rest stays in your pool.' : 'Each AH then hands parts of their block to volunteers or to themselves.'));
  out += bannerHtml(cols.banner);
  out += '<div class="card"><h2>' + (isAH ? 'New block' : 'New block for an AH') + '</h2>' +
    '<div class="grid" style="gap:0 24px"><div class="field"><label for="as-col">Sheet › tab</label><select id="as-col">' + collegeOptions(cols.colleges) + '</select></div>' +
    '<div class="field"><label for="as-who">' + (isAH ? 'Give to' : 'AH') + '</label><select id="as-who">' + (targets.length ? targets.map(function (t) { return '<option value="' + esc(t.roll) + '">' + esc(t.name) + '</option>'; }).join('') : '<option value="">Nobody yet</option>') + '</select></div>' +
    '<div class="field"><label for="as-n">How many contacts</label><input id="as-n" type="number" min="1" max="5000" inputmode="numeric" placeholder="e.g. 25"></div></div>' +
    '<div class="row between"><label class="row" style="margin:0;color:var(--ink-2);font-weight:400;gap:10px"><input type="checkbox" id="as-part"> Take fewer if no run is long enough</label>' +
    '<button class="btn primary" data-act="preview">Preview block</button></div>' +
    '<div id="as-preview">' + previewHtml() + '</div></div>';
  out += assignmentsHtml();
  S.after = function () { if (S.view.pvSel) { $('as-col').value = S.view.pvSel.col; $('as-who').value = S.view.pvSel.who; $('as-n').value = S.view.pvSel.n; $('as-part').checked = !!S.view.pvSel.part; } else if (cols.defaultCollege && $('as-col')) $('as-col').value = cols.defaultCollege; };
  return out;
};

function previewHtml() {
  var p = S.view.pv; if (!p) return '';
  var pr = p.preview;
  if (!pr.ok) {
    var why = pr.reason === 'none_left' ? 'No contacts left to give in this college.' : pr.reason === 'no_run_long_enough' ? 'No unbroken run of ' + pr.requested + ' contacts is left. The longest run is ' + pr.longestRun + ' (' + pr.remaining + ' left in total). Tick "take fewer" to use it.' : 'Enter a number between 1 and 5000.';
    return '<div style="margin-top:24px;padding-top:20px;border-top:1px solid var(--rule)"><p class="err">' + esc(why) + '</p></div>';
  }
  return '<div style="margin-top:24px;padding-top:24px;border-top:1px solid var(--rule)"><h3 style="margin-bottom:6px">Preview</h3><p style="font-size:17px"><b class="mono">' + pr.count + '</b> contacts in <b>' + esc(srcLabel(p.source, p.college)) + '</b> to <b>' + esc(p.assignee.roll === S.me.roll ? 'yourself' : p.assignee.name) + '</b></p>' +
    '<p class="small muted" style="margin:6px 0 16px">Sheet order <span class="mono">#' + pr.from + '&ndash;#' + pr.to + '</span>' + (p.firstLead ? ', from ' + esc(p.firstLead) + ' to ' + esc(p.lastLead) : '') + '. ' + p.afterRemaining + ' left after this.</p>' +
    (pr.short ? '<p class="pill warn">Fewer than the ' + pr.requested + ' you asked for</p>' : '') +
    (p.offList ? '<p class="small" style="color:var(--warn)">This college is not on the Heads\' priority list.</p>' : '') +
    '<button class="btn primary" data-act="confirmAssign">Confirm assignment</button></div>';
}

function assignmentsHtml() {
  var list = S.view.assigns || [];
  if (!list.length) return '';
  return '<div class="card"><h2>Recent assignments</h2><div class="table-scroll"><table class="t"><tr><th>When</th><th>College</th><th>Block</th><th>To</th><th></th></tr>' + list.slice(0, 12).map(function (a) {
    return '<tr><td class="small">' + esc(ago(a.createdAt)) + '</td><td>' + esc(a.college) + '</td><td class="num">' + a.count + ' (#' + a.from + '-' + a.to + ')</td><td>' + esc(a.assignee) + '</td><td>' + (a.undone ? '<span class="pill">undone</span>' : (a.canUndo ? '<button class="btn small danger" data-act="undo" data-id="' + esc(a.assignmentId) + '">Undo</button>' : '')) + '</td></tr>';
  }).join('') + '</table></div></div>';
}

function assignArgs() {
  return { level: S.me.role === 'ah' ? 'ah_to_volunteer' : 'head_to_ah', collegeId: val('as-col'), assigneeRoll: val('as-who'), count: val('as-n'), allowPartial: $('as-part') && $('as-part').checked };
}
ACT.preview = function (el) {
  var a = assignArgs();
  S.view.pvSel = { col: a.collegeId, who: a.assigneeRoll, n: a.count, part: a.allowPartial };
  if (!a.assigneeRoll) { toast('Pick who gets the contacts.', true); return; }
  run(el, 'previewAssignment', a).then(function (d) { if (d) { S.view.pv = d; S.view.pvArgs = a; render(); } });
};
ACT.confirmAssign = function (el) {
  var p = S.view.pv, a = Object.assign({}, S.view.pvArgs, { from: p.preview.from, to: p.preview.to, count: p.preview.count });
  run(el, 'confirmAssignment', a).then(function (r) {
    if (!r) { S.view.pv = null; loadTab(true); return; }
    S.view.pv = null; S.view.pvSel = null; toast(r.count + ' contacts given to ' + r.assignee + '.'); loadTab(true);
  });
};
ACT.undo = function (el) {
  var id = el.dataset.id;
  confirmModal('Undo this assignment?', 'Contacts that were already called stay where they are. The rest go back to the pool.', 'Undo assignment', function (btn) {
    run(btn, 'undoAssignment', { assignmentId: id }).then(function (r) { if (r) { closeModal(); toast(r.cleared + ' contacts returned' + (r.kept ? ', ' + r.kept + ' already called were kept' : '') + '.'); S.view.pv = null; loadTab(true); } });
  }, true);
};

/* ---------- team (AH adds and removes volunteers) ---------- */
VIEWS.team = function () {
  var t = S.view.team, pend = S.view.pending || [];
  var out = pageHead('My team', t.team.length + ' volunteer' + (t.team.length === 1 ? '' : 's') + (t.expected ? ' of the ' + esc(t.expected) + ' you expected' : '') + '. Only you can add or remove your volunteers.');
  out += '<div class="card"><h2>Volunteers</h2>' +
    (t.team.length ? '<table class="t">' + t.team.map(function (v) { return '<tr><td><b>' + esc(v.name) + '</b><div class="tiny muted">' + esc(v.roll.toUpperCase()) + '</div></td><td style="text-align:right"><button class="btn small danger" data-act="removeAsk" data-roll="' + esc(v.roll) + '" data-name="' + esc(v.name) + '">Remove</button></td></tr>'; }).join('') + '</table>' : '<p class="muted">Nobody yet. Add volunteers below.</p>') + '</div>';
  out += '<div class="card"><h2>Add a volunteer</h2><p class="muted small">Search by name, or type <b>@</b> and a roll number, like <b>@b26ee</b>.</p>' +
    '<div class="row"><input id="tm-q" type="text" placeholder="Name or @roll" style="flex:1" autocomplete="off"><button class="btn primary" data-act="searchVol">Search</button></div><div id="tm-res">' + searchResultsHtml() + '</div></div>';
  if (pend.length) out += '<div class="card"><h3>Registered, waiting for a team</h3>' + pend.map(function (p) { return '<div class="row between" style="padding:6px 0"><span><b>' + esc(p.name) + '</b> <span class="tiny muted">' + esc(p.roll.toUpperCase()) + '</span></span><button class="btn small" data-act="addVol" data-roll="' + esc(p.roll) + '">Add</button></div>'; }).join('') + '</div>';
  return out;
};
function searchResultsHtml() {
  var r = S.view.found; if (!r) return '';
  if (!r.length) return '<p class="muted small" style="margin-top:8px">Nobody matched. They may already have an AH, or have not registered yet.</p>';
  return '<div style="margin-top:8px">' + r.map(function (p) { return '<div class="row between" style="padding:6px 0"><span><b>' + esc(p.name) + '</b> <span class="tiny muted">' + esc(p.roll.toUpperCase()) + '</span></span><button class="btn small primary" data-act="addVol" data-roll="' + esc(p.roll) + '">Add</button></div>'; }).join('') + '</div>';
}
ACT.searchVol = function (el) {
  run(el, 'searchPeople', { q: val('tm-q'), forAdding: true }).then(function (d) { if (d) { S.view.found = d.people; $('tm-res').innerHTML = searchResultsHtml(); } });
};
ACT.addVol = function (el) {
  run(el, 'addVolunteer', { roll: el.dataset.roll }).then(function (r) { if (r) { toast(r.name + ' added.'); S.view.found = null; loadTab(true); } });
};
ACT.removeAsk = function (el) {
  var roll = el.dataset.roll;
  confirmModal('Remove ' + el.dataset.name + '?', 'Their contacts that are not called yet go back to the college\'s pool, so a Head can give them out again. Contacts they already called keep their results.', 'Remove volunteer', function (btn) {
    run(btn, 'removeVolunteer', { roll: roll }).then(function (r) { if (r) { closeModal(); toast(r.released + ' contacts returned to the pool.'); loadTab(true); } });
  }, true);
};
