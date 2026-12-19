/**
 * priorities.js — college priorities set by Heads.
 *   volunteerCalling: ranked 1st, 2nd, 3rd — where AHs should take volunteers' blocks from.
 *   ahCalling:        2 to 3 colleges for the AH's own calling, not ranked.
 * They guide the AH; they never block an assignment.
 */

var RANK_BADGES = ['1st', '2nd', '3rd'];

function validatePriorities(p, validCollegeIds) {
  var errors = [];
  var vc = (p && p.volunteerCalling) || [];
  var ac = (p && p.ahCalling) || [];
  function dupe(list) { return list.some(function (x, i) { return list.indexOf(x) !== i; }); }
  function known(list) { return list.every(function (x) { return validCollegeIds.indexOf(x) >= 0; }); }
  if (vc.length < 1) errors.push('Pick at least a 1st college for volunteers.');
  if (vc.length > 3) errors.push('Volunteer priority has at most 3 colleges.');
  if (dupe(vc)) errors.push('A college appears twice in the volunteer priority.');
  if (!known(vc)) errors.push('Unknown college in the volunteer priority.');
  var minAh = Math.min(2, validCollegeIds.length);
  if (ac.length < minAh) errors.push('Pick at least ' + minAh + ' college(s) for AH calling.');
  if (ac.length > 3) errors.push('AH calling has at most 3 colleges.');
  if (dupe(ac)) errors.push('A college appears twice in the AH calling list.');
  if (!known(ac)) errors.push('Unknown college in the AH calling list.');
  return { ok: errors.length === 0, errors: errors };
}

/**
 * Order a list of colleges ({id, name, unassigned}) for a drop down.
 * mode 'volunteer' puts the ranked colleges first with 1st/2nd/3rd badges;
 * mode 'ah' puts the AH options first with an "AH option" badge.
 */
function orderColleges(colleges, priorities, mode) {
  var list = mode === 'ah' ? (priorities.ahCalling || []) : (priorities.volunteerCalling || []);
  var byId = {};
  colleges.forEach(function (c) { byId[c.id] = c; });
  var out = [];
  list.forEach(function (id, i) {
    var c = byId[id];
    if (!c) return;
    out.push(Object.assign({}, c, {
      badge: mode === 'ah' ? 'AH option' : RANK_BADGES[i],
      priority: true,
      noLeadsLeft: !(c.unassigned > 0)
    }));
  });
  colleges.filter(function (c) { return list.indexOf(c.id) < 0; })
    .sort(function (a, b) { return a.name.localeCompare(b.name); })
    .forEach(function (c) { out.push(Object.assign({}, c, { badge: '', priority: false, noLeadsLeft: !(c.unassigned > 0) })); });
  return out;
}

function defaultCollege(colleges, priorities, mode) {
  var ordered = orderColleges(colleges, priorities, mode);
  var first = ordered.filter(function (c) { return c.priority && !c.noLeadsLeft; })[0] || ordered[0];
  return first ? first.id : '';
}

function bannerText(colleges, priorities) {
  var byId = {};
  colleges.forEach(function (c) { byId[c.id] = c.name; });
  function nm(id) { return byId[id] || 'Unknown'; }
  var vol = (priorities.volunteerCalling || []).map(function (id, i) { return RANK_BADGES[i] + ' ' + nm(id); }).join(', ');
  var ah = (priorities.ahCalling || []).map(nm).join(' or ');
  return { volunteer: vol, ah: ah };
}

/** Is a college outside the Heads' lists (to show the soft "not on the Heads' list" note)? */
function offList(collegeId, priorities, mode) {
  var list = mode === 'ah' ? priorities.ahCalling : priorities.volunteerCalling;
  return (list || []).length > 0 && list.indexOf(collegeId) < 0;
}
