const test = require('node:test'), assert = require('node:assert');
const { loadCore } = require('../helpers/load');
const c = loadCore();
const J = (x) => JSON.parse(JSON.stringify(x));

test('last status per lead per day (IST), cleared statuses drop out', () => {
  const ev = [
    { ts: '2026-12-19T04:00:00Z', leadId: 'L1', collegeId: 'c1', person: 'v1', status: 'busy' },
    { ts: '2026-12-19T09:00:00Z', leadId: 'L1', collegeId: 'c1', person: 'v1', status: 'interested' },
    { ts: '2026-12-19T05:00:00Z', leadId: 'L2', collegeId: 'c1', person: 'v1', status: 'followup' },
    { ts: '2026-12-19T06:00:00Z', leadId: 'L3', collegeId: 'c1', person: 'v1', status: 'not_interested' },
    { ts: '2026-12-19T07:00:00Z', leadId: 'L3', collegeId: 'c1', person: 'v1', status: '' },
    { ts: '2026-12-19T19:00:00Z', leadId: 'L4', collegeId: 'c1', person: 'v1', status: 'busy' },  // 20 Dec IST
    { ts: '2026-12-18T10:00:00Z', leadId: 'L5', collegeId: 'c1', person: 'v1', status: 'busy' },
  ];
  const t = J(c.tallyDay(ev, '2026-12-19'));
  assert.equal(t.length, 1);
  assert.deepEqual(t[0], { person: 'v1', collegeId: 'c1', total: 2, green: 1, blue: 1, red: 0, yellow: 0 });
});
test('report totals, conversion, text and daily sheet rows', () => {
  const r = c.buildReport({ day: '2026-12-19', ah: { roll: 'a1', name: 'Aditya' }, rows: [
    { person: 'a1', name: 'Aditya', kind: 'AH', collegeId: 'c1', college: 'SRM', assigned: 25, counts: { total: 10, green: 2, blue: 3, red: 4, yellow: 1 } },
    { person: 'v1', name: 'Manish', kind: 'Volunteer', collegeId: 'c1', college: 'SRM', assigned: 50, counts: { total: 20, green: 5, blue: 5, red: 5, yellow: 5 } },
    { person: 'v2', name: 'Apurva', kind: 'Volunteer', collegeId: 'c2', college: 'VIT', assigned: 40, counts: { total: 0, green: 0, blue: 0, red: 0, yellow: 0 } },
  ] });
  assert.equal(r.totals.total, 30); assert.equal(r.totals.green, 7); assert.equal(r.conversion, 0.233); assert.equal(r.volunteerCount, 2);
  assert.match(r.text, /^Today's Report \(19 Dec 2026\)/);
  assert.match(r.text, /AH:\nOut of 25 \(SRM\), 2 Green \/ 3 Blue \/ 4 Red \/ 1 Yellow/);
  assert.match(r.text, /Manish:\nOut of 50 \(SRM\), 5 Green/);
  const rows = c.dailyDataRows(r);
  assert.deepEqual(J(rows[0]), ['2026-12-19', 'SRM', 'AH', 2, 10, 4, 3, 2, 1, 0.2]);
  assert.equal(rows.length, 3);
});
test('empty report says no calls and conversion never divides by zero', () => {
  const r = c.buildReport({ day: '2026-01-05', ah: { roll: 'a', name: 'A' }, rows: [] });
  assert.equal(r.conversion, 0); assert.match(r.text, /No calls today/);
});
test('heatmap string, next uncalled, progress', () => {
  const leads = [{ seq: 3, status: '' }, { seq: 1, status: 'interested' }, { seq: 2, status: 'not_interested' }, { seq: 4, status: 'busy' }, { seq: 5, status: 'followup' }];
  assert.equal(c.heatmapString(leads), 'gr.yb');
  assert.equal(c.nextUncalled(leads).seq, 3);
  assert.equal(c.nextUncalled([{ seq: 1, status: 'busy' }]), null);
  assert.deepEqual(J(c.blockProgress(leads)), { assigned: 5, called: 4, green: 1, blue: 1, red: 1, yellow: 1 });
});
