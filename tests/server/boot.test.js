const test = require('node:test'), assert = require('node:assert');
const { makeWorld, PEOPLE: P } = require('../helpers/world');

test('an AH who registered before being made admin becomes active and admin on the next visit', () => {
  const w = makeWorld(); w.setup();
  w.as(P.ah1).ok('register', { name: P.ah1.name, phone: P.ah1.phone, expected_volunteers: 2 });
  assert.equal(w.ok('whoAmI').user.status, 'pending');
  w.ctx.setSetting_('admin_rolls', 'B25EE1003'); w.ctx.resetRuntime_();
  const me = w.ok('whoAmI');
  assert.equal(me.user.status, 'active'); assert.equal(me.user.isAdmin, true);
  assert.ok(me.permissions.includes('grantException'));
});

test('phone numbers keep their + and the Users cache drops stale rows after a write', () => {
  const w = makeWorld(); w.setup();
  w.as(P.head1).ok('register', { name: P.head1.name, phone: P.head1.phone });
  const u = w.hubRows('Users')[0];
  assert.ok(String(u.phone).startsWith('+91'), u.phone);
  w.as(P.ah1).ok('register', { name: P.ah1.name, phone: P.ah1.phone, expected_volunteers: 1 });
  w.as(P.head1); assert.equal(w.ok('listPending').pending.length, 1);
  w.ok('approveUser', { roll: P.ah1.roll });
  assert.equal(w.ok('listPending').pending.length, 0);
});

test('batch runs several reads in one trip, resolves view-as once, and refuses writes', () => {
  const w = makeWorld(); w.setup(); w.registerAll();
  w.as(P.ah1);
  const r = w.ok('batch', { calls: [['myTeam', {}], ['myLeads', {}], ['updateLead', {}], ['dashboardData', {}]] });
  assert.equal(r.length, 4);
  assert.equal(r[0].ok, true); assert.equal(r[0].data.team.length, 2);
  assert.equal(r[1].ok, true);
  assert.equal(r[2].ok, false); assert.equal(r[2].code, 'NOT_BATCHABLE');
  assert.equal(r[3].data.mode, 'ah');
  w.as(P.head1); w.ok('setTestMode', { on: true });
  const r2 = w.ok('batch', { __as: P.v1.roll, calls: [['whoAmI', {}]] });
  assert.equal(r2[0].data.user.roll, P.v1.roll);
});
