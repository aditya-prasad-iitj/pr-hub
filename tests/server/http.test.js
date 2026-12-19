const test = require('node:test'), assert = require('node:assert');
const { makeWorld, PEOPLE: P, messyTab } = require('../helpers/world');

const CLIENT = '123-abc.apps.googleusercontent.com';
function post(w, body) { return JSON.parse(w.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text); }
function tok(w, email, extra) {
  const t = 'tok-' + Math.random().toString(36).slice(2);
  w.gas.state.tokens[t] = Object.assign({ aud: CLIENT, iss: 'https://accounts.google.com', exp: String(Math.floor(Date.now() / 1000) + 3600), email, email_verified: 'true' }, extra || {});
  return t;
}
function boot() {
  const w = makeWorld(); w.setup(); w.registerAll();
  w.ctx.setSetting_('oauth_client_id', CLIENT); w.ctx.resetRuntime_();
  w.gas.state.email = '';   // the hosted site has no Apps Script session
  return w;
}

test('a valid Google sign-in token identifies the caller; the session email is ignored', () => {
  const w = boot();
  const r = post(w, { token: tok(w, P.ah1.roll + '@iitj.ac.in'), name: 'whoAmI', args: {} });
  assert.equal(r.ok, true); assert.equal(r.data.user.roll, P.ah1.roll);
  const team = post(w, { token: tok(w, P.ah1.roll + '@iitj.ac.in'), name: 'myTeam', args: {} });
  assert.equal(team.data.team.length, 2);
});

test('no token means not signed in; bad, expired, foreign or wrong-audience tokens are refused', () => {
  const w = boot();
  assert.equal(post(w, { name: 'whoAmI', args: {} }).data.signedIn, false);
  assert.equal(post(w, { name: 'myLeads', args: {} }).code, 'NOT_SIGNED_IN');
  assert.equal(post(w, { token: 'nonsense', name: 'whoAmI' }).code, 'BAD_TOKEN');
  assert.equal(post(w, { token: tok(w, P.v1.roll + '@iitj.ac.in', { aud: 'someone-else' }), name: 'whoAmI' }).code, 'BAD_TOKEN');
  assert.equal(post(w, { token: tok(w, P.v1.roll + '@iitj.ac.in', { exp: '100' }), name: 'whoAmI' }).code, 'BAD_TOKEN');
  assert.equal(post(w, { token: tok(w, 'someone@gmail.com'), name: 'whoAmI' }).code, 'BAD_TOKEN');
  assert.equal(post(w, { token: tok(w, P.v1.roll + '@iitj.ac.in', { email_verified: 'false' }), name: 'whoAmI' }).code, 'BAD_TOKEN');
});

test('a checked token is cached, so Google is asked once per token', () => {
  const w = boot(); const t = tok(w, P.v1.roll + '@iitj.ac.in');
  const before = w.gas.state.calls.fetch || 0;
  for (let i = 0; i < 5; i++) assert.equal(post(w, { token: t, name: 'whoAmI' }).ok, true);
  assert.equal((w.gas.state.calls.fetch || 0) - before, 1);
});

test('sign-in is refused clearly when the OAuth client is not configured', () => {
  const w = boot(); w.ctx.setSetting_('oauth_client_id', ''); w.ctx.resetRuntime_();
  const r = post(w, { token: tok(w, P.v1.roll + '@iitj.ac.in'), name: 'whoAmI' });
  assert.equal(r.code, 'BAD_TOKEN'); assert.match(r.error, /oauth_client_id/);
});

test('adding sheets: duplicates are blocked, an unfinished attempt resumes, tabs go one per call, finish activates', () => {
  const w = makeWorld(); w.setup(); w.registerAll();
  const src = w.makeSource([{ name: 'A', rows: messyTab('A', 30, 3) }, { name: 'B', rows: messyTab('B', 20, 5) }]);
  const url = 'https://docs.google.com/spreadsheets/d/' + src.getId() + '/edit';
  w.as(P.ah1); assert.equal(w.fail('addSheetStart', { url }).code, 'FORBIDDEN');
  w.as(P.head1);
  const s1 = w.ok('addSheetStart', { url, name: 'Round 2' });
  const s2 = w.ok('addSheetStart', { url, name: 'Round 2' });
  assert.equal(s2.copy_id, s1.copy_id); assert.equal(s2.resumed, true);                 // no second copy
  const tabs = s1.tabs.map(t => ({ gid: t.gid, include: true, collegeName: t.title, headerRow: t.headerRow, map: t.map }));
  const r1 = w.ok('addSheetTab', { copy_id: s1.copy_id, tab: tabs[0] });
  const again = w.ok('addSheetTab', { copy_id: s1.copy_id, tab: tabs[0] });              // a double click
  assert.equal(again.already, true); assert.equal(again.collegeId, r1.collegeId);
  w.ok('addSheetTab', { copy_id: s1.copy_id, tab: tabs[1] });
  const fin = w.ok('addSheetFinish', { copy_id: s1.copy_id });
  assert.equal(fin.colleges, 2);
  assert.equal(w.hubRows('Sheets')[0].status, 'active');
  assert.equal(w.fail('addSheetStart', { url }).code, 'DUPLICATE');
  // colleges carry the sheet's name and a link to the tab
  const list = w.ok('listColleges', { mode: 'volunteer' });
  assert.equal(list.colleges[0].source, 'Round 2');
  assert.match(list.colleges[0].sheetUrl, /^https:\/\/docs\.google\.com\/spreadsheets\/d\/.+#gid=\d+$/);
  // admins who are AHs can add sheets too
  w.ctx.setSetting_('admin_rolls', P.head1.roll + ',' + P.ah2.roll); w.ctx.resetRuntime_();
  const src2 = w.makeSource([{ name: 'C', rows: messyTab('C', 10, 2) }]);
  w.as(P.ah2); assert.equal(w.ok('addSheetStart', { url: 'https://docs.google.com/spreadsheets/d/' + src2.getId() + '/edit' }).tabs.length, 1);
});
