const test = require('node:test'), assert = require('node:assert');
const { makeWorld, PEOPLE: P, messyTab } = require('../helpers/world');

function boot(n = 60) {
  const w = makeWorld(); w.setup(); w.registerAll();
  const src = w.makeSource([{ name: 'SRM', rows: messyTab('SRM', n, 7, { noStatus: true }) }]);
  const { report } = w.addSheet(src);
  const SRM = report.colleges[0].collegeId;
  const col = () => w.hubRows('Colleges').find(c => c.college_id === SRM);
  const map = () => JSON.parse(col().column_map);
  const sheet = () => w.copyOf(col().copy_id).getSheets().find(s => String(s.gid) === col().tab_gid);
  const cell = (seq, key) => sheet().getRange(+col().header_row + seq, map()[key] + 1).getValue();
  const edit = (seq, key, v) => sheet().getRange(+col().header_row + seq, map()[key] + 1).setValue(v);   // a person typing in the sheet
  const give = (level, who, c) => { const pv = w.ok('previewAssignment', { level, collegeId: SRM, assigneeRoll: who.roll, count: c }); return w.ok('confirmAssignment', { level, collegeId: SRM, assigneeRoll: who.roll, count: c, from: pv.preview.from, to: pv.preview.to }); };
  w.as(P.head1); give('head_to_ah', P.ah1, 30); w.as(P.ah1); give('ah_to_volunteer', P.v1, 10);
  return { w, SRM, col, map, sheet, cell, edit, give };
}

test('someone types a status (with a typo) in the sheet: it is logged as a sheet edit and fixed to the standard wording', () => {
  const { w, SRM, cell, edit } = boot();
  edit(1, 'status', 'Intrested ');
  const r = w.ctx.reconcileAll();
  assert.equal(cell(1, 'status'), 'Interested');
  const log = w.hubRows('Log').filter(l => l.action === 'status' && l.source === 'sheet');
  assert.equal(log.length, 1); assert.equal(log[0].new, 'interested'); assert.equal(log[0].actor_roll, P.v1.roll);
  assert.equal(w.as(P.v1).ok('myLeads').blocks[0].leads[0].status, 'interested');
  // running it again changes nothing
  w.ctx.reconcileAll();
  assert.equal(w.hubRows('Log').filter(l => l.action === 'status').length, 1);
  assert.equal(w.as(P.ah1).ok('reportData', {}).report.totals.green, 1);
});

test('unknown status text in the sheet is left alone, not guessed', () => {
  const { w, cell, edit } = boot();
  edit(2, 'status', 'will think about it');
  w.ctx.reconcileAll();
  assert.equal(cell(2, 'status'), 'will think about it');
  assert.equal(w.hubRows('Log').filter(l => l.action === 'status').length, 0);
});

test('the onEdit trigger handler does the same work straight away, and skips quietly when the site is busy', () => {
  const { w, col, edit, cell } = boot();
  const ss = w.copyOf(col().copy_id);
  edit(3, 'status', 'follow-up');
  w.ctx.onSheetEdit({ source: ss, range: { getSheet: () => ss.getSheets()[0] } });
  assert.equal(cell(3, 'status'), 'Follow up');
  assert.equal(w.hubRows('Log').filter(l => l.source === 'sheet').length, 1);
  // busy: another execution holds the lock -> nothing happens, no error, no email
  edit(4, 'status', 'busy');
  w.gas.state.lockHeld = true;
  w.ctx.onSheetEdit({ source: ss, range: { getSheet: () => ss.getSheets()[0] } });
  w.gas.state.lockHeld = false;
  assert.equal(w.hubRows('Log').filter(l => l.source === 'sheet').length, 1);
  assert.equal(w.gas.state.mails.length, 0);
  w.ctx.reconcileAll();                                                           // the timer catches up
  assert.equal(w.hubRows('Log').filter(l => l.source === 'sheet').length, 2);
});

test('clearing the Volunteer name by hand frees an uncalled lead; a called lead stays; typing a name links the person', () => {
  const { w, SRM, edit, cell, map } = boot();
  w.as(P.v1);
  const L = w.ok('myLeads').blocks[0].leads;
  w.ok('updateLead', { collegeId: SRM, leadId: L[0].leadId, status: 'busy' });
  edit(1, 'volunteer', ''); edit(2, 'volunteer', '');          // seq 1 was called, seq 2 was not
  edit(15, 'volunteer', 'Apurva');                              // seq 15 sits in the AH block, unassigned to a volunteer
  w.ctx.reconcileAll();
  const mine = w.as(P.v1).ok('myLeads').blocks[0].leads.map(l => l.seq);
  assert.ok(mine.includes(1)); assert.ok(!mine.includes(2));
  assert.equal(w.as(P.v2).ok('myLeads').blocks[0].leads[0].seq, 15);
  assert.equal(w.hubRows('Log').filter(l => l.action === 'sheet_unassign').length, 1);
});

test('rows sorted or reordered in the sheet: everything still lands on the right lead (matched by Lead ID)', () => {
  const { w, SRM, sheet, col } = boot(40);
  const sh = sheet(), hr = +col().header_row, width = sh.getLastColumn();
  const data = sh.getRange(hr + 1, 1, sh.getLastRow() - hr, width).getValues().reverse();     // someone sorts Z to A
  sh.getRange(hr + 1, 1, data.length, width).setValues(data);
  w.gas.state.cache.clear();
  w.as(P.v1);
  const L = w.ok('myLeads').blocks[0].leads;
  assert.equal(L.length, 10); assert.equal(L[0].seq, 1);
  const r = w.ok('updateLead', { collegeId: SRM, leadId: L[0].leadId, status: 'interested', remarks: 'sorted sheet' });
  assert.equal(r.lead.seq, 1);
  const url = w.as(P.ah1).ok('sheetLink', { collegeId: SRM, nextFor: P.v1.roll }).url;
  const row = +/range=A(\d+)/.exec(url)[1];
  assert.equal(sh.getRange(row, 1, 1, width).getValues()[0][5], '');                              // the next uncalled lead's status cell is empty
  const called = sh.getRange(hr + 1, 1, sh.getLastRow() - hr, width).getValues().find(rw => rw[6] === 'sorted sheet');
  assert.equal(called[5], 'Interested');
});

test('new rows added at the bottom get a Lead ID on the next reconcile; blank rows do not', () => {
  const { w, SRM, sheet, col } = boot(30);
  const sh = sheet(), last = sh.getLastRow();
  sh.getRange(last + 1, 1, 1, 5).setValues([[99, 'Fresh Person', '9111111111', '', 'SRM']]);
  sh.getRange(last + 3, 5).setValue('SRM');       // a row with only a college, nothing else
  const before = w.hubRows('Colleges').find(c => c.college_id === SRM).leads;
  w.ctx.reconcileAll();
  assert.equal(+w.hubRows('Colleges').find(c => c.college_id === SRM).leads, +before + 1);
});

test('a deleted tab gives a clear message instead of crashing', () => {
  const { w, col } = boot(45);
  const ss = w.copyOf(col().copy_id); ss.deleteSheet(ss.getSheets()[0]);
  w.gas.state.cache.clear();
  const r = w.as(P.head1).fail('listColleges');
  assert.equal(r.code, 'NO_TAB'); assert.match(r.error, /deleted/);
});

test('daily backup copies each working copy and the hub, and keeps only the newest N', () => {
  const { w } = boot(45);
  w.ctx.setSetting_('backups_kept', '2');
  for (const day of ['2026-12-19', '2026-12-20', '2026-12-21']) { w.setNow(day + 'T20:00:00Z'); w.ctx.dailyBackup(); }
  assert.equal(w.gas.state.trashed.length, 2);                    // 2 files x 1 trimmed backup each
  assert.ok(w.hubRows('Sheets')[0].backup_url);
  assert.equal(w.gas.state.mails.length, 0);
});

test('timers and edit triggers are installed once, not duplicated', () => {
  const { w } = boot(45);
  w.ctx.installTriggers(); w.ctx.installTriggers();
  const t = w.gas.state.triggers.map(x => x.fn).sort();
  assert.deepEqual(t, ['dailyBackup', 'onSheetEdit', 'reconcileAll']);
});

test('errors: unknown call, unexpected exception, nested errors in triggers are emailed', () => {
  const { w } = boot(45);
  assert.equal(w.as(P.v1).fail('nope').code, 'NO_SUCH_CALL');
  const bad = w.ctx.apiTable_; w.ctx.apiTable_ = () => ({ boom: () => { throw new Error('kaboom'); } });
  const r = w.call('boom'); w.ctx.apiTable_ = bad;
  assert.equal(r.code, 'SERVER'); assert.ok(!/kaboom/.test(r.error), 'internal details must not reach the page');
  w.ctx.reconcileCollege_ = () => { throw new Error('sheet exploded'); };
  w.ctx.reconcileAll();
  assert.equal(w.gas.state.mails.length, 1); assert.match(w.gas.state.mails[0].subject, /reconcileAll/);
  assert.equal(w.gas.state.lockHeld, false, 'the lock must be released after a failure');
});

test('domain test page tells whether the deployment can see who is signed in', () => {
  const { w } = boot(45);
  assert.match(w.as(P.v1).ctx.doGet({ parameter: { page: 'domaintest' } }).text, /Signed in as: b26ee1005@iitj.ac.in/);
  assert.match(w.as('').ctx.doGet({ parameter: { page: 'domaintest' } }).text, /NO EMAIL VISIBLE/);
});

test('a person who is not registered cannot reach anything but whoAmI and register', () => {
  const w = makeWorld(); w.setup();
  w.as(P.v1);
  for (const [n, a] of [['myLeads', {}], ['dashboardData', {}], ['calendarData', {}], ['reportData', {}], ['listColleges', {}], ['getPriorities', {}], ['addLeave', { start: '2026-12-20', end: '2026-12-20', title: 'x' }], ['previewAssignment', {}]]) {
    assert.equal(w.fail(n, a).code, 'NOT_REGISTERED', n);
  }
});

test('admin without a roll number (faculty) works through their email; exceptions give a roll a role', () => {
  const w = makeWorld(); w.setup(); w.ctx.setSetting_('admin_rolls', 'b24ee1001, faculty@iitj.ac.in');
  w.as('faculty@iitj.ac.in');
  const who = w.ok('whoAmI'); assert.equal(who.roll, 'faculty'); assert.equal(who.role, 'head');
  assert.equal(w.ok('register', { name: 'Prof Example', phone: '9000000099' }).status, 'active');
  w.as('m25ee1111@iitj.ac.in'); assert.equal(w.fail('register', { name: 'Masters Student', phone: '9000000098' }).code, 'NOT_ELIGIBLE');
  w.as('faculty@iitj.ac.in'); w.ok('grantException', { roll: 'm25ee1111', role: 'ah', reason: 'Runs the PR desk' });
  assert.equal(w.fail('grantException', { roll: 'm25ee1111', role: 'boss', reason: 'x' }).code, 'BAD_ROLE');
  w.as('m25ee1111@iitj.ac.in'); assert.equal(w.ok('register', { name: 'Masters Student', phone: '9000000098', expected_volunteers: 1 }).role, 'ah');
  assert.equal(w.as(P.v1).fail('grantException', { roll: 'x', role: 'ah', reason: 'x' }).code, 'NOT_REGISTERED');
});
