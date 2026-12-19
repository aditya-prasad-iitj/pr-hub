const test = require('node:test'), assert = require('node:assert');
const { makeWorld, PEOPLE: P, messyTab } = require('../helpers/world');

function boot(rows = 120) {
  const w = makeWorld();
  w.setup(); w.registerAll();
  const src = w.makeSource([{ name: 'SRM', rows: messyTab('SRM', rows, 7, { prefilled: 0 }) }, { name: 'VIT', rows: messyTab('VIT', 60, 9) }, { name: 'Notes', rows: [['remember to call'], ['x']] }]);
  const added = w.addSheet(src);
  return { w, src, added };
}

test('setup creates every hub tab and the settings', () => {
  const w = makeWorld(); w.setup();
  const names = w.gas.state.spreadsheets[w.gas.state.props.HUB_ID].sheets.map(s => s.name);
  for (const t of Object.keys(w.ctx.SCHEMA)) assert.ok(names.includes(t), 'missing tab ' + t);
  assert.equal(w.hubRows('Settings').find(r => r.key === 'admin_rolls').value, 'b24ee1001');
});

test('who am I: not signed in, wrong domain, not eligible, eligible', () => {
  const w = makeWorld(); w.setup();
  assert.equal(w.as('').ok('whoAmI').problem, 'NOT_SIGNED_IN');
  assert.equal(w.as('someone@gmail.com').ok('whoAmI').problem, 'wrong_domain');
  assert.equal(w.as('b22ee1111@iitj.ac.in').ok('whoAmI').problem, 'graduated');
  const r = w.as(P.v1).ok('whoAmI');
  assert.equal(r.registered, false); assert.equal(r.role, 'volunteer'); assert.equal(r.batchTable.ah, 'B25');
  assert.equal(w.as(P.ah1).ok('whoAmI').role, 'ah');
  assert.equal(w.as(P.mentor).ok('whoAmI').role, 'mentor');
});

test('registration validation and roles are never chosen by the user', () => {
  const w = makeWorld(); w.setup();
  w.as(P.v1);
  assert.equal(w.fail('register', { name: 'A', phone: '9000000005' }).code, 'BAD_NAME');
  assert.equal(w.fail('register', { name: 'Manish Kumar', phone: '123' }).code, 'BAD_PHONE');
  const r = w.ok('register', { name: 'Manish Kumar', phone: '9000000005', role: 'head' });  // a sneaky "role" is ignored
  assert.equal(r.role, 'volunteer'); assert.equal(r.status, 'pending');
  assert.equal(w.fail('register', { name: 'Manish Kumar', phone: '9000000005' }).code, 'ALREADY');
  w.as(P.ah1);
  assert.equal(w.fail('register', { name: 'Aditya Prasad', phone: '9000000003' }).code, 'BAD_COUNT');   // AH must say how many volunteers
  assert.equal(w.ok('register', { name: 'Aditya Prasad', phone: '9000000003', expected_volunteers: 2 }).role, 'ah');
  w.as('b22ee1111@iitj.ac.in');
  assert.equal(w.fail('register', { name: 'Old Student', phone: '9000000010' }).code, 'NOT_ELIGIBLE');
});

test('approval chain: pending users cannot act; heads approve AHs; AHs add volunteers; mentors need an admin', () => {
  const w = makeWorld(); w.setup();
  for (const k of ['head1', 'ah1', 'v1', 'mentor']) w.as(P[k]).ok('register', { name: P[k].name, phone: P[k].phone, expected_volunteers: 1 });
  assert.equal(w.as(P.head1).ok('whoAmI').user.status, 'active');                  // admin is active at once
  assert.equal(w.as(P.ah1).fail('listColleges').code, 'NOT_ACTIVE');
  assert.equal(w.as(P.ah1).fail('approveUser', { roll: P.v1.roll }).code, 'NOT_ACTIVE');
  w.as(P.head1);
  assert.deepEqual(w.ok('listPending').pending.map(x => x.role).sort(), ['ah', 'mentor', 'volunteer']);
  w.ok('approveUser', { roll: P.ah1.roll });
  w.ok('approveUser', { roll: P.mentor.roll });   // admin may approve a mentor
  assert.equal(w.as(P.ah1).ok('whoAmI').user.status, 'active');
  assert.equal(w.fail('approveUser', { roll: P.v1.roll }).code, 'FORBIDDEN');     // an AH cannot approve people directly
  w.ok('addVolunteer', { roll: P.v1.roll });
  assert.equal(w.as(P.v1).ok('whoAmI').user.ah_roll, P.ah1.roll);
  assert.equal(w.as(P.v1).ok('whoAmI').user.status, 'active');
});

test('@roll and name search for AHs adding volunteers', () => {
  const w = makeWorld(); w.setup(); w.registerAll();
  w.as(P.ah1);
  w.ok('removeVolunteer', { roll: P.v2.roll });
  const byRoll = w.ok('searchPeople', { q: '@b26cs', forAdding: true }).people;
  assert.deepEqual(byRoll.map(p => p.roll), [P.v2.roll]);
  assert.equal(w.ok('searchPeople', { q: 'apurva', forAdding: true }).people[0].roll, P.v2.roll);
  assert.equal(w.ok('searchPeople', { q: 'manish', forAdding: true }).people.length, 0);        // already has an AH
  assert.equal(w.as(P.v1).fail('searchPeople', { q: 'x' }).code, 'FORBIDDEN');
});

test('AH cannot take a volunteer who belongs to another AH', () => {
  const w = makeWorld(); w.setup(); w.registerAll();
  assert.equal(w.as(P.ah2).fail('addVolunteer', { roll: P.v1.roll }).code, 'TAKEN');
});

test('add sheet: copy first, inspect, confirm, master row, statuses normalised', () => {
  const { w, src, added } = boot();
  const start = added.start;
  assert.notEqual(start.copy_id, src.getId());                                   // worked on a copy
  const tabs = Object.fromEntries(start.tabs.map(t => [t.title, t]));
  assert.equal(tabs.SRM.looksLikeLeads, true); assert.equal(tabs.Notes.looksLikeLeads, false);
  assert.equal(tabs.SRM.headerRow, 2);
  assert.deepEqual(tabs.SRM.map, { name: 1, contact: 2, email: 3, college: 4, status: 5, remarks: 6, volunteer: 7, ah: 8 });
  assert.ok(tabs.SRM.verify.badPhones > 0 && tabs.SRM.verify.duplicatePhones >= 0);
  for (const s of tabs.SRM.sample) assert.match(s.contact, /^\+91 XXXXX XX\d{3}$/);   // masked
  assert.equal(JSON.stringify(start).match(/\b[6-9]\d{9}\b/), null, 'no full phone number may leave the server in the inspection');
  const r = added.report.colleges.find(c => c.college === 'SRM');
  assert.ok(r.leads > 100);
  assert.equal(w.hubRows('Colleges').length, 2);
  assert.equal(w.hubRows('Sheets')[0].status, 'active');
  // original untouched, copy has hidden columns and canonical statuses
  const srcSheet = src.getSheetByName('SRM'); assert.equal(srcSheet.getLastColumn(), 9);
  const copy = w.copyOf(start.copy_id).getSheetByName('SRM');
  assert.ok(copy.getLastColumn() >= 15); assert.equal(copy.hidden.length, 1);
  const vals = copy.getRange(3, 1, 118, copy.getLastColumn()).getValues();
  const allowed = new Set(['', 'Interested', 'Not interested', 'Follow up', 'Busy/not answering']);
  vals.forEach(row => assert.ok(allowed.has(row[5]), 'status not normalised: ' + JSON.stringify(row[5])));
  assert.equal(w.gas.state.triggers.filter(t => t.fn === 'onSheetEdit').length, 1);
});

test('adding the same sheet twice is refused; a sheet the PR account cannot open is explained', () => {
  const { w, src } = boot(30);
  w.as(P.head1);
  assert.equal(w.fail('addSheetStart', { url: 'https://docs.google.com/spreadsheets/d/' + src.getId() + '/edit' }).code, 'DUPLICATE');
  assert.equal(w.fail('addSheetStart', { url: 'https://docs.google.com/spreadsheets/d/zzzzzzzzzzzzzzzzzzzzzzzz/edit' }).code, 'NO_ACCESS');
  assert.equal(w.fail('addSheetStart', { url: 'not a link' }).code, 'BAD_LINK');
  assert.equal(w.as(P.ah1).fail('addSheetStart', { url: 'https://docs.google.com/spreadsheets/d/' + src.getId() }).code, 'FORBIDDEN');
  assert.equal(w.as(P.mentor).fail('addSheetStart', { url: 'x' }).code, 'FORBIDDEN');
});

test('existing AH and volunteer names in the sheet are linked to people; unmatched are listed', () => {
  const w = makeWorld(); w.setup(); w.registerAll();
  const rows = messyTab('AIIMS', 40, 3, { prefilled: 20, volRows: 8 });
  rows[5][8] = 'Zed Nobody';
  const src = w.makeSource([{ name: 'AIIMS', rows }]);
  const { report } = w.addSheet(src);
  const c = report.colleges[0];
  assert.ok(c.linkedAH >= 18, 'AH names should link to Aditya Prasad: ' + c.linkedAH);
  assert.ok(c.linkedVolunteers >= 7);
  assert.ok(c.unmatchedNames.some(u => u.name === 'Zed Nobody'));
  w.as(P.ah1);
  const d = w.ok('dashboardData');
  assert.ok(d.pool[0].total >= 18, 'linked rows land in the AH pool');
});
