// ~100 fake users: 8 AHs, 90 volunteers, everybody calling. Checks totals stay consistent and nothing gets slow.
const test = require('node:test'), assert = require('node:assert');
const { makeWorld, PEOPLE: P, messyTab } = require('../helpers/world');

test('100 users calling: counts add up, calls stay fast', () => {
  const w = makeWorld(); w.setup(); w.registerAll();
  const src = w.makeSource([{ name: 'Big', rows: messyTab('Big', 2500, 3, { noStatus: true }) }]);
  const { report } = w.addSheet(src); const col = report.colleges[0].collegeId;
  const ahs = [P.ah1, P.ah2], vols = [];
  for (let i = 0; i < 6; i++) { const roll = `b25ee${3000 + i}`; w.as({ roll }).ok('register', { name: `Extra Ah${i}`, phone: '9' + String(100000000 + i), expected_volunteers: 11 }); ahs.push({ roll }); }
  w.as(P.head1); ahs.slice(2).forEach(a => w.ok('approveUser', { roll: a.roll }));
  ahs.forEach((a, i) => { w.as(P.head1); const pv = w.ok('previewAssignment', { level: 'head_to_ah', collegeId: col, assigneeRoll: a.roll, count: 250 }); w.ok('confirmAssignment', { level: 'head_to_ah', collegeId: col, assigneeRoll: a.roll, count: 250, from: pv.preview.from, to: pv.preview.to }); });
  let n = 0;
  ahs.slice(2).forEach(a => { for (let k = 0; k < 11; k++) { const roll = `b26ee${4000 + n++}`; w.as({ roll }).ok('register', { name: `Vol Number${n}`, phone: '8' + String(100000000 + n) }); w.as(a).ok('addVolunteer', { roll }); w.as(a); const pv = w.ok('previewAssignment', { level: 'ah_to_volunteer', collegeId: col, assigneeRoll: roll, count: 20 }); w.ok('confirmAssignment', { level: 'ah_to_volunteer', collegeId: col, assigneeRoll: roll, count: 20, from: pv.preview.from, to: pv.preview.to }); vols.push(roll); } });
  const st = ['interested', 'followup', 'busy', 'not_interested'];
  let calls = 0, slowest = 0, expectedGreen = 0;
  const t0 = Date.now();
  vols.forEach((roll, vi) => {
    w.as({ roll });
    const d = w.ok('myLeads', {});
    d.blocks[0].leads.slice(0, 15).forEach((l, i) => {
      const s = st[(vi + i) % 4]; if (s === 'interested') expectedGreen++;
      const a = Date.now(); w.ok('updateLead', { collegeId: col, leadId: l.leadId, status: s }); slowest = Math.max(slowest, Date.now() - a); calls++;
    });
  });
  const secs = (Date.now() - t0) / 1000;
  w.as(P.head1);
  const ov = w.ok('dashboardData', {});
  assert.equal(ov.totals.called, calls);
  const rep = w.ok('reportData', { day: '2026-12-19' });
  assert.equal(rep.report.totals.total, calls);
  assert.equal(rep.report.totals.green, expectedGreen);
  console.log(`  ${vols.length} volunteers, ${calls} calls in ${secs.toFixed(1)}s, slowest single call ${slowest} ms (fake sheets, so real Apps Script will be slower)`);
  assert.ok(slowest < 2000);
});
