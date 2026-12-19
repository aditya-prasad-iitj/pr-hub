/**
 * auth.gs — who is calling, registration, approval, and AHs adding or removing volunteers.
 * Every API call starts with getCaller_(): the signed-in email decides the roll number and the role.
 */

function getCaller_() {
  var email = '';
  if (_tokenEmail !== null) email = _tokenEmail;            // the hosted site: checked Google sign-in
  else { try { email = Session.getActiveUser().getEmail(); } catch (e) { email = ''; } }
  email = String(email || '').toLowerCase();
  var S = settings_();
  var admins = adminList_();
  var domains = String(S.allowed_domains || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  var res = rollFromEmail(email, domains);
  var adminByEmail = !!email && admins.indexOf(email) >= 0;
  var roll = res.ok ? res.roll : (adminByEmail ? email.split('@')[0] : '');
  var user = null;
  if (roll) {
    var all = rows_('Users');
    user = all.filter(function (u) { return u.roll === roll; })[0] || null;
  }
  var isAdmin = adminByEmail || (!!roll && admins.indexOf(roll) >= 0);
  return { email: email, signedIn: !!email, roll: roll, rollRes: res, user: user, isAdmin: isAdmin };
}

/** The caller as a plain person object, or an error if they cannot act yet. */
function needActive_(ctx) {
  var c = ctx.caller;
  if (!c.signedIn) fail_('NOT_SIGNED_IN', 'Sign in with your IIT Jodhpur Google account to use this site.');
  if (!c.user) fail_('NOT_REGISTERED', 'Register first.');
  if (c.user.status !== 'active') fail_('NOT_ACTIVE', c.user.status === 'pending' ? 'Your registration is waiting for approval.' : 'Your account is not active.');
  return me_(c);
}

function me_(c) {
  var u = c.user;
  return { roll: u.roll, name: u.name, email: u.email, role: u.role, status: u.status, ah_roll: u.ah_roll, isAdmin: c.isAdmin };
}

function need_(ctx, action) {
  var m = needActive_(ctx);
  if (!can(m.role, m.isAdmin, action)) fail_('FORBIDDEN', 'Your role cannot do this.');
  return m;
}

function userByRoll_(roll) {
  return rows_('Users').filter(function (u) { return u.roll === roll; })[0] || null;
}

function nameOf_(roll, usersByRoll) {
  var u = usersByRoll ? usersByRoll[roll] : userByRoll_(roll);
  return u ? u.name : roll;
}

function usersMap_() {
  var m = {};
  rows_('Users').forEach(function (u) { m[u.roll] = u; });
  return m;
}

var ROLE_HELP = {
  unrecognised_roll: 'Your email does not look like a roll number.',
  not_btech: 'Only B.Tech roll numbers get a role automatically. Ask an admin for an exception.',
  not_yet_admitted: 'Your batch has not started yet.',
  graduated: 'Your batch has graduated. Ask an admin if you still help the team.'
};

/** Who am I, what can I do. Safe to call before registering. */
function appUrl_() {
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

function api_whoAmI(ctx) {
  var c = ctx.caller, S = settings_();
  var out = {
    signedIn: c.signedIn, email: c.email, roll: c.roll, registered: !!c.user,
    batchTable: batchTable(now_(), +S.cutover_month),
    poll: { ah: +S.polling_seconds_ah, volunteer: +S.polling_seconds_volunteer },
    today: today_(),
    appUrl: appUrl_()
  };
  if (!c.signedIn) { out.problem = 'NOT_SIGNED_IN'; return out; }
  if (c.user && c.isAdmin && c.user.status === 'pending') {
    // an admin who registered before being made admin should not wait for approval
    withLock_(function () { update_('Users', c.user._row, { status: 'active', approved_by: 'admin' }); });
    c.user = userByRoll_(c.roll);
  }
  if (c.user) {
    out.user = me_(c);
    out.permissions = (PERMISSIONS[c.user.role] || []).concat(c.isAdmin ? ADMIN_PERMISSIONS : []);
    return out;
  }
  if (!c.roll) { out.problem = c.rollRes.reason; out.message = c.rollRes.reason === 'wrong_domain' ? 'Sign in with your @iitj.ac.in account.' : 'Your email does not look like a roll number.'; return out; }
  var exc = rows_('RoleExceptions').filter(function (e) { return e.roll === c.roll; })[0];
  var r = roleFromRoll(c.roll, now_(), +S.cutover_month);
  out.role = exc ? exc.role : (r.eligible ? r.role : (c.isAdmin ? 'head' : null));
  if (!out.role) { out.problem = r.reason; out.message = ROLE_HELP[r.reason] || 'You are not eligible yet.'; }
  return out;
}

function api_register(ctx, a) {
  var c = ctx.caller, S = settings_();
  if (!c.signedIn) fail_('NOT_SIGNED_IN', 'Sign in with your IIT Jodhpur Google account.');
  if (!c.roll) fail_('BAD_EMAIL', 'Your email does not look like a roll number.');
  if (c.user) fail_('ALREADY', 'You are already registered.');
  var name = normalizeName(a && a.name);
  if (name.length < 2 || name.length > 60 || /^[=+\-@]/.test(name)) fail_('BAD_NAME', 'Enter your full name.');
  var phone = normalizePhone(a && a.phone);
  if (!phone.valid) fail_('BAD_PHONE', 'Enter a valid 10 digit mobile number.');
  var exc = rows_('RoleExceptions').filter(function (e) { return e.roll === c.roll; })[0];
  var r = roleFromRoll(c.roll, now_(), +S.cutover_month);
  var role = exc ? exc.role : (r.eligible ? r.role : (c.isAdmin ? 'head' : null));
  if (!role) fail_('NOT_ELIGIBLE', ROLE_HELP[r.reason] || 'You are not eligible yet.');
  var expected = '';
  if (role === 'ah') {
    var n = Math.floor(Number(a && a.expected_volunteers));
    if (!(n >= 0 && n <= 50)) fail_('BAD_COUNT', 'Enter how many volunteers you expect to have (0 to 50).');
    expected = String(n);
  }
  var aliases = String((a && a.aliases) || '').split(',').map(normalizeName).filter(Boolean).slice(0, 5).join(', ');
  var u = {
    roll: c.roll, name: name, email: c.email, phone: phone.e164, aliases: aliases, role: role, ah_roll: '',
    status: c.isAdmin ? 'active' : 'pending', approved_by: c.isAdmin ? 'admin' : '', expected_volunteers: expected, created_at: nowIso_()
  };
  withLock_(function () {
    if (userByRoll_(c.roll)) fail_('ALREADY', 'You are already registered.');
    append_('Users', u);
    log_({ actor_roll: c.roll, action: 'register', field: 'role', new: role });
  });
  var dupes = rows_('Users').filter(function (x) { return x.roll !== c.roll && nameKey(x.name) === nameKey(name); }).length;
  return { registered: true, status: u.status, role: role, sameNameCount: dupes };
}

/** People waiting for approval, as far as the caller may act on them. */
function api_listPending(ctx) {
  var m = needActive_(ctx);
  var out = rows_('Users').filter(function (u) { return u.status === 'pending'; }).filter(function (u) {
    if (m.isAdmin) return true;
    if (m.role === 'head') return u.role === 'ah';
    if (m.role === 'ah') return u.role === 'volunteer' && !u.ah_roll;
    return false;
  }).map(function (u) { return { roll: u.roll, name: u.name, role: u.role, expected_volunteers: u.expected_volunteers, created_at: u.created_at }; });
  return { pending: out };
}

/** Heads approve AHs. Admins approve anyone. Volunteers become active when an AH adds them. */
function api_approveUser(ctx, a) {
  var m = needActive_(ctx);
  var u = userByRoll_(String(a && a.roll || ''));
  if (!u) fail_('NOT_FOUND', 'No such person.');
  var ok = m.isAdmin || (m.role === 'head' && u.role === 'ah');
  if (!ok) fail_('FORBIDDEN', 'You cannot approve this person.');
  var approve = !(a && a.approve === false);
  withLock_(function () {
    update_('Users', userByRoll_(u.roll)._row, { status: approve ? 'active' : 'removed', approved_by: m.roll });
    log_({ actor_roll: m.roll, action: approve ? 'approve' : 'reject', field: 'status', lead_id: '', new: u.roll });
  });
  return { roll: u.roll, status: approve ? 'active' : 'removed' };
}

/** @roll or name search among people the caller may pick. */
function api_searchPeople(ctx, a) {
  var m = needActive_(ctx);
  var wantRoles = (a && a.roles) || ['volunteer'];
  var users = rows_('Users');
  var opts = { roles: wantRoles, statuses: (a && a.statuses) || ['active', 'pending'], limit: 8 };
  if (a && a.forAdding && m.role === 'ah') { opts.roles = ['volunteer']; opts.noAh = true; }
  if (m.role === 'volunteer') fail_('FORBIDDEN', 'Your role cannot search people.');
  return { people: searchPeople(users, String((a && a.q) || ''), opts) };
}

function api_addVolunteer(ctx, a) {
  var m = need_(ctx, 'addVolunteer');
  return withLock_(function () {
    var v = userByRoll_(String(a && a.roll || ''));
    if (!v || v.role !== 'volunteer') fail_('NOT_FOUND', 'Pick a registered volunteer.');
    if (v.status === 'removed') fail_('NOT_ACTIVE', 'This account was removed.');
    if (v.ah_roll && v.ah_roll !== m.roll) fail_('TAKEN', 'This volunteer already belongs to another AH.');
    update_('Users', v._row, { ah_roll: m.roll, status: 'active', approved_by: m.roll });
    log_({ actor_roll: m.roll, action: 'add_volunteer', field: 'ah_roll', new: v.roll });
    return { roll: v.roll, name: v.name };
  });
}

/** Removing a volunteer returns their uncalled leads to each college's unassigned pool. */
function api_removeVolunteer(ctx, a) {
  var m = need_(ctx, 'removeVolunteer');
  return withLock_(function () {
    var v = userByRoll_(String(a && a.roll || ''));
    if (!v || v.ah_roll !== m.roll) fail_('NOT_FOUND', 'This volunteer is not on your team.');
    var released = 0, kept = 0;
    activeColleges_().forEach(function (col) {
      var leads = readLeads_(col, true);
      var r = releaseVolunteer(leads, v.roll, nowIso_());
      if (!r.released) { kept += r.kept; return; }
      var patches = [];
      leads.forEach(function (l, i) {
        var n = r.leads[i];
        if (n.volRoll !== l.volRoll || n.ahRoll !== l.ahRoll) patches.push({ leadId: l.leadId, volRoll: n.volRoll, ahRoll: n.ahRoll, volName: '', ahName: '', updatedAt: n.updatedAt });
      });
      applyPatches_(col, patches);
      released += r.released; kept += r.kept;
      log_({ actor_roll: m.roll, action: 'release', college_id: col.college_id, field: 'volRoll', old: v.roll, new: '' });
    });
    update_('Users', v._row, { ah_roll: '', status: 'pending' });
    log_({ actor_roll: m.roll, action: 'remove_volunteer', field: 'ah_roll', old: m.roll, new: '' });
    return { roll: v.roll, released: released, kept: kept };
  });
}

function api_myTeam(ctx) {
  var m = need_(ctx, 'addVolunteer');
  var team = rows_('Users').filter(function (u) { return u.role === 'volunteer' && u.ah_roll === m.roll; })
    .map(function (u) { return { roll: u.roll, name: u.name, status: u.status }; });
  var me = userByRoll_(m.roll);
  return { team: team, expected: me ? me.expected_volunteers : '' };
}

function api_grantException(ctx, a) {
  var m = need_(ctx, 'grantException');
  var role = String(a && a.role || '');
  if (ROLE_BY_YEARS.indexOf(role) < 0) fail_('BAD_ROLE', 'Pick volunteer, ah, head or mentor.');
  var roll = String(a && a.roll || '').trim().toLowerCase();
  if (!roll) fail_('BAD_ROLL', 'Enter a roll number.');
  var reason = String(a && a.reason || '').trim().slice(0, 200);
  if (!reason) fail_('NEED_REASON', 'Write a short reason.');
  append_('RoleExceptions', { roll: roll, role: role, granted_by: m.roll, reason: reason, created_at: nowIso_() });
  log_({ actor_roll: m.roll, action: 'grant_exception', field: 'role', new: roll + ':' + role });
  return { roll: roll, role: role };
}
