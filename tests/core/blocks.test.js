const test = require('node:test'), assert = require('node:assert');
const { loadCore } = require('../helpers/load');
const c = loadCore();
const J = (x) => JSON.parse(JSON.stringify(x));
function mk(n, f) { return Array.from({ length: n }, (_, i) => Object.assign({ seq: i + 1, leadId: 'L' + (i + 1), status: '', ahRoll: '', volRoll: '' }, f ? f(i + 1) : {})); }

test('head to AH: takes the first contiguous run long enough', () => {
  const leads = mk(100, s => (s >= 1 && s <= 10) ? { ahRoll: 'a1' } : {});
  const p = c.previewBlock(leads, 'head_to_ah', 'h1', 30);
  assert.deepEqual(J(p), { ok: true, from: 11, to: 40, count: 30, requested: 30, short: false, remaining: 90 });
});
test('skips a run that is too short and uses the next one', () => {
  const leads = mk(100, s => (s === 6 || (s >= 20 && s <= 22)) ? { ahRoll: 'a1' } : {});
  // free runs: 1-5 (5), 7-19 (13), 23-100 (78)
  const p = c.previewBlock(leads, 'head_to_ah', 'h1', 20);
  assert.equal(p.from, 23); assert.equal(p.to, 42);
});
test('not enough in any run: refuse, or take the longest run when partial is allowed', () => {
  const leads = mk(10, s => s === 5 ? { ahRoll: 'a1' } : {});
  const p = c.previewBlock(leads, 'head_to_ah', 'h1', 8);
  assert.equal(p.ok, false); assert.equal(p.reason, 'no_run_long_enough'); assert.equal(p.longestRun, 5); assert.equal(p.remaining, 9);
  const q = c.previewBlock(leads, 'head_to_ah', 'h1', 8, true);
  assert.equal(q.ok, true); assert.equal(q.short, true); assert.equal(q.count, 5); assert.equal(q.from, 6);
});
test('nothing left, bad counts', () => {
  const leads = mk(5, () => ({ ahRoll: 'a1' }));
  assert.equal(c.previewBlock(leads, 'head_to_ah', 'h1', 1).reason, 'none_left');
  assert.equal(c.previewBlock(mk(5), 'head_to_ah', 'h1', 0).reason, 'bad_count');
  assert.equal(c.previewBlock(mk(5), 'head_to_ah', 'h1', -3).reason, 'bad_count');
  assert.equal(c.previewBlock(mk(5), 'head_to_ah', 'h1', 'abc').reason, 'bad_count');
});
test('AH to volunteer only draws from the AH own block', () => {
  const leads = mk(50, s => s <= 20 ? { ahRoll: 'a1' } : s <= 30 ? { ahRoll: 'a2' } : {});
  const p = c.previewBlock(leads, 'ah_to_volunteer', 'a1', 15);
  assert.equal(p.from, 1); assert.equal(p.to, 15);
  assert.equal(c.previewBlock(leads, 'ah_to_volunteer', 'a1', 25).ok, false);
  assert.equal(c.previewBlock(leads, 'ah_to_volunteer', 'a3', 1).reason, 'none_left');
});
test('apply, still-valid check, undo keeps called leads', () => {
  let leads = mk(20);
  leads = c.applyBlock(leads, 'head_to_ah', 'h1', 'a1', 1, 10, 'T1');
  assert.equal(leads.filter(l => l.ahRoll === 'a1').length, 10);
  assert.equal(c.blockStillValid(leads, 'head_to_ah', 'h1', 1, 10), false);
  assert.equal(c.blockStillValid(leads, 'head_to_ah', 'h1', 11, 20), true);
  assert.equal(c.blockStillValid(leads, 'head_to_ah', 'h1', 18, 25), false); // 21-25 do not exist
  leads[2].status = 'interested';
  const u = c.undoBlock(leads, 'head_to_ah', 'a1', 1, 10, 'T2');
  assert.equal(u.cleared, 9); assert.equal(u.kept, 1);
  assert.equal(u.leads[2].ahRoll, 'a1');
  assert.equal(u.leads[0].ahRoll, '');
});
test('undo does not touch leads now held by someone else', () => {
  let leads = mk(5, () => ({ ahRoll: 'a2' }));
  const u = c.undoBlock(leads, 'head_to_ah', 'a1', 1, 5, 'T');
  assert.equal(u.cleared, 0);
});
test('removing a volunteer returns uncalled leads to the college pool', () => {
  let leads = mk(10, () => ({ ahRoll: 'a1', volRoll: 'v1' }));
  leads[0].status = 'busy'; leads[1].status = 'interested';
  const r = c.releaseVolunteer(leads, 'v1', 'T');
  assert.equal(r.released, 8); assert.equal(r.kept, 2);
  assert.equal(r.leads[0].volRoll, 'v1');
  assert.equal(r.leads[5].volRoll, ''); assert.equal(r.leads[5].ahRoll, '');
  // the pool is available again to heads
  assert.equal(c.previewBlock(r.leads, 'head_to_ah', 'h1', 8).ok, true);
});
test('reassign moves only uncalled leads, optionally a limit', () => {
  let leads = mk(10, () => ({ ahRoll: 'a1', volRoll: 'v1' }));
  leads[0].status = 'busy';
  const r = c.reassignUncalled(leads, 'a1', 'v1', 'v2', 'T');
  assert.equal(r.moved, 9); assert.equal(r.leads[0].volRoll, 'v1');
  const r2 = c.reassignUncalled(leads, 'a1', 'v1', 'v2', 'T', 4);
  assert.equal(r2.moved, 4);
  assert.equal(c.reassignUncalled(leads, 'a9', 'v1', 'v2', 'T').moved, 0);
});
test('inputs are never mutated', () => {
  const leads = mk(5); const snap = JSON.stringify(leads);
  c.applyBlock(leads, 'head_to_ah', 'h', 'a', 1, 5, 'T'); c.releaseVolunteer(leads, 'v', 'T');
  assert.equal(JSON.stringify(leads), snap);
});
