/**
 * main.gs — the web app entry point. Every call from the page goes through api(name, args).
 */

function doGet(e) {
  var page = e && e.parameter && e.parameter.page;
  if (page === 'domaintest') {
    // Used once to check that the deployment can see who is signed in (see README, domain test).
    var email = '';
    try { email = Session.getActiveUser().getEmail(); } catch (err) { email = ''; }
    return ContentService.createTextOutput(email ? 'Signed in as: ' + email : 'NO EMAIL VISIBLE. The deployment settings or the account domain do not allow reading who is signed in.');
  }
  // once the hosted site is live, the old script.google.com link points people there
  var site = '';
  try { site = String(settings_().site_url || ''); } catch (err) { site = ''; }
  if (site && page !== 'app' && /^https:\/\//.test(site)) {
    var safe = site.replace(/[^A-Za-z0-9:/._~?#&=%-]/g, '');
    return HtmlService.createHtmlOutput('<meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#0d1015;color:#ecf0f4;font:16px system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;text-align:center"><div><h1 style="font-size:26px;margin:0 0 10px">PR Hub has moved</h1><p style="color:#8b95a3;margin:0 0 22px">Open it at its new address and sign in with Google.</p><a href="' + safe + '" target="_top" style="display:inline-block;background:#ecf0f4;color:#0d1015;padding:12px 20px;border-radius:9px;text-decoration:none;font-weight:600">Open PR Hub</a></div></body>')
      .setTitle('PR Hub').addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  var t = HtmlService.createTemplateFromFile('index');
  t.boot = bootJson_();
  var out = t.evaluate()
    .setTitle('PR Hub')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  // the browser tab icon must be a public image URL (Settings tab, favicon_url)
  try { var fav = settings_().favicon_url; if (fav) out.setFaviconUrl(fav); } catch (e) { /* hub not set up yet */ }
  return out;
}

/** Used by index.html: <?!= include('styles') ?> */
/** whoAmI computed while the page is served, so the browser needs one round trip fewer to start. */
function bootJson_() {
  var r;
  try { r = api('whoAmI', {}); } catch (e) { r = null; }
  return JSON.stringify(r).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/** Built on demand so file load order never matters. */
function apiTable_() {
  return {
  whoAmI: api_whoAmI, register: api_register, listPending: api_listPending, approveUser: api_approveUser,
  searchPeople: api_searchPeople, addVolunteer: api_addVolunteer, removeVolunteer: api_removeVolunteer, myTeam: api_myTeam,
  grantException: api_grantException,
  batch: api_batch, addSheetTab: api_addSheetTab, addSheetFinish: api_addSheetFinish,
  testStatus: api_testStatus, setTestMode: api_setTestMode, addDemoTeam: api_addDemoTeam, removeDemoTeam: api_removeDemoTeam,
  addSheetStart: api_addSheetStart, addSheetConfirm: api_addSheetConfirm, relinkNames: api_relinkNames,
  listColleges: api_listColleges, sheetLink: api_sheetLink,
  previewAssignment: api_previewAssignment, confirmAssignment: api_confirmAssignment, undoAssignment: api_undoAssignment,
  myAssignments: api_myAssignments, reassign: api_reassign,
  myLeads: api_myLeads, updateLead: api_updateLead, dashboardData: api_dashboardData,
  addLeave: api_addLeave, cancelLeave: api_cancelLeave, myLeave: api_myLeave, calendarData: api_calendarData,
  getPriorities: api_getPriorities, setPriorities: api_setPriorities,
  reportData: api_reportData, finalizeReport: api_finalizeReport
  };
}

/** Single entry point. Always returns { ok, data } or { ok:false, code, error } so the page never sees a raw exception. */
function api(name, args) {
  resetRuntime_();
  _ssCache = {};
  try {
    var fn = apiTable_()[name];
    if (!fn) fail_('NO_SUCH_CALL', 'Unknown call.');
    var ctx = { caller: getCaller_() };
    _actingAdmin = '';
    if (args && args.__as) { ctx = actAs_(ctx, String(args.__as)); args = Object.assign({}, args); delete args.__as; }
    // whoAmI and register work before the person is registered; everything else checks inside.
    return { ok: true, data: fn(ctx, args || {}) };
  } catch (e) {
    if (e && e.appError) return { ok: false, code: e.code, error: e.message };
    if (/data validation|protected/i.test(String(e && e.message))) return { ok: false, code: 'SHEET_RULE', error: 'The Google Sheet refused this change: ' + sheetErrorText_(e) };
    console.error('api ' + name + ' failed: ' + ((e && e.stack) || e));
    return { ok: false, code: 'SERVER', error: 'Something went wrong on our side. It has been logged. Please try again.' };
  }
}
