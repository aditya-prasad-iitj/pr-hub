const test = require('node:test'), assert = require('node:assert');
const { makeWorld, PEOPLE: P, messyTab, NOW } = require('../helpers/world');

// A ready team: SRM 150 leads, VIT 60 leads, head gave 60 SRM + 30 VIT to ah1; ah1 gave 20 SRM to v1 and 20 SRM to v2.
function boot() {
  const w = makeWorld(); w.setup(); w.registerAll();
  const src = w.makeSource([{ name: 'SRM', rows: messyTab('SRM', 150, 7, { noStatus: true }) }, { name: 'VIT', rows: messyTab('VIT', 60, 9, { noStatus: true }) }]);
  const { report } = w.addSheet(src);
  const id = (n) => report.colleges.find(c => c.college === n).collegeId;
  const SRM = id('SRM'), VIT = id('VIT');
  const give = (level, c, who, n) => { const pv = w.ok('previewAssignment', { level, collegeId: c, assigneeRoll: who.roll, count: n }); return w.ok('confirmAssignment', { level, collegeId: c, assigneeRoll: who.roll, count: n, from: pv.preview.from, to: pv.preview.to }); };
  w.as(P.head1); give('head_to_ah', SRM, P.ah1, 60); give('head_to_ah', VIT, P.ah1, 30);
  w.as(P.ah1); give('ah_to_volunteer', SRM, P.v1, 20); give('ah_to_volunteer', SRM, P.v2, 20);
  give('ah_to_volunteer', SRM, P.ah1, 15); give('ah_to_volunteer', VIT, P.ah1, 10);     // the AH takes some for themself
  return { w, SRM, VIT, give };
}
const phones = (o) => JSON.stringify(o).match(/\b[6-9]\d{9}\b/);

test('volunteer updates a lead: status, remarks, follow-up; the Log and the sheet agree', () => {
  const { w, SRM } = boot();
  w.as(P.v1);
  const first = w.ok('myLeads').blocks[0].leads[0];
  const r = w.ok('updateLead', { collegeId: SRM, leadId: first.leadId, status: 'followup', remarks: 'call after 5', followUp: '2026-12-21' });
  assert.equal(r.lead.status, 'followup'); assert.equal(r.lead.followUp, '2026-12-21'); assert.equal(r.lead.remarks, 'call after 5');
  const logs = w.hubRows('Log').filter(l => l.action === 'status');
  assert.equal(logs.length, 1); assert.equal(logs[0].actor_roll, P.v1.roll); assert.equal(logs[0].old, ''); assert.equal(logs[0].new, 'followup');
  const col = w.hubRows('Colleges').find(c => c.college_id === SRM), map = JSON.parse(col.column_map);
  const sh = w.copyOf(col.copy_id).getSheets().find(s => String(s.gid) === col.tab_gid);
  const row = sh.getRange(+col.header_row + 1, 1, 1, sh.getLastColumn()).getValues()[0];
  assert.equal(row[map.status], 'Follow up'); assert.equal(row[map.remarks], 'call after 5');
  assert.equal(typeof row[map._follow], 'string'); assert.equal(row[map._follow], '2026-12-21');   // not turned into a date
  assert.equal(w.ok('myLeads').followUps.length, 1);
  // same value again writes nothing new
  w.ok('updateLead', { collegeId: SRM, leadId: first.leadId, status: 'followup' });
  assert.equal(w.hubRows('Log').filter(l => l.action === 'status').length, 1);
});

test('update validation: unknown status, long remarks, bad date, vanished lead', () => {
  const { w, SRM } = boot(); w.as(P.v1);
  const id = w.ok('myLeads').blocks[0].leads[0].leadId;
  assert.equal(w.fail('updateLead', { collegeId: SRM, leadId: id, status: 'banana' }).code, 'BAD_STATUS');
  assert.equal(w.fail('updateLead', { collegeId: SRM, leadId: id, remarks: 'x'.repeat(501) }).code, 'TOO_LONG');
  assert.equal(w.fail('updateLead', { collegeId: SRM, leadId: id, followUp: '2026-02-30' }).code, 'BAD_DATE');
  assert.equal(w.fail('updateLead', { collegeId: SRM, leadId: 'nope' }).code, 'NOT_FOUND');
  assert.equal(w.ok('updateLead', { collegeId: SRM, leadId: id, status: '' }).lead.status, '');
});

test('formula injection through remarks or names never becomes a formula', () => {
  const { w, SRM } = boot();
  w.as(P.v1);
  const id = w.ok('myLeads').blocks[0].leads[0].leadId;
  w.ok('updateLead', { collegeId: SRM, leadId: id, remarks: '=IMPORTXML("http://evil","//x")' });
  assert.equal(w.gas.state.formulaWrites.length, 0, JSON.stringify(w.gas.state.formulaWrites));
  assert.equal(w.ok('myLeads').blocks[0].leads[0].remarks, '=IMPORTXML("http://evil","//x")');
  const w2 = makeWorld(); w2.setup();
  assert.equal(w2.as(P.v1).fail('register', { name: '=HYPERLINK("http://evil")', phone: '9000000005' }).code, 'BAD_NAME');
});

test('AH dashboard: heatmap letters, progress, open-sheet link lands on the next uncalled lead', () => {
  const { w, SRM } = boot();
  w.as(P.v1);
  const leads = w.ok('myLeads').blocks[0].leads;
  w.ok('updateLead', { collegeId: SRM, leadId: leads[0].leadId, status: 'interested' });
  w.ok('updateLead', { collegeId: SRM, leadId: leads[1].leadId, status: 'not_interested' });
  w.ok('updateLead', { collegeId: SRM, leadId: leads[2].leadId, status: 'busy' });
  w.ok('updateLead', { collegeId: SRM, leadId: leads[3].leadId, status: 'followup' });
  w.as(P.ah1);
  const d = w.ok('dashboardData');
  assert.equal(d.mode, 'ah'); assert.equal(d.people.length, 3);       // the AH plus two volunteers
  const m = d.people.find(p => p.roll === P.v1.roll), b = m.blocks[0];
  assert.equal(b.heat.slice(0, 5), 'grybr'.slice(0, 0) + 'gryb' + '.');
  assert.equal(b.heat.length, 20);
  assert.deepEqual(b.progress, { assigned: 20, called: 4, green: 1, blue: 1, red: 1, yellow: 1 });
  assert.equal(b.nextSeq, 5);
  assert.match(b.nextUrl, /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/edit#gid=\d+&range=A\d+$/);
  const rowOf = +/range=A(\d+)/.exec(b.nextUrl)[1], col = w.hubRows('Colleges').find(c => c.college_id === SRM);
  assert.equal(rowOf, +col.header_row + 5);                             // header row + seq 5
  const ownBlock = d.people.find(p => p.kind === 'AH').blocks;
  assert.equal(ownBlock.length, 2);                                     // 15 self-assigned in SRM and 10 in VIT
  assert.ok(d.pool.find(p => p.collegeId === SRM).remaining === 5);
  assert.equal(phones(d), null);
  // the link call agrees, and a stranger cannot ask for a volunteer's position
  assert.equal(w.ok('sheetLink', { collegeId: SRM, nextFor: P.v1.roll }).url, b.nextUrl);
  assert.equal(w.as(P.ah2).fail('sheetLink', { collegeId: SRM, nextFor: P.v1.roll }).code, 'FORBIDDEN');
  assert.equal(w.as(P.v2).fail('sheetLink', { collegeId: SRM, nextFor: P.v1.roll }).code, 'FORBIDDEN');
  assert.equal(w.as(P.v2).fail('dashboardData').code, 'FORBIDDEN');
});

test('head dashboard: the same global view for every head; AH view on request; mentor read only', () => {
  const { w } = boot();
  const a = w.as(P.head1).ok('dashboardData'), b = w.as(P.head2).ok('dashboardData'), c = w.as(P.mentor).ok('dashboardData');
  for (const x of [a, b, c]) delete x.serverTime;
  assert.deepEqual(a, b); assert.deepEqual(a, c);
  assert.equal(a.mode, 'overview'); assert.equal(a.ahs.find(x => x.roll === P.ah1.roll).assigned, 90);
  const one = w.as(P.head1).ok('dashboardData', { ahRoll: P.ah1.roll });
  assert.equal(one.mode, 'ah'); assert.equal(one.people.length, 3);
});

test('leave: single day, range, merge, validation, visibility, cancel', () => {
  const { w } = boot();
  w.as(P.v1);
  const a = w.ok('addLeave', { start: '2026-12-22', end: '2026-12-24', title: 'Mid-sem exams', description: 'Three papers' });
  assert.equal(a.start, '2026-12-22');
  const b = w.ok('addLeave', { start: '2026-12-25', end: '2026-12-25', title: 'Home' });   // touches the first: merged into one
  assert.equal(b.merged, true); assert.equal(b.end, '2026-12-25'); assert.equal(b.leaveId, a.leaveId);
  assert.equal(w.fail('addLeave', { start: '2026-12-22', end: '2026-12-21', title: 'x' }).code, 'BAD_LEAVE');
  assert.equal(w.fail('addLeave', { start: '2026-12-22', end: '2026-12-22', title: '' }).code, 'BAD_LEAVE');
  assert.equal(w.fail('addLeave', { start: '2026-11-01', end: '2026-11-01', title: 'old' }).code, 'BAD_LEAVE');   // volunteers: 7 days back only
  assert.equal(w.ok('myLeave').leave.length, 1);
  assert.equal(w.fail('addLeave', { roll: P.v2.roll, start: '2026-12-22', end: '2026-12-22', title: 'x' }).code, 'FORBIDDEN');
  // the AH can add older leave for their own team, not for another AH's team
  w.as(P.ah1); assert.equal(w.ok('addLeave', { roll: P.v2.roll, start: '2026-11-01', end: '2026-11-02', title: 'Fever' }).merged, false);
  assert.equal(w.as(P.ah2).fail('addLeave', { roll: P.v2.roll, start: '2026-12-22', end: '2026-12-22', title: 'x' }).code, 'FORBIDDEN');
  // cancel: not by another volunteer
  assert.equal(w.as(P.v2).fail('cancelLeave', { leaveId: a.leaveId }).code, 'FORBIDDEN');
  assert.equal(w.as(P.v1).ok('cancelLeave', { leaveId: a.leaveId }).leaveId, a.leaveId);
  assert.equal(w.ok('myLeave').leave.length, 0);
});

test('calendar: called days from the Log, leave days with title, no-block days, scoped by role', () => {
  const { w, SRM } = boot();
  w.as(P.v1);
  const leads = w.ok('myLeads').blocks[0].leads;
  w.ok('updateLead', { collegeId: SRM, leadId: leads[0].leadId, status: 'busy' });
  w.ok('updateLead', { collegeId: SRM, leadId: leads[1].leadId, status: 'busy' });
  w.ok('addLeave', { start: '2026-12-20', end: '2026-12-21', title: 'Exams', description: 'secret details' });
  const mine = w.ok('calendarData', { month: '2026-12' });
  assert.equal(mine.scope, 'self'); assert.equal(mine.rows.length, 1);
  const days = mine.rows[0].days;
  assert.equal(days[18].state, 'called'); assert.equal(days[18].calls, 2);      // 19 Dec
  assert.equal(days[19].state, 'leave'); assert.equal(days[19].title, 'Exams');
  assert.equal(days[10].state, 'noblock');
  assert.equal(days[24].state, 'future');
  w.as(P.ah1);
  const team = w.ok('calendarData', { month: '2026-12' });
  assert.deepEqual(team.rows.map(r => r.kind), ['AH', 'Volunteer', 'Volunteer']);
  assert.equal(team.rows.find(r => r.roll === P.v1.roll).leaves[0].description, 'secret details');
  w.as(P.head1);
  const sum = w.ok('calendarData', { month: '2026-12' });
  assert.equal(sum.scope, 'summary');
  const s1 = sum.summaries.find(s => s.roll === P.ah1.roll);
  assert.equal(s1.members, 3); assert.equal(s1.summary[19].onLeave, 1); assert.equal(s1.summary[18].called, 1);
  assert.equal(JSON.stringify(sum).includes('secret details'), false);          // summaries carry no leave text
  assert.equal(w.as(P.mentor).ok('calendarData', { month: '2026-12', ahRoll: P.ah1.roll }).rows.length, 3);
  assert.equal(w.ok('calendarData', { month: 'nonsense' }).month, '2026-12');   // bad month falls back
});

test('priorities: heads set, AHs and mentors read, volunteers and AHs cannot write; badges and defaults reach the Assign list', () => {
  const { w, SRM, VIT } = boot();
  w.as(P.head1);
  assert.equal(w.fail('setPriorities', { volunteerCalling: [], ahCalling: [SRM, VIT] }).code, 'BAD_PRIORITIES');
  assert.equal(w.fail('setPriorities', { volunteerCalling: [SRM, SRM], ahCalling: [SRM, VIT] }).code, 'BAD_PRIORITIES');
  assert.equal(w.fail('setPriorities', { volunteerCalling: ['zzz'], ahCalling: [SRM, VIT] }).code, 'BAD_PRIORITIES');
  assert.equal(w.ok('setPriorities', { volunteerCalling: [VIT, SRM], ahCalling: [SRM, VIT] }).saved, true);
  w.as(P.ah1);
  const g = w.ok('getPriorities');
  assert.deepEqual(g.priorities.volunteerCalling, [VIT, SRM]); assert.equal(g.canEdit, false); assert.equal(g.setByName, 'Hari Menon');
  assert.match(g.banner.volunteer, /^1st VIT, 2nd SRM$/);
  const list = w.ok('listColleges', { mode: 'volunteer' });
  assert.deepEqual(list.colleges.map(c => c.badge), ['1st', '2nd']); assert.equal(list.colleges[0].id, VIT); assert.equal(list.defaultCollege, VIT);
  assert.equal(list.colleges[0].unassigned, 20);                                 // the AH pool (30 minus 10 self-assigned), not the global pool
  assert.equal(w.ok('listColleges', { mode: 'ah' }).colleges[0].badge, 'AH option');
  assert.equal(w.fail('setPriorities', { volunteerCalling: [SRM], ahCalling: [SRM, VIT] }).code, 'FORBIDDEN');
  assert.equal(w.as(P.mentor).ok('getPriorities').canEdit, false);
  assert.equal(w.as(P.mentor).fail('setPriorities', { volunteerCalling: [SRM], ahCalling: [SRM, VIT] }).code, 'FORBIDDEN');
  assert.equal(w.as(P.v1).fail('getPriorities').code, 'FORBIDDEN');
  // any head can change them; the old rows stay as history
  w.as(P.head2); w.ok('setPriorities', { volunteerCalling: [SRM], ahCalling: [VIT, SRM] });
  const rows = w.hubRows('Priorities');
  assert.equal(rows.filter(r => !r.cleared_at).length, 3); assert.ok(rows.length > 3);
  assert.equal(w.as(P.ah2).ok('getPriorities').setByName, 'Hema Rao');
  assert.ok(w.hubRows('Log').some(l => l.action === 'set_priorities'));
});

test('a priority college with no leads left for the AH is flagged', () => {
  const { w, SRM, VIT, give } = boot();
  w.as(P.head1); w.ok('setPriorities', { volunteerCalling: [VIT, SRM], ahCalling: [SRM, VIT] });
  w.as(P.ah1); give('ah_to_volunteer', VIT, P.v1, 20);                          // the rest of VIT goes out
  const l = w.ok('listColleges', { mode: 'volunteer' });
  assert.equal(l.colleges[0].noLeadsLeft, true); assert.equal(l.defaultCollege, SRM);
  assert.equal(w.ok('previewAssignment', { level: 'ah_to_volunteer', collegeId: SRM, assigneeRoll: P.v2.roll, count: 5 }).offList, false);
});

test('daily report: counts the last status per lead today, text copy, finalize once, daily data sheet row', () => {
  const { w, SRM } = boot();
  const setup = w.makeSource([]);   // a fake "AHs daily calling data" sheet
  w.as(P.head1); w.ctx.setSetting_('daily_data_sheet_id', setup.getId());
  w.as(P.v1);
  const L = w.ok('myLeads').blocks[0].leads;
  const set = (i, s) => w.ok('updateLead', { collegeId: SRM, leadId: L[i].leadId, status: s });
  set(0, 'busy'); set(0, 'interested'); set(1, 'not_interested'); set(2, 'followup'); set(3, 'busy');
  w.as(P.v2); const M = w.ok('myLeads').blocks[0].leads;
  w.ok('updateLead', { collegeId: SRM, leadId: M[0].leadId, status: 'interested' });
  w.as(P.ah1);
  const own = w.ok('myLeads').blocks.find(b => b.collegeId === SRM).leads[0];
  w.ok('updateLead', { collegeId: SRM, leadId: own.leadId, status: 'not_interested' });
  const r = w.ok('reportData', {});
  assert.equal(r.report.totals.total, 6);
  assert.deepEqual([r.report.totals.green, r.report.totals.blue, r.report.totals.red, r.report.totals.yellow], [2, 1, 2, 1]);
  const v1 = r.report.rows.find(x => x.person === P.v1.roll && x.collegeId === SRM);
  assert.equal(v1.assigned, 20); assert.equal(v1.counts.total, 4);
  assert.match(r.report.text, /Manish Kumar:\nOut of 20 \(SRM\), 1 Green \/ 1 Blue \/ 1 Red \/ 1 Yellow/);
  assert.equal(r.trend.length, 7); assert.equal(r.trend[6].total, 6); assert.equal(r.trend[5].total, 0);
  assert.ok(r.insights[0].startsWith('Total calls: 6'));
  assert.equal(r.finalized, null);
  const fin = w.ok('finalizeReport', {});
  assert.equal(fin.finalized, true); assert.equal(fin.dailySheet, 'saved to Aditya');
  assert.equal(w.fail('finalizeReport', {}).code, 'ALREADY_FINALIZED');
  assert.ok(w.ok('reportData', {}).finalized);
  const tab = setup.getSheetByName('Aditya'); assert.equal(tab.getRange(1, 1, 1, 10).getValues()[0][1], 'College Name');
  assert.ok(tab.getLastRow() >= 3);
  assert.equal(w.hubRows('Reports').length > 0, true);
  assert.equal(w.as(P.v1).fail('reportData').code, 'FORBIDDEN');
  // a head may replace a finalized report; an AH may not finalize a future day
  assert.equal(w.as(P.head1).ok('finalizeReport', { ahRoll: P.ah1.roll, replace: true }).finalized, true);
  assert.equal(w.as(P.ah1).fail('finalizeReport', { day: '2027-01-01' }).code, 'FUTURE');
  // the all-AHs view for heads
  const all = w.as(P.head1).ok('reportData', {});
  assert.equal(all.report.ah.roll, 'all'); assert.equal(all.canFinalize, false);
});

test('statuses that already existed in the imported sheet never count as today\'s calls', () => {
  const w = makeWorld(); w.setup(); w.registerAll();
  const src = w.makeSource([{ name: 'SRM', rows: messyTab('SRM', 80, 11) }]);   // messy statuses included
  const { report } = w.addSheet(src);
  w.ok('reportData', {});
  w.as(P.head1); w.ok('previewAssignment', { level: 'head_to_ah', collegeId: report.colleges[0].collegeId, assigneeRoll: P.ah1.roll, count: 1 });
  w.ctx.reconcileAll();
  const tot = w.as(P.head1).ok('reportData', { ahRoll: P.ah1.roll }).report.totals.total;
  assert.equal(tot, 0);
  assert.equal(w.hubRows('Log').filter(l => l.action === 'baseline').length > 20, true);
});
