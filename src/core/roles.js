/**
 * roles.js — role from roll number, and the permission table.
 * Plain functions only (no Google services) so they run in Apps Script and in Node tests.
 *
 * Rule: academic start year = current year if month >= cutover month (July), else previous year.
 * years = academicStartYear - (2000 + batch).  0 = volunteer, 1 = AH, 2 = head, 3 = mentor.
 */

var ROLE_BY_YEARS = ['volunteer', 'ah', 'head', 'mentor'];
var ROLE_RANK = { volunteer: 0, ah: 1, head: 2, mentor: 3 };

/** Parse an IIT Jodhpur style roll such as b25ee1023. Returns null if it does not look like one. */
function parseRoll(roll) {
  var m = /^([a-z])(\d{2})([a-z]{2,5})(\d{2,5})$/.exec(String(roll || '').trim().toLowerCase());
  if (!m) return null;
  return { prefix: m[1], batch: parseInt(m[2], 10), branch: m[3], serial: m[4], roll: m[0] };
}

/** Year the current academic year started (July cutover by default). `now` is a Date in UTC; shifted to IST. */
function academicStartYear(now, cutoverMonth) {
  var cut = cutoverMonth || 7;
  var ist = new Date(now.getTime() + 330 * 60000);
  var y = ist.getUTCFullYear();
  var month = ist.getUTCMonth() + 1;
  return month >= cut ? y : y - 1;
}

/**
 * What role does this roll number allow?
 * Returns { eligible, role, years, reason }.
 * Only B.Tech rolls (prefix b) map to roles; everything else needs an admin exception.
 */
function roleFromRoll(roll, now, cutoverMonth) {
  var p = parseRoll(roll);
  if (!p) return { eligible: false, role: null, years: null, reason: 'unrecognised_roll' };
  if (p.prefix !== 'b') return { eligible: false, role: null, years: null, reason: 'not_btech' };
  var years = academicStartYear(now, cutoverMonth) - (2000 + p.batch);
  if (years < 0) return { eligible: false, role: null, years: years, reason: 'not_yet_admitted' };
  if (years > 3) return { eligible: false, role: null, years: years, reason: 'graduated' };
  return { eligible: true, role: ROLE_BY_YEARS[years], years: years, reason: 'ok' };
}

/** The batch label each role has right now, for the registration help text (e.g. {volunteer:'B26', ...}). */
function batchTable(now, cutoverMonth) {
  var start = academicStartYear(now, cutoverMonth);
  var out = {};
  for (var i = 0; i < ROLE_BY_YEARS.length; i++) {
    var b = start - i - 2000;
    out[ROLE_BY_YEARS[i]] = 'B' + (b < 10 ? '0' + b : b);
  }
  return out;
}

/** Permission table. Admin is a flag on top of a role, handled by the caller. */
var PERMISSIONS = {
  volunteer: ['viewOwnLeads', 'updateOwnLead', 'addOwnLeave', 'viewOwnCalendar'],
  ah: ['viewOwnLeads', 'updateOwnLead', 'addOwnLeave', 'viewOwnCalendar',
       'addVolunteer', 'removeVolunteer', 'assignToVolunteer', 'reassign',
       'viewTeamDashboard', 'viewTeamCalendar', 'addTeamLeave', 'viewPriorities',
       'ahReport', 'approveVolunteer'],
  head: ['viewOwnLeads', 'addOwnLeave', 'viewOwnCalendar',
         'assignToAH', 'undoAssignment', 'approveAH', 'addSheet', 'viewAllDashboards',
         'viewCalendarSummary', 'viewTeamCalendar', 'viewPriorities', 'setPriorities',
         'ahReport', 'viewAllReports', 'addTeamLeave'],
  mentor: ['viewOwnCalendar', 'viewAllDashboards', 'viewCalendarSummary', 'viewTeamCalendar',
           'viewPriorities', 'viewAllReports']
};
var ADMIN_PERMISSIONS = ['grantException', 'approveAnyone', 'manageSettings', 'addSheet', 'undoAssignment'];

function can(role, isAdmin, action) {
  var list = PERMISSIONS[role] || [];
  if (list.indexOf(action) >= 0) return true;
  return !!isAdmin && ADMIN_PERMISSIONS.indexOf(action) >= 0;
}
