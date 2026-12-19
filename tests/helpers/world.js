// A whole fake deployment: server code + in-memory Google services + helpers to act as different people.
const { makeGas } = require('./gas-mock');
const { loadServer } = require('./load');
const { messyTab } = require('../../fixtures/make-fixture');

const NOW = '2026-12-19T06:00:00Z'; // 11:30 IST on 19 Dec 2026

const PEOPLE = {
  head1: { roll: 'b24ee1001', name: 'Hari Menon', phone: '9000000001' },
  head2: { roll: 'b24cs1002', name: 'Hema Rao', phone: '9000000002' },
  ah1: { roll: 'b25ee1003', name: 'Aditya Prasad', phone: '9000000003', expected: 2 },
  ah2: { roll: 'b25cs1004', name: 'Bhavna Jain', phone: '9000000004', expected: 2 },
  v1: { roll: 'b26ee1005', name: 'Manish Kumar', phone: '9000000005' },
  v2: { roll: 'b26cs1006', name: 'Apurva Singh', phone: '9000000006' },
  v3: { roll: 'b26me1007', name: 'Chirag Patel', phone: '9000000007' },
  v4: { roll: 'b26ee1008', name: 'Divya Joshi', phone: '9000000008' },
  mentor: { roll: 'b23ee1009', name: 'Meera Nair', phone: '9000000009' }
};
const email = (p) => p.roll + '@iitj.ac.in';
const J = (x) => JSON.parse(JSON.stringify(x));

function makeWorld(opts = {}) {
  const gas = makeGas();
  const ctx = loadServer(gas.globals);
  ctx.TEST_NOW = opts.now || NOW;
  const w = {
    gas, ctx, PEOPLE,
    as(p) { gas.state.email = typeof p === 'string' ? p : email(p); return w; },
    call(name, args) { const r = J(ctx.api(name, args || {})); return r; },
    ok(name, args) { const r = w.call(name, args); if (!r.ok) throw new Error(`${name} failed: ${r.code} ${r.error}`); return r.data; },
    fail(name, args) { const r = w.call(name, args); if (r.ok) throw new Error(`${name} should have failed`); return r; },
    setNow(iso) { ctx.TEST_NOW = iso; },
    hubRows(tab) { ctx.resetRuntime_(); return J(ctx.rows_(tab)); }
  };
  w.setup = () => { ctx.setupHub_('b24ee1001'); ctx.resetRuntime_(); };
  w.registerAll = () => {
    for (const k of Object.keys(PEOPLE)) {
      const p = PEOPLE[k];
      w.as(p).ok('register', { name: p.name, phone: p.phone, expected_volunteers: p.expected });
    }
    // approvals: admin head approves mentor and the other head; heads approve AHs; AHs add volunteers
    w.as(PEOPLE.head1);
    w.ok('approveUser', { roll: PEOPLE.mentor.roll }); w.ok('approveUser', { roll: PEOPLE.head2.roll });
    w.ok('approveUser', { roll: PEOPLE.ah1.roll }); w.ok('approveUser', { roll: PEOPLE.ah2.roll });
    w.as(PEOPLE.ah1); w.ok('addVolunteer', { roll: PEOPLE.v1.roll }); w.ok('addVolunteer', { roll: PEOPLE.v2.roll });
    w.as(PEOPLE.ah2); w.ok('addVolunteer', { roll: PEOPLE.v3.roll }); w.ok('addVolunteer', { roll: PEOPLE.v4.roll });
  };
  /** Build a messy source sheet in the fake Drive and return its link. */
  w.makeSource = (tabs) => {
    const ss = gas.globals.SpreadsheetApp.create(opts.sourceName || 'AHs calling sheet (fake)');
    tabs.forEach(t => {
      const sh = ss.insertSheet(t.name);
      t.rows.forEach((row, i) => row.forEach((v, j) => { sh.cells[i] = sh.cells[i] || []; sh.cells[i][j] = v; }));
      sh.maxRows = Math.max(1000, t.rows.length + 5);
    });
    ss.deleteSheet(ss.getSheetByName('Sheet1'));
    return ss;
  };
  /** Head adds the fake sheet: start + confirm with the guessed mapping. Returns the confirm report. */
  w.addSheet = (ss, nameOverrides = {}) => {
    w.as(PEOPLE.head1);
    const start = w.ok('addSheetStart', { url: 'https://docs.google.com/spreadsheets/d/' + ss.getId() + '/edit#gid=0', name: 'AHs calling sheet', section: 'FOR AHs' });
    const tabs = start.tabs.map(t => ({ gid: t.gid, include: t.looksLikeLeads, collegeName: nameOverrides[t.title] || t.title, headerRow: t.headerRow, map: t.map }));
    return { start, report: w.ok('addSheetConfirm', { copy_id: start.copy_id, tabs }) };
  };
  w.copyOf = (copyId) => gas.state.spreadsheets[copyId];
  return w;
}
module.exports = { makeWorld, PEOPLE, NOW, email, J, messyTab };
