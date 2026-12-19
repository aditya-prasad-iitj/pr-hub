// A believable fake deployment for UI checks and screenshots. All data is invented.
const { makeWorld, PEOPLE: P, messyTab } = require('../helpers/world');

function seed() {
  const w = makeWorld(); w.setup(); w.registerAll();
  const src = w.makeSource([
    { name: 'SRM University', rows: messyTab('SRM', 220, 7, { noStatus: true }) },
    { name: 'VIT Vellore', rows: messyTab('VIT', 140, 9, { noStatus: true }) },
    { name: 'BITS Pilani', rows: messyTab('BITS', 90, 11, { noStatus: true }) }
  ]);
  const { report } = w.addSheet(src);
  const id = (n) => report.colleges.find(c => c.college === n).collegeId;
  const C = { srm: id('SRM University'), vit: id('VIT Vellore'), bits: id('BITS Pilani') };
  const give = (who, level, col, to, n) => {
    w.as(who);
    const pv = w.ok('previewAssignment', { level, collegeId: col, assigneeRoll: to.roll, count: n });
    return w.ok('confirmAssignment', { level, collegeId: col, assigneeRoll: to.roll, count: pv.preview.count, from: pv.preview.from, to: pv.preview.to });
  };
  w.as(P.head1); w.ok('setPriorities', { volunteerCalling: [C.srm, C.vit], ahCalling: [C.srm, C.bits] });
  give(P.head1, 'head_to_ah', C.srm, P.ah1, 120);
  give(P.head2, 'head_to_ah', C.vit, P.ah2, 80);
  give(P.ah1, 'ah_to_volunteer', C.srm, P.v1, 40);
  give(P.ah1, 'ah_to_volunteer', C.srm, P.v2, 30);
  give(P.ah2, 'ah_to_volunteer', C.vit, P.v3, 25);
  const statuses = ['interested', 'followup', 'busy', 'not_interested', 'busy', 'interested', 'not_interested'];
  const call = (who, n, offset) => {
    w.as(who);
    const d = w.ok('myLeads', {});
    const leads = d.blocks.flatMap(b => b.leads.map(l => ({ l, c: b.collegeId }))).filter(x => !x.l.status);
    leads.slice(0, n).forEach((x, i) => w.ok('updateLead', { collegeId: x.c, leadId: x.l.leadId, status: statuses[(i + offset) % statuses.length], followUp: statuses[(i + offset) % statuses.length] === 'followup' ? '2026-12-21' : undefined }));
  };
  call(P.v1, 14, 0); call(P.v2, 9, 2); call(P.v3, 6, 1); call(P.ah1, 7, 3); call(P.ah2, 4, 0);
  w.as(P.v2); w.ok('addLeave', { start: '2026-12-22', end: '2026-12-24', title: 'Home visit', description: 'Back on the 25th' });
  w.as(P.v1); w.ok('addLeave', { start: '2026-12-19', end: '2026-12-19', title: 'Exam' });
  return { w, P, C };
}
module.exports = { seed };
