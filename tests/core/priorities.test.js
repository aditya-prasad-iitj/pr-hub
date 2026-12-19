const test = require('node:test'), assert = require('node:assert');
const { loadCore } = require('../helpers/load');
const c = loadCore();
const J = (x) => JSON.parse(JSON.stringify(x));
const cols = [{ id: 'c1', name: 'SRM', unassigned: 50 }, { id: 'c2', name: 'VIT', unassigned: 0 }, { id: 'c3', name: 'BITS', unassigned: 9 }, { id: 'c4', name: 'Amity', unassigned: 4 }];
const ids = cols.map(x => x.id);

test('validation', () => {
  assert.equal(c.validatePriorities({ volunteerCalling: ['c1', 'c2', 'c3'], ahCalling: ['c3', 'c4'] }, ids).ok, true);
  assert.equal(c.validatePriorities({ volunteerCalling: [], ahCalling: ['c3', 'c4'] }, ids).ok, false);
  assert.equal(c.validatePriorities({ volunteerCalling: ['c1', 'c1'], ahCalling: ['c3', 'c4'] }, ids).ok, false);
  assert.equal(c.validatePriorities({ volunteerCalling: ['c1', 'c2', 'c3', 'c4'], ahCalling: ['c3', 'c4'] }, ids).ok, false);
  assert.equal(c.validatePriorities({ volunteerCalling: ['c1'], ahCalling: ['c3'] }, ids).ok, false);
  assert.equal(c.validatePriorities({ volunteerCalling: ['zzz'], ahCalling: ['c3', 'c4'] }, ids).ok, false);
  assert.equal(c.validatePriorities({ volunteerCalling: ['c1'], ahCalling: ['c1'] }, ['c1']).ok, true); // only one college exists
});
test('order and badges for the Assign drop down', () => {
  const o = c.orderColleges(cols, { volunteerCalling: ['c3', 'c1', 'c2'], ahCalling: ['c4', 'c3'] }, 'volunteer');
  assert.deepEqual(J(o.map(x => x.id + ':' + x.badge)), ['c3:1st', 'c1:2nd', 'c2:3rd', 'c4:']);
  assert.equal(o[2].noLeadsLeft, true);
  const a = c.orderColleges(cols, { volunteerCalling: ['c3'], ahCalling: ['c4', 'c3'] }, 'ah');
  assert.deepEqual(J(a.map(x => x.id)), ['c4', 'c3', 'c1', 'c2']);
  assert.equal(a[0].badge, 'AH option');
});
test('default college skips a priority college with no leads left', () => {
  assert.equal(c.defaultCollege(cols, { volunteerCalling: ['c2', 'c1'], ahCalling: ['c4', 'c3'] }, 'volunteer'), 'c1');
  assert.equal(c.defaultCollege(cols, { volunteerCalling: [], ahCalling: ['c4', 'c3'] }, 'ah'), 'c4');
});
test('banner text and off-list note', () => {
  const b = c.bannerText(cols, { volunteerCalling: ['c1', 'c3'], ahCalling: ['c4', 'c2'] });
  assert.equal(b.volunteer, '1st SRM, 2nd BITS'); assert.equal(b.ah, 'Amity or VIT');
  assert.equal(c.offList('c2', { volunteerCalling: ['c1'], ahCalling: ['c4'] }, 'volunteer'), true);
  assert.equal(c.offList('c1', { volunteerCalling: ['c1'], ahCalling: ['c4'] }, 'volunteer'), false);
  assert.equal(c.offList('c1', { volunteerCalling: [], ahCalling: [] }, 'volunteer'), false); // no lists set: no note
});
