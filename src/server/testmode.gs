/* Test mode: lets an admin try every role without other people's accounts.
   - Demo people have rolls starting with "demo-". They cannot sign in; an admin views the site as them.
   - "View as" works only for admins and only while the test_mode setting is "on".
   - Everything done while viewing as someone is logged with source "test:<admin roll>". */

var DEMO_PREFIX = 'demo-';
var DEMO_PEOPLE = [
  { roll: 'demo-h1', name: 'Demo Head', role: 'head' },
  { roll: 'demo-a1', name: 'Demo AH One', role: 'ah', expected: 3 },
  { roll: 'demo-a2', name: 'Demo AH Two', role: 'ah', expected: 2 },
  { roll: 'demo-v1', name: 'Demo Volunteer One', role: 'volunteer', ah: 'demo-a1' },
  { roll: 'demo-v2', name: 'Demo Volunteer Two', role: 'volunteer', ah: 'demo-a1' },
  { roll: 'demo-v3', name: 'Demo Volunteer Three', role: 'volunteer', ah: 'demo-a1' },
  { roll: 'demo-v4', name: 'Demo Volunteer Four', role: 'volunteer', ah: 'demo-a2' },
  { roll: 'demo-v5', name: 'Demo Volunteer Five', role: 'volunteer', ah: 'demo-a2' },
  { roll: 'demo-v6', name: 'Demo Volunteer Six', role: 'volunteer', ah: 'me' },
  { roll: 'demo-v7', name: 'Demo Volunteer Seven', role: 'volunteer', ah: 'me' },
  { roll: 'demo-m1', name: 'Demo Mentor', role: 'mentor' }
];

function testOn_() { return String(settings_().test_mode || '').toLowerCase() === 'on'; }

function needAdmin_(ctx) {
  var m = needActive_(ctx);
  if (!m.isAdmin) fail_('FORBIDDEN', 'Only admins can use test mode.');
  return m;
}

/** Swap the caller for the person being viewed. Only for admins, only in test mode. */
function actAs_(ctx, roll) {
  var real = ctx.caller;
  if (!real.isAdmin || !real.user || real.user.status !== 'active') fail_('FORBIDDEN', 'Only admins can view the site as someone else.');
  if (!testOn_()) fail_('TEST_OFF', 'Test mode is off. Turn it on in the Admin tab first.');
  if (roll === real.roll) return ctx;
  var u = userByRoll_(roll);
  if (!u || u.status !== 'active') fail_('NOT_FOUND', 'That person is not an active member.');
  _actingAdmin = real.roll;
  return { caller: { email: u.email || '', signedIn: true, roll: u.roll, rollRes: { ok: true, roll: u.roll }, user: u, isAdmin: false }, realCaller: real };
}

function api_testStatus(ctx) {
  var m = needAdmin_(ctx);
  var users = rows_('Users').filter(function (u) { return u.status === 'active'; });
  return {
    on: testOn_(),
    demoCount: users.filter(function (u) { return u.roll.indexOf(DEMO_PREFIX) === 0; }).length,
    people: users.map(function (u) { return { roll: u.roll, name: u.name, role: u.role, demo: u.roll.indexOf(DEMO_PREFIX) === 0, me: u.roll === m.roll }; })
      .sort(function (x, y) { return ['head', 'ah', 'volunteer', 'mentor'].indexOf(x.role) - ['head', 'ah', 'volunteer', 'mentor'].indexOf(y.role) || (x.name < y.name ? -1 : 1); })
  };
}

function api_setTestMode(ctx, a) {
  var m = needAdmin_(ctx);
  var on = !!(a && a.on);
  withLock_(function () { setSetting_('test_mode', on ? 'on' : 'off'); log_({ actor_roll: m.roll, action: 'test_mode', field: 'test_mode', new: on ? 'on' : 'off' }); });
  return { on: on };
}

/** Adds the demo people. Two demo volunteers join the admin's own team when the admin is an AH. */
function api_addDemoTeam(ctx) {
  var m = needAdmin_(ctx);
  if (!testOn_()) fail_('TEST_OFF', 'Turn test mode on first.');
  return withLock_(function () {
    var have = {}; rows_('Users').forEach(function (u) { have[u.roll] = u; });
    var now = nowIso_(), added = 0;
    DEMO_PEOPLE.forEach(function (p) {
      var ah = p.ah === 'me' ? (m.role === 'ah' ? m.roll : 'demo-a2') : (p.ah || '');
      if (have[p.roll]) {
        if (have[p.roll].status === 'removed') { update_('Users', have[p.roll]._row, { status: 'active', ah_roll: ah }); added++; }
        return;
      }
      append_('Users', { roll: p.roll, name: p.name, email: '', phone: '+910000000000', aliases: '', role: p.role, ah_roll: ah, status: 'active', approved_by: 'demo', expected_volunteers: p.expected ? String(p.expected) : '', created_at: now });
      added++;
    });
    log_({ actor_roll: m.roll, action: 'demo_add', field: 'users', new: String(added) });
    return { added: added, people: DEMO_PEOPLE.length };
  });
}

/** Removes the demo people. Their uncalled contacts go back to the pool; results they recorded stay. */
function api_removeDemoTeam(ctx) {
  var m = needAdmin_(ctx);
  return withLock_(function () {
    var demo = rows_('Users').filter(function (u) { return u.roll.indexOf(DEMO_PREFIX) === 0 && u.status !== 'removed'; });
    var rolls = {}; demo.forEach(function (u) { rolls[u.roll] = 1; });
    var released = 0;
    activeColleges_().forEach(function (col) {
      var leads = readLeads_(col, true), patches = [];
      leads.forEach(function (l) {
        if (l.status) return;
        var p = null;
        if (rolls[l.volRoll]) p = { leadId: l.leadId, volRoll: '', volName: '', ahRoll: rolls[l.ahRoll] ? '' : l.ahRoll, ahName: rolls[l.ahRoll] ? '' : undefined, updatedAt: nowIso_() };
        else if (rolls[l.ahRoll]) p = { leadId: l.leadId, ahRoll: '', ahName: '', updatedAt: nowIso_() };
        if (p) { Object.keys(p).forEach(function (k) { if (p[k] === undefined) delete p[k]; }); patches.push(p); }
      });
      if (patches.length) { applyPatches_(col, patches); released += patches.length; }
    });
    demo.sort(function (x, y) { return y._row - x._row; }).forEach(function (u) { update_('Users', u._row, { status: 'removed', ah_roll: '' }); });
    log_({ actor_roll: m.roll, action: 'demo_remove', field: 'users', new: String(demo.length) });
    return { removed: demo.length, released: released };
  });
}
