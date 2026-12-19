const test = require('node:test'), assert = require('node:assert');
const { loadCore } = require('../helpers/load');
const c = loadCore();
const J = (x) => JSON.parse(JSON.stringify(x));

test('IST day boundary', () => {
  assert.equal(c.istDay('2026-12-19T18:29:00Z'), '2026-12-19');
  assert.equal(c.istDay('2026-12-19T18:30:00Z'), '2026-12-20');
});
test('days, months, leap year', () => {
  assert.equal(c.monthDays('2027-02').length, 28);
  assert.equal(c.monthDays('2028-02').length, 29);
  assert.deepEqual(J(c.daysBetween('2026-12-30', '2027-01-02')), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.equal(c.isDay('2026-02-30'), false);
});
test('leave validation: title, dates, backfill, length', () => {
  const today = '2026-12-19';
  assert.equal(c.validateLeave({ title: 'Exams', start: '2026-12-20', end: '2026-12-22' }, today).ok, true);
  assert.equal(c.validateLeave({ title: '', start: '2026-12-20', end: '2026-12-22' }, today).ok, false);
  assert.equal(c.validateLeave({ title: 'x'.repeat(41), start: '2026-12-20', end: '2026-12-20' }, today).ok, false);
  assert.equal(c.validateLeave({ title: 'Exams', start: '2026-12-22', end: '2026-12-20' }, today).ok, false);
  assert.equal(c.validateLeave({ title: 'Exams', start: 'nope', end: '2026-12-20' }, today).ok, false);
  assert.equal(c.validateLeave({ title: 'Exams', start: '2026-12-12', end: '2026-12-12' }, today).ok, true);   // 7 days back
  assert.equal(c.validateLeave({ title: 'Exams', start: '2026-12-11', end: '2026-12-11' }, today).ok, false);  // 8 days back
  assert.equal(c.validateLeave({ title: 'Exams', start: '2026-12-01', end: '2026-12-01' }, today, { allowOlder: true }).ok, true);
  assert.equal(c.validateLeave({ title: 'Long', start: '2026-12-19', end: '2027-03-01' }, today).ok, false);
  assert.equal(c.validateLeave({ title: 'T', description: 'd'.repeat(501), start: '2026-12-19', end: '2026-12-19' }, today).ok, false);
});
test('overlapping or touching leave is merged', () => {
  const ex = [{ leave_id: 'A', roll: 'v1', start_date: '2026-12-20', end_date: '2026-12-22' }, { leave_id: 'B', roll: 'v1', start_date: '2026-12-25', end_date: '2026-12-26' },
    { leave_id: 'C', roll: 'v2', start_date: '2026-12-20', end_date: '2026-12-22' }, { leave_id: 'D', roll: 'v1', start_date: '2026-12-01', end_date: '2026-12-02', cancelled_at: 'x' }];
  assert.equal(c.planLeave(ex, 'v1', '2026-12-28', '2026-12-29').action, 'create');
  const m = c.planLeave(ex, 'v1', '2026-12-23', '2026-12-24'); // touches A and B -> merge both
  assert.equal(m.action, 'merge'); assert.equal(m.keep, 'A'); assert.deepEqual(J(m.cancel), ['B']); assert.equal(m.start, '2026-12-20'); assert.equal(m.end, '2026-12-26');
  assert.equal(c.planLeave(ex, 'v1', '2026-12-01', '2026-12-02').action, 'create'); // cancelled one is ignored
});
test('leave crossing a month boundary shows in both months', () => {
  const lv = [{ leave_id: 'A', roll: 'v1', title: 'Home', start_date: '2026-12-30', end_date: '2027-01-02' }];
  const dec = c.dayStates('v1', c.monthDays('2026-12'), {}, lv, '2026-12-01', '2026-12-31');
  const jan = c.dayStates('v1', c.monthDays('2027-01'), {}, lv, '2026-12-01', '2027-01-15');
  assert.equal(dec[29].state, 'leave'); assert.equal(dec[28].state, 'nocalls');
  assert.equal(jan[0].state, 'leave'); assert.equal(jan[1].state, 'leave'); assert.equal(jan[2].state, 'nocalls');
});
test('day states: called, nocalls, noblock, future, leave', () => {
  const days = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14'];
  const lv = [{ leave_id: 'A', roll: 'v1', title: 'Exams', start_date: '2026-12-13', end_date: '2026-12-13' }];
  const s = c.dayStates('v1', days, { '2026-12-11': 12, '2026-12-12': 0 }, lv, '2026-12-11', '2026-12-12');
  assert.deepEqual(J(s.map(x => x.state)), ['noblock', 'called', 'nocalls', 'leave', 'future']);
  const s2 = c.dayStates('v1', ['2026-12-20'], {}, [], '2026-12-11', '2026-12-12');
  assert.equal(s2[0].state, 'future');
  assert.equal(c.dayStates('v1', ['2026-12-20'], {}, [], '', '2026-12-12')[0].state, 'noblock');
});
test('summary row for heads', () => {
  const days = ['2026-12-11', '2026-12-12'];
  const rows = [{ days: [{ state: 'called' }, { state: 'leave' }] }, { days: [{ state: 'nocalls' }, { state: 'leave' }] }];
  assert.deepEqual(J(c.summaryByDay(rows, days)), [{ day: '2026-12-11', onLeave: 0, called: 1, members: 2 }, { day: '2026-12-12', onLeave: 2, called: 0, members: 2 }]);
});
