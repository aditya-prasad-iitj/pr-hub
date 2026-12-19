const test = require('node:test'), assert = require('node:assert');
const { loadCore } = require('../helpers/load');
const c = loadCore();
const leads = [{ seq: 1, ahRoll: 'a1', volRoll: 'v1', contact: '9876543210' }, { seq: 2, ahRoll: 'a1', volRoll: '', contact: '9876543211' }, { seq: 3, ahRoll: 'a2', volRoll: 'v9', contact: '9876543212' }, { seq: 4, ahRoll: '', volRoll: '', contact: '9876543213' }];
test('lead scoping by role', () => {
  assert.deepEqual(c.scopeLeads({ role: 'volunteer', roll: 'v1' }, leads).map(l => l.seq), [1]);
  assert.deepEqual(c.scopeLeads({ role: 'ah', roll: 'a1' }, leads).map(l => l.seq), [1, 2]);
  assert.equal(c.scopeLeads({ role: 'head', roll: 'h' }, leads).length, 4);
  assert.equal(c.scopeLeads({ role: 'mentor', roll: 'm' }, leads).length, 4);
});
test('own calling leads', () => {
  assert.deepEqual(c.ownCallingLeads({ role: 'ah', roll: 'a1' }, leads).map(l => l.seq), []);   // an AH calls only what they assign to themselves
  assert.deepEqual(c.ownCallingLeads({ role: 'ah', roll: 'a1' }, leads.map(l => (l.seq === 2 ? Object.assign({}, l, { volRoll: 'a1' }) : l))).map(l => l.seq), [2]);
  assert.deepEqual(c.ownCallingLeads({ role: 'volunteer', roll: 'v1' }, leads).map(l => l.seq), [1]);
  assert.equal(c.ownCallingLeads({ role: 'head', roll: 'h' }, leads).length, 0);
});
test('phone numbers only go to the caller or their AH', () => {
  assert.equal(c.publicLead({ role: 'volunteer', roll: 'v1' }, leads[0]).contact, '9876543210');
  assert.equal(c.publicLead({ role: 'ah', roll: 'a1' }, leads[0]).contact, '9876543210');
  assert.equal(c.publicLead({ role: 'head', roll: 'h' }, leads[0]).contact, undefined);
  assert.equal(c.publicLead({ role: 'volunteer', roll: 'v2' }, leads[0]).contact, undefined);
});
test('who may see whose leave', () => {
  const v1 = { roll: 'v1', ah_roll: 'a1' };
  assert.equal(c.canSeeLeaveOf({ roll: 'v1', role: 'volunteer' }, v1), true);
  assert.equal(c.canSeeLeaveOf({ roll: 'v2', role: 'volunteer' }, v1), false);
  assert.equal(c.canSeeLeaveOf({ roll: 'a1', role: 'ah' }, v1), true);
  assert.equal(c.canSeeLeaveOf({ roll: 'a2', role: 'ah' }, v1), false);
  assert.equal(c.canSeeLeaveOf({ roll: 'h', role: 'head' }, v1), true);
  assert.equal(c.canSeeLeaveOf({ roll: 'm', role: 'mentor' }, v1), true);
});
test('links', () => {
  assert.equal(c.extractSheetId('https://docs.google.com/spreadsheets/d/1AbC_defGHI-jklMNO123456/edit#gid=0'), '1AbC_defGHI-jklMNO123456');
  assert.equal(c.extractSheetId('not a link'), '');
  assert.equal(c.extractGid('https://x/edit?gid=123#gid=456'), '123');
  assert.equal(c.sheetLink('ID', '77', 42), 'https://docs.google.com/spreadsheets/d/ID/edit#gid=77&range=A42');
  assert.equal(c.rowOfLeadId(['a', 'b', 'c'], 'c', 5), 7);
  assert.equal(c.rowOfLeadId(['a'], 'zz', 5), 0);
});
