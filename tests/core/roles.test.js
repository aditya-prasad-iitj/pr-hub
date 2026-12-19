const test = require('node:test'), assert = require('node:assert');
const { loadCore } = require('../helpers/load');
const c = loadCore();
const d = (s) => new Date(s);

test('roles from roll, Dec 2026 (academic year started July 2026)', () => {
  const now = d('2026-12-19T06:00:00Z');
  assert.equal(c.roleFromRoll('b26ee1023', now).role, 'volunteer');
  assert.equal(c.roleFromRoll('b25cs1001', now).role, 'ah');
  assert.equal(c.roleFromRoll('b24me1002', now).role, 'head');
  assert.equal(c.roleFromRoll('b23ee1003', now).role, 'mentor');
});
test('cutover is 1 July, not 1 January', () => {
  // 1 Jan 2027 must NOT promote anyone
  assert.equal(c.roleFromRoll('b26ee1023', d('2027-01-02T00:00:00Z')).role, 'volunteer');
  // 30 June 2027 still the old year; 1 July 2027 (IST) promotes
  assert.equal(c.roleFromRoll('b26ee1023', d('2027-06-30T10:00:00Z')).role, 'volunteer');
  assert.equal(c.roleFromRoll('b26ee1023', d('2027-07-01T10:00:00Z')).role, 'ah');
});
test('cutover uses IST, not UTC', () => {
  // 30 Jun 2027 20:00 UTC is 1 Jul 01:30 IST
  assert.equal(c.roleFromRoll('b26ee1023', d('2027-06-30T20:00:00Z')).role, 'ah');
});
test('graduated, not yet admitted, non-btech, garbage', () => {
  const now = d('2026-12-19T06:00:00Z');
  assert.equal(c.roleFromRoll('b22ee1023', now).reason, 'graduated');
  assert.equal(c.roleFromRoll('b27ee1023', now).reason, 'not_yet_admitted');
  assert.equal(c.roleFromRoll('m25ee1023', now).reason, 'not_btech');
  assert.equal(c.roleFromRoll('p24ee1023', now).eligible, false);
  assert.equal(c.roleFromRoll('hello', now).reason, 'unrecognised_roll');
  assert.equal(c.roleFromRoll('', now).eligible, false);
});
test('batch table', () => {
  const t = c.batchTable(d('2026-12-19T06:00:00Z'));
  assert.deepEqual(JSON.parse(JSON.stringify(t)), { volunteer: 'B26', ah: 'B25', head: 'B24', mentor: 'B23' });
});
test('permissions', () => {
  assert.equal(c.can('head', false, 'assignToAH'), true);
  assert.equal(c.can('ah', false, 'assignToAH'), false);
  assert.equal(c.can('mentor', false, 'setPriorities'), false);
  assert.equal(c.can('head', false, 'setPriorities'), true);
  assert.equal(c.can('ah', false, 'setPriorities'), false);
  assert.equal(c.can('ah', false, 'viewPriorities'), true);
  assert.equal(c.can('volunteer', false, 'viewPriorities'), false);
  assert.equal(c.can('mentor', false, 'assignToVolunteer'), false);
  assert.equal(c.can('volunteer', true, 'grantException'), true);
  assert.equal(c.can('head', false, 'grantException'), false);
  assert.equal(c.can('ah', false, 'addVolunteer'), true);
  assert.equal(c.can('head', false, 'addVolunteer'), false);
});
