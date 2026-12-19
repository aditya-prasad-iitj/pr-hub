/* Head and Mentor screens: overview, priorities, add sheet, approvals, admin */

VIEWS.over = function () {
  var d = S.view.dash;
  if (d.mode !== 'overview') return VIEWS.dash();
  var t = d.totals;
  var green = d.colleges.reduce(function (n, c) { return n + (c.green || 0); }, 0);
  var out = pageHead('Overview', d.colleges.length + ' colleges and ' + d.ahs.length + ' AHs. Every number here is live from the sheets.', '<span class="pill live" title="This page refreshes itself from the sheets every few seconds">Auto-updating</span>');
  out += figs([['Contacts', String(t.total), d.colleges.length + ' colleges'], ['Not given out', String(t.unassigned), pct(t.unassigned, t.total) + '% of all'], ['Called', String(t.called), pct(t.called, t.total) + '% of all'], ['Interested', String(green), pct(green, t.called) + '% of calls', true]]);
  out += bannerHtml(d.banner);
  out += '<div class="card"><div class="row between"><h2>Colleges</h2>' + legendHtml().replace('class="legend"', 'class="legend" style="margin:0"') + '</div><div class="table-scroll"><table class="t"><tr><th>College</th><th>Progress</th><th style="text-align:right">Called</th><th style="text-align:right">Not given</th><th>Results</th></tr>' + d.colleges.map(function (c) {
    var p = { assigned: c.total, called: c.called, green: c.green || 0, blue: c.blue || 0, red: c.red || 0, yellow: c.yellow || 0 };
    return '<tr><td><span class="row" style="gap:8px;flex-wrap:nowrap"><b>' + srcHtml(c.source, c.name) + '</b>' + sheetBtn(c.sheetUrl, c.name) + '</span>' + (c.badge ? ' <span class="pill" style="margin-left:6px">' + esc(c.badge) + '</span>' : '') + '</td><td style="min-width:160px;width:28%">' + stackBar(p, c.total).replace('class="bar"', 'class="bar" style="margin:0"') + '</td><td class="mono" style="text-align:right">' + c.called + '<span class="muted">/' + c.total + '</span></td><td class="mono" style="text-align:right">' + c.unassigned + '</td><td>' + countsLine(p) + '</td></tr>';
  }).join('') + '</table></div></div>';
  out += '<div class="card"><h2>AHs</h2>' + (d.ahs.length ? '<div class="table-scroll"><table class="t"><tr><th>AH</th><th style="text-align:right">Team</th><th style="text-align:right">Called</th><th>Results</th><th>On leave</th><th></th></tr>' + d.ahs.map(function (a) {
    return '<tr><td><b>' + esc(a.name) + '</b></td><td class="mono" style="text-align:right">' + a.volunteers + '</td><td class="mono" style="text-align:right">' + a.called + '<span class="muted">/' + a.assigned + '</span></td><td>' + countsLine(a) + '</td><td>' + (a.onLeave ? '<span class="pill leave">' + a.onLeave + '</span>' : '<span class="muted">&ndash;</span>') + '</td><td style="text-align:right"><button class="btn small" data-act="openAh" data-roll="' + esc(a.roll) + '">Open dashboard</button></td></tr>';
  }).join('') + '</table></div>' : '<p class="muted">No AHs yet.</p>') + '</div>';
  return out;
};
ACT.openAh = function (el) { S.ahPick = el.dataset.roll; S.tab = 'dash'; S.view = {}; loadTab(); };

/* ---------- priorities ---------- */
VIEWS.prio = function () {
  var d = S.view.prio, cols = d.colleges, pr = d.priorities;
  if (!cols.length) return pageHead('College priorities') + '<div class="card center"><h1>No sheets yet</h1><p>Add a sheet first, then set which colleges come first.</p></div>';
  function sel(id, cur, blank) { return '<select id="' + id + '"><option value="">' + esc(blank) + '</option>' + cols.map(function (c) { return '<option value="' + esc(c.id) + '"' + (c.id === cur ? ' selected' : '') + '>' + esc(c.name) + ' (' + c.unassigned + ' not given out)</option>'; }).join('') + '</select>'; }
  var meta = d.setByName ? 'Last set by ' + esc(d.setByName) + ' ' + esc(ago(pr.setAt)) + '.' : 'Not set yet.';
  if (!d.canEdit) {
    return pageHead('College priorities', meta + ' Only Heads can change these.') + bannerHtml(d.banner);
  }
  var rank = ['1st', '2nd', '3rd'];
  return pageHead('College priorities', meta + ' AHs see these on their dashboard and in the Assign list. They guide, they do not block.', '<button class="btn primary" data-act="savePrio">Save priorities</button>') +
    '<div class="grid two"><div class="card"><h2>Volunteer calling</h2><p class="small muted">Which colleges AHs should give volunteers\' blocks from, in order.</p>' +
    rank.map(function (r, i) { return '<div class="field"><label for="pv' + i + '">' + r + ' choice</label>' + sel('pv' + i, pr.volunteerCalling[i], i === 0 ? 'Pick a college' : 'None') + '</div>'; }).join('') + '</div>' +
    '<div class="card"><h2>AH calling</h2><p class="small muted">Two or three colleges AHs should call from themselves.</p>' +
    [0, 1, 2].map(function (i) { return '<div class="field"><label for="pa' + i + '">Option ' + (i + 1) + '</label>' + sel('pa' + i, pr.ahCalling[i], i < 2 ? 'Pick a college' : 'None') + '</div>'; }).join('') + '</div></div>';
};
ACT.savePrio = function (el) {
  function pick(prefix) { return [0, 1, 2].map(function (i) { return val(prefix + i); }).filter(Boolean); }
  run(el, 'setPriorities', { volunteerCalling: pick('pv'), ahCalling: pick('pa') }, 'Priorities saved. AHs can see them now.').then(function (r) { if (r) loadTab(true); });
};

/* ---------- add sheet wizard ---------- */
VIEWS.sheets = function () {
  var step = S.view.sheetStep || 1;
  if (step === 1) {
    return pageHead('Add a sheet', 'The site makes its own working copy and only ever uses the copy. Your original is never changed.') + '<div class="card" style="max-width:720px"><h2>Sheet link</h2><p class="muted small">Share the original with the PR account first. View access is enough.</p>' +
      '<div class="field"><label for="sh-url">Google Sheets link</label><input id="sh-url" type="text" inputmode="url" placeholder="https://docs.google.com/spreadsheets/d/..."></div>' +
      '<div class="field"><label for="sh-name">Name on the site and in the master list</label><input id="sh-name" type="text" maxlength="80" placeholder="e.g. Round 2"></div>' +
      '<div class="field"><label for="sh-sec">Section in the master list</label><select id="sh-sec"><option>FOR AHs</option><option>FOR VOLUNTEERS</option><option>FOR HEADS</option><option>DATA FOR CALLING</option></select></div>' +
      (S.view.sheetErr ? '<div class="note bad">' + S.view.sheetErr + '</div>' : '') +
      '<button class="btn primary" data-act="sheetStart">Make a copy and check it</button></div>';
  }
  if (step === 2) {
    var st = S.view.sheetStart, n = st.tabs.filter(function (t) { return t.looksLikeLeads; }).length;
    return pageHead('Choose the tabs', st.tabs.length + ' tabs found, ' + n + ' look like contact lists. Untick any that are not, and open a tab to fix a column the site guessed wrong.',
      '<a class="btn small" href="' + esc(st.copy_url) + '" target="_blank" rel="noopener">' + EXT_IC + ' Open working copy</a>') +
      (st.resumed ? '<div class="note">This sheet was started earlier and not finished, so the same working copy is used again.</div>' : '') +
      '<div class="card tabs-list">' + st.tabs.map(tabCardHtml).join('') + '</div>' +
      '<div class="row"><button class="btn primary" data-act="sheetConfirm">Add the ticked tabs</button><button class="btn" data-act="sheetReset">Start over</button></div>';
  }
  if (step === 'adding') {
    var pr = S.view.sheetProg, doneN = pr.items.filter(function (x) { return x.state === 'done' || x.state === 'failed'; }).length;
    return pageHead('Adding tabs', 'Each tab is copied in, checked and linked to people one at a time. Keep this page open.') +
      '<div class="card"><div class="row between"><b>' + doneN + ' of ' + pr.items.length + ' done</b><span class="muted small">' + esc(pr.phase || '') + '</span></div>' +
      '<div class="bar" style="height:10px;margin:14px 0 6px"><span style="width:' + Math.round(doneN / Math.max(1, pr.items.length) * 100) + '%;background:var(--ink)"></span></div>' +
      '<div class="prog">' + pr.items.map(function (x) {
        var icon = x.state === 'done' ? '<span class="pi ok">&#10003;</span>' : x.state === 'failed' ? '<span class="pi bad">!</span>' : x.state === 'working' ? spin('') : '<span class="pi">&middot;</span>';
        return '<div class="row between"><span class="row" style="gap:10px">' + icon + '<b>' + esc(x.name) + '</b></span><span class="small ' + (x.state === 'failed' ? 'err' : 'muted') + '">' +
          (x.state === 'done' ? x.result.leads + ' contacts' + (x.result.already ? ' (already added)' : '') : x.state === 'failed' ? esc(x.error) : x.state === 'working' ? 'Adding… large tabs take up to a minute' : 'Waiting') + '</span></div>';
      }).join('') + '</div></div>';
  }
  var rep = S.view.sheetDone;
  return pageHead(!rep.ok.length ? 'Nothing was added' : rep.failed.length ? 'Added, with problems' : 'Sheet added', rep.ok.length + ' tab' + (rep.ok.length === 1 ? '' : 's') + ' added' + (rep.failed.length ? ', ' + rep.failed.length + ' could not be added' : '') + '.',
    '<a class="btn small" href="' + esc(rep.copy_url) + '" target="_blank" rel="noopener">' + EXT_IC + ' Open working copy</a>') +
    (rep.failed.length ? '<div class="card"><h2>Not added</h2>' + rep.failed.map(function (x) { return '<div class="note bad"><b>' + esc(x.name) + ':</b> ' + esc(x.error) + '</div>'; }).join('') + '<button class="btn" data-act="sheetRetry">Try these again</button></div>' : '') +
    '<div class="card">' + rep.ok.map(function (x) {
      var c = x.result;
      return '<div class="res"><div class="row between"><b>' + esc(x.name) + '</b><span class="mono small">' + c.leads + ' contacts</span></div><p class="small muted">' +
        (c.already ? 'Already added earlier.' : 'Statuses tidied: ' + c.statusesFixed + (c.statusesUnknown ? ', unreadable: ' + c.statusesUnknown : '') + '. Names linked: ' + c.linkedAH + ' AH, ' + c.linkedVolunteers + ' volunteer.' + (c.addedColumns.length ? ' Columns added: ' + esc(c.addedColumns.join(', ')) + '.' : '')) + '</p>' +
        (c.unmatchedNames && c.unmatchedNames.length ? '<p class="small muted">Names that match nobody yet: ' + c.unmatchedNames.map(function (u) { return esc(u.name) + ' (' + u.count + ')'; }).join(', ') + '.</p>' : '') + '</div>';
    }).join('') + '<button class="btn primary" data-act="sheetReset">Add another sheet</button></div>';
};

var MAP_FIELDS = [['name', 'Name', true], ['contact', 'Contact', true], ['email', 'Email', false], ['status', 'Status', false], ['remarks', 'Remarks', false], ['volunteer', 'Volunteer', false], ['ah', 'AH', false]];
function tabCardHtml(t, i) {
  if (!t.header) return '<div class="tabrow off"><label class="row" style="margin:0;gap:12px"><input type="checkbox" disabled> <b>' + esc(t.title) + '</b></label><span class="small muted">Empty tab</span></div>';
  var v = t.verify || {};
  var found = MAP_FIELDS.filter(function (f) { return t.map && t.map[f[0]] !== undefined; }).map(function (f) { return f[1]; }).join(', ');
  return '<div class="tabrow"><div class="row between"><label class="row" style="margin:0;gap:12px;color:var(--ink);font-weight:600"><input type="checkbox" id="tb-inc-' + i + '"' + (t.looksLikeLeads ? ' checked' : '') + '> ' + esc(t.title) + '</label>' +
    '<span class="small muted num">' + (v.rows || 0) + ' contacts' + (v.badPhones ? ' &middot; ' + v.badPhones + ' bad numbers' : '') + (v.duplicatePhones ? ' &middot; ' + v.duplicatePhones + ' repeated' : '') + '</span></div>' +
    '<details><summary class="small muted">Columns found: ' + esc(found || 'none') + ' &middot; edit</summary>' +
    '<div class="grid" style="gap:0 20px;margin-top:14px"><div class="field"><label for="tb-college-' + i + '">College name</label><input type="text" id="tb-college-' + i + '" value="' + esc(t.title) + '" maxlength="60"></div>' +
    '<div class="field"><label for="tb-hr-' + i + '">Header row</label><input type="number" id="tb-hr-' + i + '" value="' + (t.headerRow || 1) + '" min="1"></div>' +
    MAP_FIELDS.map(function (f) {
      var cur = t.map ? t.map[f[0]] : undefined;
      return '<div class="field"><label for="tb-' + f[0] + '-' + i + '">' + f[1] + (f[2] ? '' : ' (optional)') + '</label><select id="tb-' + f[0] + '-' + i + '"><option value="">' + (f[2] ? 'Pick a column' : 'None (the site adds one)') + '</option>' +
        t.header.map(function (h, c) { return '<option value="' + c + '"' + (cur === c ? ' selected' : '') + '>' + esc((h || '(blank)') + ' - col ' + (c + 1)) + '</option>'; }).join('') + '</select></div>';
    }).join('') + '</div></details></div>';
}
ACT.sheetStart = function (el) {
  if (!val('sh-url')) { toast('Paste a link first.', true); return; }
  S.view.sheetErr = '';
  var args = { url: val('sh-url'), name: val('sh-name'), section: val('sh-sec') };
  el.dataset.busy = '1'; el.disabled = true; el.innerHTML = spin('Making a working copy… this takes 10–40 seconds');
  api('addSheetStart', args).then(function (d) {
    S.view.sheetStart = d; S.view.sheetStep = 2; S.view.sheetArgs = args; render(); window.scrollTo(0, 0);
  }, function (e) {
    delete el.dataset.busy; el.disabled = false; el.innerHTML = 'Make a copy and check it';
    var msg = esc(e.error || 'Could not copy the sheet.').replace(/(https:\/\/docs\.google\.com\/[^\s<]+)/, '<a href="$1" target="_blank" rel="noopener">open it</a>');
    S.view.sheetErr = msg; render();
  });
};
function readTabs() {
  return S.view.sheetStart.tabs.map(function (t, i) {
    if (!t.header) return null;
    var inc = $('tb-inc-' + i); if (!inc || !inc.checked) return null;
    var map = {};
    MAP_FIELDS.forEach(function (f) { var v = val('tb-' + f[0] + '-' + i); if (v !== '' && !isNaN(+v)) map[f[0]] = +v; });
    return { gid: t.gid, include: true, collegeName: val('tb-college-' + i), headerRow: val('tb-hr-' + i), map: map, title: t.title };
  }).filter(Boolean);
}
/* one tab per server call, so a big sheet never runs into a time limit and the screen shows what is happening */
function addTabs(tabs) {
  var copy = S.view.sheetStart.copy_id;
  S.view.sheetProg = { items: tabs.map(function (t) { return { tab: t, name: t.collegeName || t.title, state: 'waiting' }; }), phase: '' };
  S.view.sheetStep = 'adding'; render(); window.scrollTo(0, 0);
  var items = S.view.sheetProg.items, i = 0;
  function next() {
    if (i >= items.length) return finish();
    var it = items[i++]; it.state = 'working'; S.view.sheetProg.phase = 'Adding ' + it.name; render();
    api('addSheetTab', { copy_id: copy, tab: it.tab }).then(function (r) { it.state = 'done'; it.result = r; render(); next(); },
      function (e) { it.state = 'failed'; it.error = e.error || 'Failed.'; render(); next(); });
  }
  function finish() {
    var ok = items.filter(function (x) { return x.state === 'done'; }), failed = items.filter(function (x) { return x.state === 'failed'; });
    var show = function () { S.view.sheetDone = { ok: ok, failed: failed, copy_url: S.view.sheetStart.copy_url }; S.view.sheetStep = 3; render(); window.scrollTo(0, 0); };
    if (!ok.length) return show();
    S.view.sheetProg.phase = 'Finishing: master list and sheet watcher'; render();
    api('addSheetFinish', { copy_id: copy }).then(show, function (e) { failed.push({ name: 'Finishing', error: e.error || 'Could not finish.' }); show(); });
  }
  next();
}
ACT.sheetConfirm = function () {
  var tabs = readTabs();
  if (!tabs.length) { toast('Tick at least one tab.', true); return; }
  var bad = tabs.filter(function (t) { return t.map.name === undefined || t.map.contact === undefined; })[0];
  if (bad) { toast('Choose the Name and Contact columns for "' + bad.title + '".', true); return; }
  addTabs(tabs);
};
ACT.sheetRetry = function () { addTabs(S.view.sheetDone.failed.filter(function (x) { return x.tab; }).map(function (x) { return x.tab; })); };
ACT.sheetReset = function () { S.view.sheetStep = 1; S.view.sheetStart = null; S.view.sheetErr = ''; render(); };

/* ---------- approvals and admin ---------- */
VIEWS.appr = function () {
  var p = S.view.pending || [];
  var out = pageHead('Approvals', p.length ? p.length + ' waiting.' : 'Nobody is waiting right now.') + '<div class="card"><h2>Waiting for approval</h2>' + (p.length ? p.map(function (u) {
    return '<div class="row between" style="padding:16px 0;border-bottom:1px solid var(--rule)"><span><b>' + esc(u.name) + '</b> <span class="pill">' + esc(ROLE_NAME[u.role] || u.role) + '</span><div class="tiny muted">' + esc(u.roll.toUpperCase()) + (u.expected_volunteers ? ' &middot; expects ' + esc(u.expected_volunteers) + ' volunteers' : '') + '</div></span>' +
      '<span class="row"><button class="btn small primary" data-act="approve" data-roll="' + esc(u.roll) + '" data-yes="1">Approve</button><button class="btn small danger" data-act="approve" data-roll="' + esc(u.roll) + '" data-yes="0">Reject</button></span></div>';
  }).join('') : '<p class="muted">Nobody is waiting.</p>') + '</div>';
  if (S.me.isAdmin) {
    out += '<div class="card"><h2>Role exception (admin)</h2><p class="muted small">For people whose roll number does not follow the batch rule, such as M.Tech or PhD students.</p>' +
      '<div class="field"><label for="ex-roll">Roll number</label><input id="ex-roll" type="text" autocapitalize="none"></div>' +
      '<div class="field"><label for="ex-role">Role</label><select id="ex-role"><option value="volunteer">Volunteer</option><option value="ah">AH</option><option value="head">Head</option><option value="mentor">Mentor</option></select></div>' +
      '<div class="field"><label for="ex-why">Reason</label><input id="ex-why" type="text" maxlength="200"></div><button class="btn primary" data-act="grant">Grant</button></div>';
  }
  return out;
};
ACT.approve = function (el) {
  run(el, 'approveUser', { roll: el.dataset.roll, approve: el.dataset.yes === '1' }, el.dataset.yes === '1' ? 'Approved.' : 'Rejected.').then(function (r) { if (r) loadTab(true); });
};
ACT.grant = function (el) {
  run(el, 'grantException', { roll: val('ex-roll'), role: val('ex-role'), reason: val('ex-why') }, 'Exception saved. They can register now.');
};

/* ---------- test mode (admins only) ---------- */
VIEWS.test = function () {
  var t = S.view.test;
  var out = pageHead('Test mode', 'Try every role without other people\u2019s accounts. Add a demo team, then view the site as any of them.');
  out += '<div class="grid two"><div class="card"><h2>Switch</h2><p class="small muted">While test mode is on, admins can view the site as anyone. Turn it off before the real team starts using the site.</p>' +
    '<label class="switch"><input type="checkbox" data-act="testToggle"' + (t.on ? ' checked' : '') + '> Test mode is ' + (t.on ? 'on' : 'off') + '</label></div>' +
    '<div class="card"><h2>Demo team</h2><p class="small muted">A demo Head, two demo AHs, seven demo volunteers and a demo Mentor. ' + (S.realMe.role === 'ah' ? 'Two of the volunteers join your own team. ' : '') + 'They cannot sign in. Removing them returns their uncalled contacts to the pool; results they recorded stay.</p>' +
    '<div class="row"><button class="btn primary" data-act="demoAdd"' + (t.on ? '' : ' disabled') + '>' + (t.demoCount ? 'Add missing demo people' : 'Add demo team') + '</button>' + (t.demoCount ? '<button class="btn danger" data-act="demoRemove">Remove demo team (' + t.demoCount + ')</button>' : '') + '</div></div></div>';
  out += '<div class="card"><h2>View the site as</h2>' + (t.on ? '' : '<p class="small muted">Turn test mode on to use this.</p>') + '<div class="people-list">' + t.people.filter(function (p) { return !p.me; }).map(function (p) {
    return '<div class="row between"><span class="row" style="gap:10px"><b>' + esc(p.name) + '</b><span class="pill">' + esc(ROLE_NAME[p.role] || p.role) + '</span>' + (p.demo ? '<span class="pill warn">Demo</span>' : '') + '</span><button class="btn small" data-act="viewAs" data-roll="' + esc(p.roll) + '"' + (t.on ? '' : ' disabled') + '>View as</button></div>';
  }).join('') + '</div></div>';
  return out;
};
ACT.testToggle = function (el) { api('setTestMode', { on: el.checked }, true).then(function (r) { toast(r.on ? 'Test mode is on.' : 'Test mode is off.'); loadTab(true); }, function (e) { toast(e.error, true); loadTab(true); }); };
ACT.demoAdd = function (el) { var b = el.innerHTML; el.disabled = true; api('addDemoTeam', {}, true).then(function (r) { toast(r.added + ' demo people added.'); loadTab(true); }, function (e) { el.disabled = false; el.innerHTML = b; toast(e.error, true); }); };
ACT.demoRemove = function () {
  confirmModal('Remove the demo team?', 'Their uncalled contacts go back to the pool. Results they recorded stay in the sheets.', 'Remove demo team', function (btn) {
    btn.disabled = true;
    api('removeDemoTeam', {}, true).then(function (r) { closeModal(); toast(r.removed + ' removed, ' + r.released + ' contacts returned.'); loadTab(true); }, function (e) { btn.disabled = false; toast(e.error, true); });
  }, true);
};
