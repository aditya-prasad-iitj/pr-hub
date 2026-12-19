/* boot: who am I, registration, navigation, which screen loads which data */
var NAV = {
  volunteer: [['leads', 'My contacts'], ['follow', 'Follow-ups'], ['cal', 'Calendar']],
  ah: [['dash', 'Dashboard'], ['assign', 'Assign'], ['team', 'Team'], ['leads', 'My calls'], ['cal', 'Calendar'], ['report', 'Report']],
  head: [['over', 'Overview'], ['assign', 'Assign'], ['prio', 'Priorities'], ['sheets', 'Add sheet'], ['appr', 'Approvals'], ['cal', 'Calendar'], ['report', 'Report']],
  mentor: [['over', 'Overview'], ['prio', 'Priorities'], ['cal', 'Calendar'], ['report', 'Report']]
};
var ROLE_NAME = { volunteer: 'Volunteer', ah: 'AH', head: 'Head', mentor: 'Mentor' };

var LOGO_INNER = '<rect width="64" height="64" rx="15" fill="#1b2129"/> <path transform="translate(16.5 16.5) scale(1.3)" fill="none" stroke="#ecf0f4" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>';
function navFor(me) {
  var n = (NAV[me.role] || []).slice();
  if (me.isAdmin && !n.some(function (x) { return x[0] === 'sheets'; })) n.push(['sheets', 'Add sheet']);
  if (me.isAdmin && !n.some(function (x) { return x[0] === 'appr'; })) n.push(['appr', 'Approvals']);
  if (S.realMe && S.realMe.isAdmin && !S.actAs) n.push(['test', 'Test mode']);
  return n;
}
var ICON_PATHS = {
  leads: '<path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  follow: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  dash: '<path d="M3 13h4l3-8 4 14 3-6h4"/>',
  over: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  assign: '<path d="M6 3v6a3 3 0 0 0 3 3h6a3 3 0 0 1 3 3v6"/><path d="M15 18l3 3 3-3"/><circle cx="6" cy="3" r="0.5"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/>',
  report: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  prio: '<path d="M10 6h11M10 12h11M10 18h11"/><path d="M4 6h1v4M4 10h2M3.5 14.5a1.2 1.2 0 0 1 2 1L4 18h2.2"/>',
  sheets: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 12v6M9 15h6"/>',
  appr: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/>',
  test: '<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7 15h10"/>'
};
function icon(name) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + (ICON_PATHS[name] || '') + '</svg>'; }
function roleBadge(me) {
  return '<span class="role">' + esc(ROLE_NAME[me.role] || me.role) + '</span>' + (me.isAdmin ? '<span class="role quiet">Admin</span>' : '');
}

function topHtml() {
  var me = S.me;
  var brand = '<div class="brand"><svg class="logo" viewBox="0 0 64 64" aria-hidden="true">' + LOGO_INNER + '</svg><span>PR Hub</span></div>';
  if (!me) return '<div class="mbar solo">' + brand + '</div>';
  var nav = navFor(me), cur = nav.filter(function (n) { return n[0] === S.tab; })[0];
  var side = '<aside class="side' + (S.menuOpen ? ' open' : '') + '" aria-label="Main">' +
    '<div class="side-head">' + brand + '<button class="btn ghost icon-btn close-nav" data-act="menu" aria-label="Close menu"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
    '<div class="me"><div class="av" aria-hidden="true">' + esc(initials(me.name)) + '</div><div class="me-t"><div class="me-n" title="' + esc(S.who.email || '') + '">' + esc(me.name) + '</div><div class="me-r">' + roleBadge(me) + '</div></div></div>' +
    '<nav class="snav">' + nav.map(function (n) {
      return '<button data-act="tab" data-tab="' + n[0] + '"' + (S.tab === n[0] ? ' aria-current="page"' : '') + '>' + icon(n[0]) + '<span>' + esc(n[1]) + '</span></button>';
    }).join('') + '</nav>' +
    '<div class="side-foot"><div class="tiny muted ellip">' + esc(S.who.email || '') + '</div>' +
    (CFG ? '<a href="#" data-act="signOut">Sign out or switch account</a>' : '<a href="' + esc(switchUrl()) + '" target="_top">Switch Google account</a>') + '</div></aside>';
  var mbar = '<div class="mbar"><button class="btn ghost icon-btn" data-act="menu" aria-label="Open menu" aria-expanded="' + !!S.menuOpen + '"><svg class="ic" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>' +
    '<div class="mbar-t"><div class="mbar-page">' + esc(cur ? cur[1] : '') + '</div><div class="mbar-me">' + esc(me.name) + ' &middot; <span class="gold">' + esc(ROLE_NAME[me.role] || me.role) + '</span></div></div>' +
    '<div class="av sm" aria-hidden="true">' + esc(initials(me.name)) + '</div></div>';
  return side + mbar + (S.menuOpen ? '<div class="nav-scrim" data-act="menu"></div>' : '');
}
function testBand() {
  var me = S.me;
  return S.actAs && me ? '<div class="testband"><span>Test mode: viewing as <b>' + esc(me.name) + '</b> (' + esc(ROLE_NAME[me.role] || me.role) + '). Actions are real and logged as a test.</span><button class="btn small" data-act="stopAs">Back to me</button></div>' : '';
}
ACT.menu = function () { S.menuOpen = !S.menuOpen; render(); };

function skeleton() {
  return '<div class="skel" aria-busy="true" aria-label="Loading"><div class="ph"><div><i style="width:280px;height:40px"></i><i style="width:420px;height:16px;margin-top:14px"></i></div></div>' +
    '<div class="figs">' + [1, 2, 3, 4].map(function () { return '<div class="fig"><i style="width:70px;height:12px"></i><i style="width:90px;height:36px;margin-top:12px"></i></div>'; }).join('') + '</div>' +
    '<div class="card"><i style="width:200px;height:20px"></i><i style="width:100%;height:12px;margin-top:22px"></i><i style="width:92%;height:12px;margin-top:12px"></i><i style="width:96%;height:12px;margin-top:12px"></i></div></div>';
}

function currentView() {
  var w = S.who;
  if (!w.signedIn) return '<div class="card center" style="margin-top:48px"><h1>Sign in needed</h1><p>Open this page while signed in to your <b>@iitj.ac.in</b> Google account.</p><a class="btn primary" href="' + esc(switchUrl()) + '" target="_top">Choose a Google account</a></div>';
  if (!w.registered) return w.problem ? problemView(w) : registerView(w);
  var st = w.user.status;
  if (st === 'pending') return pendingView(w);
  if (st !== 'active') return '<div class="card center"><h1>Account not active</h1><p class="muted">Ask a Head or an admin about your account.</p></div>';
  if (S.view.error) return '<div class="card"><p class="err">' + esc(S.view.error) + '</p><button class="btn" data-act="reload">Try again</button></div>';
  if (S.loading && !S.view.loaded) return skeleton();
  var f = VIEWS[S.tab];
  return f ? f() : '<div class="card">Nothing here yet.</div>';
}

/* Google picks the account for an Apps Script page; this sends people to Google's account chooser and back. */
function switchUrl() {
  var back = (S.who && S.who.appUrl) || location.href;
  return 'https://accounts.google.com/AccountChooser?continue=' + encodeURIComponent(back);
}
function accountLine(email) {
  return '<p class="small muted" style="margin-top:16px">Signed in as <b>' + esc(email || 'unknown') + '</b>. <a href="' + esc(switchUrl()) + '" target="_top">Use a different Google account</a></p>';
}
function problemView(w) {
  return '<div class="card center" style="margin-top:48px"><h1>Cannot register yet</h1><p>' + esc(w.message || 'Your account cannot register.') + '</p><a class="btn primary" href="' + esc(switchUrl()) + '" target="_top">Use a different Google account</a>' + accountLine(w.email) + '</div>';
}

function batchTableHtml(bt) {
  return '<table class="t"><tr><th>Batch</th><th>Role this year</th></tr>' + ['volunteer', 'ah', 'head', 'mentor'].map(function (r) {
    return '<tr><td>' + esc(bt[r]) + '</td><td>' + esc(ROLE_NAME[r]) + '</td></tr>';
  }).join('') + '</table>';
}

function registerView(w) {
  var isAH = w.role === 'ah';
  return '<div style="max-width:640px;margin:0 auto">' + pageHead('Welcome to the PR Hub') + '<div class="card"><p class="muted" style="margin-bottom:24px">Your roll number <b>' + esc(w.roll.toUpperCase()) + '</b> gives you the role <span class="pill">' + esc(ROLE_NAME[w.role] || w.role) + '</span>. Roles come from your batch, so there is nothing to choose.</p>' +
    '<div class="field"><label for="r-name">Full name</label><input id="r-name" type="text" autocomplete="name" maxlength="60"></div>' +
    '<div class="field"><label for="r-phone">Mobile number</label><input id="r-phone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="10 digits"></div>' +
    '<div class="field"><label for="r-alias">Other names people may call you (optional, comma separated)</label><input id="r-alias" type="text" maxlength="80"></div>' +
    (isAH ? '<div class="field"><label for="r-exp">How many volunteers do you have?</label><input id="r-exp" type="number" min="0" max="50" inputmode="numeric"></div>' : '') +
    '<button class="btn primary" data-act="register">Register</button>' + accountLine(w.email) + '</div>' +
    '<div class="card flat"><h3 style="margin-bottom:8px">Who gets which role this academic year</h3>' + batchTableHtml(w.batchTable) + '<p class="muted small" style="margin-top:12px">Roles change every 1 July.</p></div></div>';
}

function pendingView(w) {
  var isV = w.user.role === 'volunteer';
  return '<div class="card center" style="margin-top:48px"><h1>Almost there</h1><p>' + (isV ? 'Your AH adds you to their team. Tell them your roll number: <b>' + esc(w.roll.toUpperCase()) + '</b>.' : 'A Head will approve your registration soon.') + '</p><button class="btn" data-act="reload">Check again</button></div>';
}

ACT.register = function (el) {
  var args = { name: val('r-name'), phone: val('r-phone'), aliases: val('r-alias') };
  if ($('r-exp')) args.expected_volunteers = val('r-exp');
  run(el, 'register', args).then(function (d) { if (d) { toast('Registered.'); boot(); } });
};

/* which data each tab needs; VIEWS[tab]() renders from S.view */
/* Each tab declares the read calls it needs; they go to the server as ONE batch.
   put(view, data) stores a result. Results are kept per tab, so going back to a tab shows it at once
   and refreshes quietly in the background. */
function C(name, args, put, soft) { return { name: name, args: args || {}, put: put, soft: soft }; }
var LOADERS = {
  leads: function () { return [C('myLeads', {}, function (v, d) { v.leads = d; })]; },
  follow: function () { return [C('myLeads', {}, function (v, d) { v.leads = d; })]; },
  dash: function () { return [C('dashboardData', S.ahPick ? { ahRoll: S.ahPick } : {}, function (v, d) { v.dash = d; })]; },
  over: function () { return [C('dashboardData', {}, function (v, d) { v.dash = d; })]; },
  assign: function () {
    var list = [C('listColleges', { mode: 'volunteer' }, function (v, d) { v.cols = d; }), C('myAssignments', {}, function (v, d) { v.assigns = d.assignments; })];
    list.push(S.me.role === 'ah' ? C('myTeam', {}, function (v, d) { v.team = d.team; }) : C('dashboardData', {}, function (v, d) { v.ahs = d.ahs; }));
    return list;
  },
  team: function () { return [C('myTeam', {}, function (v, d) { v.team = d; }), C('listPending', {}, function (v, d) { v.pending = d.pending; })]; },
  prio: function () { return [C('getPriorities', {}, function (v, d) { v.prio = d; })]; },
  sheets: function () { return []; },
  appr: function () { return [C('listPending', {}, function (v, d) { v.pending = d.pending; })]; },
  cal: function (v) {
    var args = { month: v.month || S.who.today.slice(0, 7) }; if (v.calAh) args.ahRoll = v.calAh;
    var list = [C('calendarData', args, function (v2, d) { v2.cal = d; v2.month = d.month; }), C('myLeave', {}, function (v2, d) { v2.myLeave = d.leave; }, true)];
    if (S.me.role === 'ah') list.push(C('myTeam', {}, function (v2, d) { v2.team = d; }));
    return list;
  },
  report: function (v) {
    var args = { day: v.day || S.who.today };
    if (v.reportAh && v.reportAh !== 'all') args.ahRoll = v.reportAh;
    var list = [C('reportData', args, function (v2, d) { v2.report = d; })];
    if (S.me.role !== 'ah' && !v.ahList) list.push(C('dashboardData', {}, function (v2, d) { v2.ahList = d.ahs; }));
    return list;
  }
};
var CACHE = {};
function cacheKey(tab) { return (S.actAs || 'me') + '|' + tab + '|' + (S.ahPick || ''); }

/* run a list of calls as one batch; fills view; rejects with the first hard error */
function runCalls(calls, view) {
  if (!calls.length) return Promise.resolve();
  return api('batch', { calls: calls.map(function (c) { return [c.name, c.args]; }) }).then(function (res) {
    var err = null;
    res.forEach(function (r, i) {
      if (r.ok) calls[i].put(view, r.data);
      else if (calls[i].soft) calls[i].put(view, { leave: [] });
      else if (!err) err = r;
    });
    if (err) throw err;
  });
}

function loadTab(silent) {
  var tab = S.tab;
  if (tab === 'test') {
    if (!silent) { S.loading = true; S.view.loaded = false; render(); }
    return api('testStatus', {}, true).then(function (d) { if (tab !== S.tab) return; S.view.test = d; S.loading = false; S.view.loaded = true; render(); },
      function (e) { S.loading = false; S.view.error = e.error; render(); });
  }
  var f = LOADERS[tab];
  if (!f) { render(); return; }
  var view = S.view;
  if (!silent) { S.loading = true; view.loaded = false; render(); }
  runCalls(f(view), view).then(function () {
    CACHE[cacheKey(tab)] = view;
    if (tab !== S.tab || view !== S.view) return;
    S.loading = false; view.loaded = true; view.error = null; render(); startPolling();
  }, function (e) {
    if (tab !== S.tab) return;
    S.loading = false; if (!silent) { view.error = e.error || 'Could not load.'; render(); } else toast(e.error || 'Could not refresh.', true);
  });
}

/* after the first screen is up, fetch every other tab in one batch so switching feels instant */
function prefetchAll() {
  if (!S.me || S.me.status !== 'active') return;
  var tabs = navFor(S.me).map(function (n) { return n[0]; }).filter(function (t) { return t !== S.tab && t !== 'test' && LOADERS[t] && !CACHE[cacheKey(t)]; });
  var all = [], seen = {}, views = {};
  tabs.forEach(function (t) {
    views[t] = {};
    LOADERS[t](views[t]).forEach(function (c) {
      var k = c.name + JSON.stringify(c.args);
      if (!seen[k]) { seen[k] = { name: c.name, args: c.args, soft: c.soft, puts: [] }; all.push(seen[k]); }
      seen[k].puts.push({ view: views[t], put: c.put });
    });
  });
  if (!all.length) return;
  all = all.slice(0, 12);
  api('batch', { calls: all.map(function (c) { return [c.name, c.args]; }) }).then(function (res) {
    var failed = {};
    res.forEach(function (r, i) {
      all[i].puts.forEach(function (p) {
        if (r.ok) p.put(p.view, r.data); else if (all[i].soft) p.put(p.view, { leave: [] }); else failed[tabs.filter(function (t) { return views[t] === p.view; })[0]] = 1;
      });
    });
    tabs.forEach(function (t) {
      var covered = LOADERS[t](views[t]).every(function (c) { return seen[c.name + JSON.stringify(c.args)] && all.indexOf(seen[c.name + JSON.stringify(c.args)]) >= 0; });
      if (covered && !failed[t] && !CACHE[cacheKey(t)]) { views[t].loaded = true; CACHE[cacheKey(t)] = views[t]; }
    });
  }, function () { /* prefetch is best effort */ });
}

function boot() {
  if (CFG) {
    // hosted site: make sure there is a fresh Google sign-in before asking the server anything
    if (!AUTH.ready && !AUTH.msg) { initGoogle(boot); return; }
    if (!tokenFresh()) loadSavedToken();
    if (!tokenFresh()) {
      renderSignIn();
      if (AUTH.ready) google.accounts.id.prompt();
      return;
    }
    scheduleRefresh();
  }
  var first = (window.__BOOT__ && window.__BOOT__.ok && !boot.done) ? Promise.resolve(window.__BOOT__.data) : api('whoAmI', {}, true);
  boot.done = true;
  first.then(function (real) {
    S.realMe = real.user || null;
    if (S.actAs && !(S.realMe && S.realMe.isAdmin)) setActAs('');
    return S.actAs ? api('whoAmI').catch(function (e) { setActAs(''); toast(e.error || 'Could not switch.', true); return real; }) : real;
  }).then(function (w) {
    S.who = w; S.me = w.user || null;
    if (S.me && S.me.status === 'active') {
      var nav = navFor(S.me);
      if (!S.tab || !nav.some(function (n) { return n[0] === S.tab; })) S.tab = nav[0][0];
      loadTab();
      setTimeout(prefetchAll, 300);
    } else render();
  }, function (e) {
    $('app').innerHTML = '<div class="card"><h1>Could not start</h1><p class="err">' + esc(e.error || 'Unknown error') + '</p><button class="btn" data-act="reload">Try again</button></div>';
  });
}
/* a few minutes before the sign-in runs out, ask Google quietly for a new one (no screen if one account was used) */
function scheduleRefresh() {
  clearTimeout(scheduleRefresh.t);
  var wait = AUTH.exp - Date.now() - 5 * 60 * 1000;
  if (wait > 0 && AUTH.ready) scheduleRefresh.t = setTimeout(function () { google.accounts.id.prompt(); }, wait);
}
function setActAs(roll) {
  S.actAs = roll || '';
  try { if (roll) sessionStorage.setItem('prh_as', roll); else sessionStorage.removeItem('prh_as'); } catch (e) { /* storage may be blocked */ }
}
ACT.viewAs = function (el) { dropCache(); setActAs(el.dataset.roll); S.tab = ''; S.view = {}; boot(); window.scrollTo(0, 0); };
ACT.stopAs = function () { dropCache(); setActAs(''); S.tab = 'test'; S.view = {}; boot(); window.scrollTo(0, 0); };
ACT.reload = function () { if (S.me && S.me.status === 'active') loadTab(); else boot(); };
ACT.tab = function (el) { S.ahPick = null; S.menuOpen = false; go(el.dataset.tab); window.scrollTo(0, 0); };
