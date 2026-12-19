const test = require('node:test'), assert = require('node:assert');
const { loadCore } = require('../helpers/load');
const c = loadCore();
test('status typos and variants', () => {
  const t = (s) => c.normalizeStatus(s);
  assert.equal(t('Interested'), 'interested');
  assert.equal(t(' intrested '), 'interested');
  assert.equal(t('Not interested'), 'not_interested');
  assert.equal(t('not intrested'), 'not_interested');
  assert.equal(t('Not Interested '), 'not_interested');
  assert.equal(t('follow up'), 'followup');
  assert.equal(t('Follow-up'), 'followup');
  assert.equal(t('Busy/not answering'), 'busy');
  assert.equal(t('not answering'), 'busy');
  assert.equal(t('Not responding'), 'busy');
  assert.equal(t(''), '');
  assert.equal(t(null), '');
  assert.equal(t('banana'), null);
});
test('phones', () => {
  assert.equal(c.normalizePhone('9876543210').display, '+91 98765 43210');
  assert.equal(c.normalizePhone('+91 98765-43210').e164, '+919876543210');
  assert.equal(c.normalizePhone('09876543210').e164, '+919876543210');
  assert.equal(c.normalizePhone('919876543210').e164, '+919876543210');
  assert.equal(c.normalizePhone(9876543210).e164, '+919876543210');
  assert.equal(c.normalizePhone('9.87654321E9').e164, '+919876543210');
  assert.equal(c.normalizePhone('12345').valid, false);
  assert.equal(c.normalizePhone('5876543210').valid, false);
  assert.equal(c.normalizePhone('').valid, false);
  assert.equal(c.maskPhone('9876543210'), '+91 XXXXX XX210');
});
test('header detection copes with typos and order', () => {
  const r = c.detectHeaderMap(['Name', 'Contcat', 'E-mail', 'College', 'Status', 'Remakrs', 'Volunteer', 'AH', 'Weird']);
  assert.deepEqual(JSON.parse(JSON.stringify(r.map)), { name: 0, contact: 1, email: 2, college: 3, status: 4, remarks: 5, volunteer: 6, ah: 7 });
  assert.deepEqual(r.unmapped, ['Weird']);
});
test('header row is found below a title row', () => {
  const g = c.guessHeaderRow([['SRM calling sheet'], ['Name', 'Contact', 'Status', 'Remarks'], ['A', '9876543210', '', '']]);
  assert.equal(g.index, 1);
});
test('verification counts, never returns numbers', () => {
  const rows = [['A', '9876543210', 'Interested'], ['B', '9876543210', ''], ['C', '123', 'weird'], ['', '', '']];
  const v = c.verifyRows(rows, { name: 0, contact: 1, status: 2 });
  assert.deepEqual(JSON.parse(JSON.stringify(v)), { rows: 3, blankRows: 1, badPhones: 1, duplicatePhones: 1, unknownStatuses: 1, missingName: 0 });
});
