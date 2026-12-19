/* Sign in with Google, for the hosted site. The ID token goes with every call and the server checks it.
   Tokens last about an hour; when one runs out the server says BAD_TOKEN and we ask for a new one. */
var AUTH = { token: '', exp: 0, email: '', needed: false, ready: false, msg: '' };

function jwtPayload(t) {
  try { var p = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(decodeURIComponent(escape(atob(p)))); } catch (e) { return {}; }
}
function setToken(t) {
  var p = jwtPayload(t);
  AUTH.token = t; AUTH.exp = (p.exp || 0) * 1000; AUTH.email = p.email || ''; AUTH.needed = false; AUTH.msg = '';
  try { sessionStorage.setItem('prh_tok', t); } catch (e) { /* private mode */ }
}
function tokenFresh() { return AUTH.token && AUTH.exp - Date.now() > 60 * 1000; }
function loadSavedToken() {
  try { var t = sessionStorage.getItem('prh_tok'); if (t) setToken(t); } catch (e) { /* storage blocked */ }
  if (!tokenFresh()) { AUTH.token = ''; }
}

function initGoogle(cb) {
  if (window.google && google.accounts && google.accounts.id) { setupGis(); cb(); return; }
  var s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
  s.onload = function () { setupGis(); cb(); };
  s.onerror = function () { AUTH.msg = 'Could not load Google sign-in. Check your connection and reload.'; cb(); };
  document.head.appendChild(s);
}
function setupGis() {
  if (AUTH.ready) return;
  google.accounts.id.initialize({
    client_id: CFG.clientId, callback: onCredential, auto_select: true, cancel_on_tap_outside: false,
    hd: CFG.domain || 'iitj.ac.in', ux_mode: 'popup', itp_support: true, use_fedcm_for_prompt: true
  });
  AUTH.ready = true;
}
function onCredential(resp) {
  var p = jwtPayload(resp.credential || '');
  var dom = (CFG.domain || 'iitj.ac.in');
  if (p.email && p.email.split('@')[1] !== dom) { AUTH.msg = 'That was ' + p.email + '. Choose your @' + dom + ' account.'; renderSignIn(); return; }
  setToken(resp.credential);
  closeModal();
  if (S.me) { toast('Signed in again.'); scheduleRefresh(); loadTab(true); } else { boot(); }
}

function signInView() {
  return '<div class="signin"><div class="card"><svg class="logo big" viewBox="0 0 64 64" aria-hidden="true">' + LOGO_INNER + '</svg>' +
    '<h1>PR Hub</h1><p class="muted">Sign in with your <b>@' + esc(CFG.domain || 'iitj.ac.in') + '</b> Google account. You can pick it even if several accounts are signed in.</p>' +
    '<div id="gbtn" class="gbtn"></div>' + (AUTH.msg ? '<p class="err" style="margin-top:14px">' + esc(AUTH.msg) + '</p>' : '') + '</div></div>';
}
function renderSignIn() {
  AUTH.needed = true;
  $('top').innerHTML = ''; _lastTop = '';
  document.body.classList.remove('signed');
  $('app').innerHTML = signInView(); _lastApp = '';
  if (AUTH.ready) google.accounts.id.renderButton($('gbtn'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', width: 280 });
}
/* the server refused the token (expired or wrong): ask again without losing the page */
function signedOut(why) {
  if (!CFG) return;
  AUTH.token = ''; try { sessionStorage.removeItem('prh_tok'); } catch (e) { /* ignore */ }
  if (!S.me) { AUTH.msg = why || ''; renderSignIn(); return; }
  if ($('layer').innerHTML) return;
  openModal('<h2>Sign in again</h2><p class="muted small">Your sign-in ran out. Sign in to carry on where you were.</p><div id="gbtn2" class="gbtn"></div>');
  if (AUTH.ready) google.accounts.id.renderButton($('gbtn2'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', width: 260 });
}
function signOut() {
  AUTH.token = ''; try { sessionStorage.removeItem('prh_tok'); sessionStorage.removeItem('prh_as'); } catch (e) { /* ignore */ }
  if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
  S.who = null; S.me = null; S.realMe = null; S.actAs = ''; S.tab = ''; S.view = {}; dropCache(); clearInterval(S.timer);
  AUTH.msg = ''; renderSignIn();
}
ACT.signOut = signOut;
