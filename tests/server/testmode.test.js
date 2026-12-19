const test = require('node:test'), assert = require('node:assert');
const { makeWorld, PEOPLE: P, messyTab } = require('../helpers/world');

function boot() {
  const w = makeWorld(); w.setup(); w.registerAll();
  const src = w.makeSource([{ name: 'SRM', rows: messyTab('SRM', 120, 7, { noStatus: true }) }]);
  const { report } = w.addSheet(src);
  return { w, SRM: report.colleges[0].collegeId };
}

test('view-as is refused unless the caller is an admin and test mode is on', () => {
  const { w } = boot();
  w.as(P.head1);
  assert.equal(w.fail('myLeads', { __as: P.v1.roll }).code, 'TEST_OFF');
  w.ok('setTestMode', { on: true });
  w.as(P.ah1);
  assert.equal(w.fail('myLeads', { __as: P.v1.roll }).code, 'FORBIDDEN');
  assert.equal(w.fail('setTestMode', { on: true }).code, 'FORBIDDEN');
});

test('admin adds a demo team, views as a demo AH and volunteer, works, then removes the team', () => {
  const { w, SRM } = boot();
  w.as(P.head1); w.ok('setTestMode', { on: true });
  const r = w.ok('addDemoTeam', {}); assert.equal(r.added, 11);
  assert.equal(w.ok('addDemoTeam', {}).added, 0);
  const st = w.ok('testStatus', {}); assert.ok(st.people.some(p => p.roll === 'demo-v1'));
  // as the demo head, give a block to a demo AH
  const pv = w.ok('previewAssignment', { __as: 'demo-h1', level: 'head_to_ah', collegeId: SRM, assigneeRoll: 'demo-a1', count: 40 });
  w.ok('confirmAssignment', { __as: 'demo-h1', level: 'head_to_ah', collegeId: SRM, assigneeRoll: 'demo-a1', count: 40, from: pv.preview.from, to: pv.preview.to });
  // as the demo AH, give 10 to a demo volunteer
  const me = w.ok('whoAmI', { __as: 'demo-a1' }); assert.equal(me.user.role, 'ah'); assert.equal(me.user.isAdmin, false);
  const pv2 = w.ok('previewAssignment', { __as: 'demo-a1', level: 'ah_to_volunteer', collegeId: SRM, assigneeRoll: 'demo-v1', count: 10 });
  w.ok('confirmAssignment', { __as: 'demo-a1', level: 'ah_to_volunteer', collegeId: SRM, assigneeRoll: 'demo-v1', count: 10, from: pv2.preview.from, to: pv2.preview.to });
  // as the demo volunteer, record a call
  const leads = w.ok('myLeads', { __as: 'demo-v1' });
  assert.equal(leads.summary.assigned, 10);
  w.ok('updateLead', { __as: 'demo-v1', collegeId: SRM, leadId: leads.blocks[0].leads[0].leadId, status: 'interested' });
  const log = w.hubRows('Log').filter(l => l.action === 'status');
  assert.equal(log[log.length - 1].source, 'test:' + P.head1.roll);
  // the AH dashboard sees it
  const dash = w.ok('dashboardData', { __as: 'demo-a1' });
  assert.equal(dash.people.find(p => p.roll === 'demo-v1').totals.green, 1);
  // remove: uncalled leads go back, the recorded call stays
  const rm = w.ok('removeDemoTeam', {});
  assert.equal(rm.removed, 11); assert.equal(rm.released, 39);
  const ov = w.ok('dashboardData', {});
  assert.equal(ov.totals.called, 1);
  assert.equal(ov.totals.unassigned, 119);
  assert.equal(w.fail('myLeads', { __as: 'demo-v1' }).code, 'NOT_FOUND');
  assert.equal(w.ok('addDemoTeam', {}).added, 11);
});

test('an admin who is an AH gets two demo volunteers on their own team', () => {
  const { w } = boot();
  w.as(P.head1); w.ok('setTestMode', { on: true });
  w.gas.state.email = P.ah1.roll + '@iitj.ac.in';
  w.ctx.setSetting_('admin_rolls', P.head1.roll + ',' + P.ah1.roll); w.ctx.resetRuntime_();
  w.ok('addDemoTeam', {});
  const team = w.ok('myTeam', {});
  assert.ok(team.team.some(t => t.roll === 'demo-v6') && team.team.some(t => t.roll === 'demo-v7'));
});
