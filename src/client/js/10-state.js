/* state, the API wrapper, and the render loop */
var S = { who: null, me: null, realMe: null, actAs: '', tab: '', view: {}, loading: false, timer: null, ah: null };
try { S.actAs = sessionStorage.getItem('prh_as') || ''; } catch (e) { S.actAs = ''; }
var ACT = {};

/* calls that only read; anything else changed data, so kept copies of other tabs are dropped */
var READS = { whoAmI: 1, batch: 1, myLeads: 1, dashboardData: 1, listColleges: 1, myAssignments: 1, myTeam: 1, listPending: 1, getPriorities: 1, calendarData: 1, myLeave: 1, reportData: 1, testStatus: 1, searchPeople: 1, sheetLink: 1, previewAssignment: 1, addSheetStart: 1 };
function dropCache() { for (var k in CACHE) delete CACHE[k]; }
/* Three ways to reach the server:
   1. the hosted site (GitHub Pages): fetch() to the Apps Script /exec URL with the Google sign-in token
   2. inside Apps Script: google.script.run
   3. tests: window.MOCK_API */
var CFG = window.PRH_CONFIG || null;
var SLOW_CALLS = { addSheetStart: 1, addSheetTab: 1, addSheetConfirm: 1, addSheetFinish: 1, addDemoTeam: 1, removeDemoTeam: 1 };
function api(name, args, asMe) {
  if (S.actAs && !asMe) args = Object.assign({}, args || {}, { __as: S.actAs });
  args = args || {};
  var limit = (SLOW_CALLS[name] ? 330 : 60) * 1000;
  var call = new Promise(function (resolve, reject) {
    var onOk = function (r) {
      if (r && r.ok) { if (!READS[name]) dropCache(); resolve(r.data); return; }
      if (r && r.code === 'BAD_TOKEN') { signedOut(r.error); }
      reject(r || { error: 'No answer from the server.' });
    };
    var onBad = function (e) { reject({ error: String((e && e.message) || e || 'Could not reach the server.') }); };
    if (CFG && CFG.apiUrl) {
      // text/plain keeps this a "simple" request, which Apps Script accepts from another site
      fetch(CFG.apiUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: AUTH.token || '', name: name, args: args }), redirect: 'follow' })
        .then(function (res) { if (!res.ok) throw new Error('The server answered ' + res.status + '.'); return res.json(); })
        .then(onOk, function (e) { onBad(navigator.onLine === false ? new Error('You are offline. Check your connection.') : e); });
    } else if (window.google && google.script && google.script.run) {
      google.script.run.withSuccessHandler(onOk).withFailureHandler(onBad).api(name, args);
    } else if (window.MOCK_API) {
      window.MOCK_API(name, args).then(onOk, onBad);
    } else { onBad(new Error('Not connected to the server.')); }
  });
  // a call that never answers must not leave a button spinning forever
  var timer;
  var timeout = new Promise(function (_, reject) { timer = setTimeout(function () { reject({ error: 'The server took too long to answer. Please try again.', code: 'TIMEOUT' }); }, limit); });
  return Promise.race([call, timeout]).then(function (d) { clearTimeout(timer); return d; }, function (e) { clearTimeout(timer); throw e; });
}

/* call with a busy button, toast on failure. Returns the data or null. busyText says what is happening. */
function run(btn, name, args, okMsg, busyText) {
  if (btn && btn.dataset.busy) return Promise.resolve(null);       // a second tap while working does nothing
  var label = btn ? btn.innerHTML : '';
  if (btn) { btn.dataset.busy = '1'; btn.disabled = true; btn.innerHTML = spin(busyText || 'Working...'); }
  var done = function () { if (btn) { delete btn.dataset.busy; btn.disabled = false; btn.innerHTML = label; } };
  return api(name, args).then(function (d) { done(); if (okMsg) toast(okMsg); return d; },
    function (e) { done(); toast(e.error || 'Something went wrong.', true); return null; });
}

/* Patch the page instead of replacing it: keeps scroll position, focus, an open dropdown and a half-typed remark,
   and a tap that lands during a refresh still reaches its button. */
function patch(el, html) {
  var next = document.createElement(el.tagName);
  next.innerHTML = html;
  morphdom(el, next, {
    childrenOnly: true,
    onBeforeElUpdated: function (from, to) {
      if (from === document.activeElement && (from.tagName === 'INPUT' || from.tagName === 'TEXTAREA' || from.tagName === 'SELECT')) return false;
      if (from.dataset && from.dataset.busy) return false;                 // a button that is mid-request keeps its spinner
      if (from.dataset && from.dataset.dirty) return false;                // a form field the person has typed into
      if (from.isEqualNode(to)) return false;
      return true;
    }
  });
}
var _lastTop = '', _lastApp = '';
function render() {
  var app = $('app');
  if (!S.who) { app.innerHTML = AUTH.needed ? signInView() : skeleton(); _lastApp = ''; return; }
  var top = topHtml(), body = testBand() + currentView();
  if (top !== _lastTop) { patch($('top'), top); _lastTop = top; }
  document.body.classList.toggle('signed', !!(S.me && S.me.status === 'active'));
  if (body !== _lastApp) { patch(app, body); _lastApp = body; }
  var af = S.after; S.after = null; if (af) af();
}
function userIsTyping() {
  var a = document.activeElement;
  return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT') && !!$('app').contains(a);
}

/* polling: only the live screens, only when the tab is visible and nobody is typing */
function startPolling() {
  clearInterval(S.timer);
  var live = { dash: 'ah', over: 'ah', leads: 'volunteer', follow: 'volunteer', report: 'ah' }[S.tab];
  var secs = live && S.me ? S.who.poll[live] : 0;
  if (!secs) return;
  S.timer = setInterval(function () {
    if (document.hidden || userIsTyping() || $('layer').innerHTML) return;
    loadTab(true);
  }, Math.max(5, secs) * 1000);
}

/* switching tabs: show the kept copy right away (if any) and refresh it quietly */
function go(tab) {
  S.tab = tab;
  var hit = CACHE[cacheKey(tab)];
  if (hit) { S.view = hit; S.loading = false; render(); loadTab(true); startPolling(); }
  else { S.view = {}; loadTab(); }
}
/* coming back to the browser tab: refresh at once instead of waiting for the next poll */
document.addEventListener('visibilitychange', function () {
  if (!document.hidden && S.me && S.me.status === 'active' && S.view.loaded && !userIsTyping() && !$('layer').innerHTML) loadTab(true);
});

/* form fields (no data-act) remember that the person typed, so a refresh never wipes them */
document.addEventListener('input', function (e) { var t = e.target; if (t && t.dataset && !t.dataset.act && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) t.dataset.dirty = '1'; });
