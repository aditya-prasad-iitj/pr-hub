const test = require('node:test'), assert = require('node:assert');
const { makeWorld, PEOPLE: P, messyTab } = require('../helpers/world');

function boot() {
  const w = makeWorld(); w.setup(); w.registerAll();
  const src = w.makeSource([{ name: 'SRM', rows: messyTab('SRM', 150, 7, { noStatus: true }) }, { name: 'VIT', rows: messyTab('VIT', 60, 9, { noStatus: true }) }]);
  const { report } = w.addSheet(src);
  const id = (n) => report.colleges.find(c => c.college === n).collegeId;
  return { w, src, SRM: id('SRM'), VIT: id('VIT'), report };
}
const give = (w, level, collegeId, assigneeRoll, count, extra = {}) => {
  const pv = w.ok('previewAssignment', Object.assign({ level, collegeId, assigneeRoll, count }, extra));
  assert.equal(pv.preview.ok, true, JSON.stringify(pv.preview));
  return w.ok('confirmAssignment', Object.assign({ level, collegeId, assigneeRoll, count: pv.preview.count, from: pv.preview.from, to: pv.preview.to }, extra));
};

test('head gives a contiguous block to an AH; AH gives parts to volunteers; counts add up', () => {
  const { w, SRM } = boot();
  w.as(P.head1);
  const pv = w.ok('previewAssignment', { level: 'head_to_ah', collegeId: SRM, assigneeRoll: P.ah1.roll, count: 50 });
  assert.equal(pv.preview.from, 1); assert.equal(pv.preview.to, 50); assert.equal(pv.assignee.name, 'Aditya Prasad');
  const done = give(w, 'head_to_ah', SRM, P.ah1.roll, 50);
  assert.equal(done.count, 50);
  // the next block starts right after, and another head can give to another AH
  w.as(P.head2);
  const pv2 = w.ok('previewAssignment', { level: 'head_to_ah', collegeId: SRM, assigneeRoll: P.ah2.roll, count: 30 });
  assert.equal(pv2.preview.from, 51);
  give(w, 'head_to_ah', SRM, P.ah2.roll, 30);
  // AH gives 20 to v1 and 20 to v2 from their own block
  w.as(P.ah1);
  give(w, 'ah_to_volunteer', SRM, P.v1.roll, 20);
  give(w, 'ah_to_volunteer', SRM, P.v2.roll, 20);
  const rest = w.ok('previewAssignment', { level: 'ah_to_volunteer', collegeId: SRM, assigneeRoll: P.v1.roll, count: 10 });
  assert.equal(rest.preview.from, 41);                                                    // 41-50 are still in the AH's pool
  assert.equal(w.ok('myLeads').summary.assigned, 0);                                      // nothing is the AH's own call until they take it
  give(w, 'ah_to_volunteer', SRM, P.ah1.roll, 10);                                        // the AH assigns 41-50 to themself
  assert.equal(w.ok('myLeads').summary.assigned, 10);
  assert.equal(w.as(P.ah2).fail('previewAssignment', { level: 'ah_to_volunteer', collegeId: SRM, assigneeRoll: P.ah1.roll, count: 1 }).code, 'BAD_ASSIGNEE');
  w.as(P.ah1);
  assert.equal(w.as(P.v1).ok('myLeads').summary.assigned, 20);
  assert.equal(w.as(P.v2).ok('myLeads').summary.assigned, 20);
});

test('names land in the sheet for both AH and volunteer, and Assignments is recorded', () => {
  const { w, SRM, report } = boot();
  w.as(P.head1); give(w, 'head_to_ah', SRM, P.ah1.roll, 10);
  w.as(P.ah1); give(w, 'ah_to_volunteer', SRM, P.v1.roll, 5);
  const col = w.hubRows('Colleges').find(c => c.college_id === SRM), map = JSON.parse(col.column_map);
  const sh = w.copyOf(col.copy_id).getSheets().find(s => String(s.gid) === col.tab_gid);
  const hr = +col.header_row;
  const row = (n) => sh.getRange(hr + n, 1, 1, sh.getLastColumn()).getValues()[0];
  assert.equal(row(1)[map.ah], 'Aditya Prasad'); assert.equal(row(1)[map.volunteer], 'Manish Kumar');
  assert.equal(row(7)[map.ah], 'Aditya Prasad'); assert.equal(row(7)[map.volunteer], '');
  assert.equal(row(11)[map.ah], '');
  assert.equal(row(1)[map._ah], P.ah1.roll); assert.equal(row(1)[map._vol], P.v1.roll);
  const a = w.hubRows('Assignments'); assert.equal(a.length, 2); assert.equal(a[0].level, 'head_to_ah');
});

test('permissions: AH cannot assign to AH; head cannot assign to volunteer; mentor and volunteer cannot assign', () => {
  const { w, SRM } = boot();
  const a = { collegeId: SRM, count: 5 };
  assert.equal(w.as(P.ah1).fail('previewAssignment', Object.assign({ level: 'head_to_ah', assigneeRoll: P.ah2.roll }, a)).code, 'FORBIDDEN');
  assert.equal(w.as(P.head1).fail('previewAssignment', Object.assign({ level: 'ah_to_volunteer', assigneeRoll: P.v1.roll }, a)).code, 'FORBIDDEN');
  assert.equal(w.as(P.mentor).fail('previewAssignment', Object.assign({ level: 'head_to_ah', assigneeRoll: P.ah1.roll }, a)).code, 'FORBIDDEN');
  assert.equal(w.as(P.v1).fail('previewAssignment', Object.assign({ level: 'head_to_ah', assigneeRoll: P.ah1.roll }, a)).code, 'FORBIDDEN');
  w.as(P.head1);
  assert.equal(w.fail('previewAssignment', { level: 'head_to_ah', collegeId: SRM, assigneeRoll: P.v1.roll, count: 5 }).code, 'BAD_ASSIGNEE');
  w.as(P.ah1);
  assert.equal(w.fail('previewAssignment', { level: 'ah_to_volunteer', collegeId: SRM, assigneeRoll: P.v3.roll, count: 5 }).code, 'BAD_ASSIGNEE'); // v3 belongs to ah2
});

test('bad counts, unknown college, not enough contacts left', () => {
  const { w, SRM, VIT } = boot();
  w.as(P.head1);
  for (const c of [0, -1, 'abc', 5001]) assert.equal(w.fail('previewAssignment', { level: 'head_to_ah', collegeId: SRM, assigneeRoll: P.ah1.roll, count: c }).code, 'BAD_COUNT');
  assert.equal(w.fail('previewAssignment', { level: 'head_to_ah', collegeId: 'nope', assigneeRoll: P.ah1.roll, count: 5 }).code, 'NO_COLLEGE');
  const pv = w.ok('previewAssignment', { level: 'head_to_ah', collegeId: VIT, assigneeRoll: P.ah1.roll, count: 500 });
  assert.equal(pv.preview.ok, false); assert.equal(pv.preview.reason, 'no_run_long_enough'); assert.ok(pv.preview.remaining > 40);
  const partial = w.ok('previewAssignment', { level: 'head_to_ah', collegeId: VIT, assigneeRoll: P.ah1.roll, count: 500, allowPartial: true });
  assert.equal(partial.preview.ok, true); assert.equal(partial.preview.short, true);
});

test('two heads racing for the same block: the second is told to preview again, nothing is double assigned', () => {
  const { w, SRM } = boot();
  w.as(P.head1);
  const p1 = w.ok('previewAssignment', { level: 'head_to_ah', collegeId: SRM, assigneeRoll: P.ah1.roll, count: 30 });
  w.as(P.head2);
  const p2 = w.ok('previewAssignment', { level: 'head_to_ah', collegeId: SRM, assigneeRoll: P.ah2.roll, count: 30 });
  assert.equal(p1.preview.from, p2.preview.from);
  w.as(P.head1); w.ok('confirmAssignment', { level: 'head_to_ah', collegeId: SRM, assigneeRoll: P.ah1.roll, count: 30, from: p1.preview.from, to: p1.preview.to });
  w.as(P.head2);
  assert.equal(w.fail('confirmAssignment', { level: 'head_to_ah', collegeId: SRM, assigneeRoll: P.ah2.roll, count: 30, from: p2.preview.from, to: p2.preview.to }).code, 'CHANGED');
  assert.equal(w.as(P.ah2).ok('dashboardData').pool.length, 0);
  assert.equal(w.hubRows('Assignments').length, 1);
});

test('undo returns the block to the pool but keeps called leads; only assigner or a head may undo', () => {
  const { w, SRM } = boot();
  w.as(P.head1); const d = give(w, 'head_to_ah', SRM, P.ah1.roll, 20);
  w.as(P.ah1); give(w, 'ah_to_volunteer', SRM, P.v1.roll, 10);
  w.as(P.v1);
  const first = w.ok('myLeads').blocks[0].leads[0];
  w.ok('updateLead', { collegeId: SRM, leadId: first.leadId, status: 'interested' });
  assert.equal(w.as(P.head2).ok('undoAssignment', { assignmentId: d.assignmentId }).kept, 1);
  assert.equal(w.fail('undoAssignment', { assignmentId: d.assignmentId }).code, 'ALREADY');
  assert.equal(w.as(P.ah2).fail('undoAssignment', { assignmentId: w.hubRows('Assignments')[1].assignment_id }).code, 'FORBIDDEN');
  // 19 returned to the pool, the called lead stays with its volunteer
  const pv = w.as(P.head1).ok('previewAssignment', { level: 'head_to_ah', collegeId: SRM, assigneeRoll: P.ah2.roll, count: 5 });
  assert.equal(pv.preview.from, 1 + 1);   // seq 1 is kept; the free run starts at 2
  assert.equal(w.as(P.v1).ok('myLeads').summary.assigned, 1);
});

test('removing a volunteer returns uncalled leads to the college pool; called ones keep their record', () => {
  const { w, SRM } = boot();
  w.as(P.head1); give(w, 'head_to_ah', SRM, P.ah1.roll, 20);
  w.as(P.ah1); give(w, 'ah_to_volunteer', SRM, P.v1.roll, 10);
  w.as(P.v1);
  const leads = w.ok('myLeads').blocks[0].leads;
  w.ok('updateLead', { collegeId: SRM, leadId: leads[0].leadId, status: 'busy' });
  w.ok('updateLead', { collegeId: SRM, leadId: leads[1].leadId, status: 'followup', followUp: '2026-12-21' });
  w.as(P.ah1);
  assert.equal(w.fail('removeVolunteer', { roll: P.v3.roll }).code, 'NOT_FOUND');
  const r = w.ok('removeVolunteer', { roll: P.v1.roll });
  assert.equal(r.released, 8); assert.equal(r.kept, 2);
  assert.equal(w.as(P.v1).ok('whoAmI').user.ah_roll, '');
  const pool = w.as(P.head1).ok('listColleges').colleges.find(c => c.id === SRM);
  assert.equal(pool.unassigned > 100, true);
  const pv = w.ok('previewAssignment', { level: 'head_to_ah', collegeId: SRM, assigneeRoll: P.ah2.roll, count: 8 });
  assert.equal(pv.preview.ok, true);
});

test('reassign: an AH moves a volunteer uncalled contacts, or takes them back; cannot touch other teams', () => {
  const { w, SRM } = boot();
  w.as(P.head1); give(w, 'head_to_ah', SRM, P.ah1.roll, 20);
  w.as(P.ah1); give(w, 'ah_to_volunteer', SRM, P.v1.roll, 10);
  w.as(P.v1); w.ok('updateLead', { collegeId: SRM, leadId: w.ok('myLeads').blocks[0].leads[0].leadId, status: 'busy' });
  w.as(P.ah1);
  assert.equal(w.ok('reassign', { fromVol: P.v1.roll, toVol: P.v2.roll }).moved, 9);
  assert.equal(w.as(P.v2).ok('myLeads').summary.assigned, 9);
  assert.equal(w.as(P.v1).ok('myLeads').summary.assigned, 1);
  w.as(P.ah1);
  assert.equal(w.ok('reassign', { fromVol: P.v2.roll, toVol: P.ah1.roll, limit: 4 }).moved, 4);
  assert.equal(w.fail('reassign', { fromVol: P.v2.roll, toVol: P.v3.roll }).code, 'NOT_FOUND');   // v3 is on another team
  assert.equal(w.as(P.ah2).fail('reassign', { fromVol: P.v1.roll, toVol: P.v4.roll }).code, 'NOT_FOUND');
  assert.equal(w.as(P.head1).fail('reassign', { fromVol: P.v1.roll, toVol: P.v2.roll }).code, 'FORBIDDEN');
});

test('a volunteer sees only own leads and own phone numbers; heads get no numbers', () => {
  const { w, SRM } = boot();
  w.as(P.head1); give(w, 'head_to_ah', SRM, P.ah1.roll, 20);
  w.as(P.ah1); give(w, 'ah_to_volunteer', SRM, P.v1.roll, 5);
  const mine = w.as(P.v1).ok('myLeads').blocks[0].leads;
  assert.equal(mine.length, 5); assert.match(mine[0].contact, /^\+91 \d{5} \d{5}$/);
  assert.equal(w.as(P.v2).ok('myLeads').blocks.length, 0);
  assert.equal(w.as(P.v2).fail('updateLead', { collegeId: SRM, leadId: mine[0].leadId, status: 'busy' }).code, 'FORBIDDEN');
  assert.equal(w.as(P.head1).fail('updateLead', { collegeId: SRM, leadId: mine[0].leadId, status: 'busy' }).code, 'FORBIDDEN');
  assert.equal(w.as(P.head1).fail('myLeads').code, 'FORBIDDEN');
  const dash = w.as(P.head1).ok('dashboardData');
  assert.equal(JSON.stringify(dash).match(/\+91 \d{5} \d{5}|\b[6-9]\d{9}\b/), null, 'no phone numbers in head dashboards');
});
