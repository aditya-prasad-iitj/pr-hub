// Shapes seen in the team's real "Round 2" sheet: dropdown-validated status column with lower-case options,
// trailing spaces in headers and values, and the AH column merged down each block of rows.
const test = require('node:test'), assert = require('node:assert');
const { makeWorld, PEOPLE: P } = require('../helpers/world');

function realTab(n) {
  const rows = [['Name', 'College', 'Email', 'Contact', 'Remarks', 'Status ', 'Volunteer ', 'AH']];
  const st = ['Busy/not answering ', 'follow up ', 'interested', '', 'not interested', 'Busy/not answering'];
  for (let i = 1; i <= n; i++) rows.push([i % 7 === 0 ? '' : 'Person ' + i, 'LPU', i % 3 ? '' : 'p' + i + '@example.com', '+91 7' + String(500000000 + i * 7919).slice(0, 4) + ' ' + String(10000 + i).slice(-5), i % 4 ? 'told to call later' : '', st[i % st.length], 'Manas ', i === 1 ? 'Aditya Prasad' : (i === 31 ? 'Bhavna' : '')]);
  return rows;
}

test('adding a sheet with a dropdown status column and merged AH cells works and keeps the sheet\'s own words', () => {
  const w = makeWorld(); w.setup(); w.registerAll();
  const src = w.makeSource([{ name: 'Sheet11', rows: realTab(60) }]);
  const sh = src.getSheetByName('Sheet11');
  sh.validations.push({ r1: 2, c1: 6, r2: 2469, c2: 6, list: ['Busy/not answering', 'follow up', 'interested', 'not interested'] });
  sh.merges.push({ r1: 2, c1: 8, r2: 31, c2: 8 }, { r1: 32, c1: 8, r2: 61, c2: 8 });
  for (let r = 3; r <= 31; r++) sh.cells[r - 1][7] = ''; for (let r = 33; r <= 61; r++) sh.cells[r - 1][7] = '';
  const { report } = w.addSheet(src);
  const c = report.colleges[0];
  assert.equal(c.leads > 50, true);
  const copy = w.copyOf(w.hubRows('Sheets')[0].copy_id).getSheetByName('Sheet11');
  // statuses tidied to the dropdown's own spelling
  const statuses = copy.cells.slice(1, 61).map(r => r[5]).filter(Boolean);
  assert.ok(statuses.every(s => ['Busy/not answering', 'follow up', 'interested', 'not interested'].includes(s)), statuses.join('|'));
  // merged AH cells were split and filled down, so every row knows its AH
  assert.equal(copy.merges.length, 0);
  assert.equal(copy.cells[29][7], 'Aditya Prasad');
  assert.ok(c.linkedAH >= 50, 'AH names on every row were linked: ' + c.linkedAH);
});

test('a status written from the site uses the dropdown spelling, so it never breaks the sheet\'s validation', () => {
  const w = makeWorld(); w.setup(); w.registerAll();
  const rows = realTab(20).map((r, i) => (i ? r.map((v, j) => (j === 5 ? '' : v)) : r));
  const src = w.makeSource([{ name: 'Sheet11', rows }]);
  src.getSheetByName('Sheet11').validations.push({ r1: 2, c1: 6, r2: 999, c2: 6, list: ['Busy/not answering', 'follow up', 'interested', 'not interested'] });
  const { report } = w.addSheet(src);
  const col = report.colleges[0].collegeId;
  w.as(P.head1);
  const pv = w.ok('previewAssignment', { level: 'head_to_ah', collegeId: col, assigneeRoll: P.ah1.roll, count: 5 });
  w.ok('confirmAssignment', { level: 'head_to_ah', collegeId: col, assigneeRoll: P.ah1.roll, count: 5, from: pv.preview.from, to: pv.preview.to });
  w.as(P.ah1);
  const pv2 = w.ok('previewAssignment', { level: 'ah_to_volunteer', collegeId: col, assigneeRoll: P.ah1.roll, count: 5 });
  w.ok('confirmAssignment', { level: 'ah_to_volunteer', collegeId: col, assigneeRoll: P.ah1.roll, count: 5, from: pv2.preview.from, to: pv2.preview.to });
  const lead = w.ok('myLeads', {}).blocks[0].leads[0];
  for (const s of ['interested', 'followup', 'not_interested', 'busy']) w.ok('updateLead', { collegeId: col, leadId: lead.leadId, status: s });
  const copy = w.copyOf(w.hubRows('Sheets')[0].copy_id).getSheetByName('Sheet11');
  assert.equal(copy.cells[lead.seq][5], 'Busy/not answering');
});

test('if one tab fails, nothing from that confirm stays half-added and the reason is shown', () => {
  const w = makeWorld(); w.setup(); w.registerAll();
  const src = w.makeSource([{ name: 'Good', rows: realTab(10) }, { name: 'Bad', rows: realTab(10) }]);
  // a dropdown whose options cannot be matched to the four results, holding a value it rejects
  src.getSheetByName('Bad').validations.push({ r1: 2, c1: 6, r2: 999, c2: 6, list: ['zzz'] });
  w.as(P.head1);
  const start = w.ok('addSheetStart', { url: 'https://docs.google.com/spreadsheets/d/' + src.getId() + '/edit', name: 'X', section: 'FOR AHs' });
  const tabs = start.tabs.map(t => ({ gid: t.gid, include: true, collegeName: t.title, headerRow: t.headerRow, map: t.map }));
  const r = w.call('addSheetConfirm', { copy_id: start.copy_id, tabs });
  assert.equal(r.ok, false); assert.match(r.error, /Bad/);
  assert.equal(w.hubRows('Colleges').filter(c => c.status === 'active').length, 0);
  // retry without the bad tab works and does not add a second set of hidden columns
  const tabs2 = tabs.map(t => Object.assign({}, t, { include: t.collegeName === 'Good' }));
  const ok = w.ok('addSheetConfirm', { copy_id: start.copy_id, tabs: tabs2 });
  assert.equal(ok.colleges.length, 1);
  const copy = w.copyOf(start.copy_id).getSheetByName('Good');
  assert.equal(copy.cells[0].filter(v => v === 'Lead ID').length, 1);
});
