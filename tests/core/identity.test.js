const test = require('node:test'), assert = require('node:assert');
const { loadCore } = require('../helpers/load');
const c = loadCore();
const users = [
  { roll: 'b26ee1023', name: 'Manish Kumar', aliases: 'Manu', role: 'volunteer', status: 'active', ah_roll: '' },
  { roll: 'b26cs1011', name: 'Apurva Singh', aliases: '', role: 'volunteer', status: 'active', ah_roll: 'b25ee1001' },
  { roll: 'b26ee1099', name: 'Manish Rao', aliases: '', role: 'volunteer', status: 'pending', ah_roll: '' },
  { roll: 'b25ee1001', name: 'Aditya Prasad', aliases: 'Adi', role: 'ah', status: 'active', ah_roll: '' },
];
test('roll from email', () => {
  assert.equal(c.rollFromEmail('B25EE1023@iitj.ac.in').roll, 'b25ee1023');
  assert.equal(c.rollFromEmail('someone@gmail.com').reason, 'wrong_domain');
  assert.equal(c.rollFromEmail('faculty@iitj.ac.in').reason, 'email_not_a_roll');
  assert.equal(c.rollFromEmail('').reason, 'no_email');
});
test('@roll searches by roll only', () => {
  const r = c.searchPeople(users, '@b26ee', {});
  assert.deepEqual(r.map(x => x.roll).sort(), ['b26ee1023', 'b26ee1099']);
  assert.equal(c.searchPeople(users, '@manish', {}).length, 0);
});
test('plain text searches names and aliases, not rolls', () => {
  assert.equal(c.searchPeople(users, 'manish', {}).length, 2);
  assert.equal(c.searchPeople(users, 'manu', {})[0].roll, 'b26ee1023');
  assert.equal(c.searchPeople(users, 'adi', {})[0].roll, 'b25ee1001');
  assert.equal(c.searchPeople(users, 'b26ee', {}).length, 0);
});
test('filters: roles, statuses, noAh', () => {
  const r = c.searchPeople(users, 'manish', { roles: ['volunteer'], statuses: ['active'], noAh: true });
  assert.deepEqual(r.map(x => x.roll), ['b26ee1023']);
});
test('same name is told apart by roll', () => {
  const r = c.searchPeople(users, 'manish', {});
  assert.notEqual(r[0].roll, r[1].roll);
});
