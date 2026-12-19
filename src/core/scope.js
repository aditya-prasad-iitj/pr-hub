/**
 * scope.js — what rows each role is allowed to see.
 * Note: volunteers can open every Google Sheet today, so this is a convenience and a tidy view,
 * not secrecy, until sheet sharing is tightened.
 */

function scopeLeads(user, leads) {
  if (user.role === 'head' || user.role === 'mentor' || user.isAdmin) return leads;
  if (user.role === 'ah') return leads.filter(function (l) { return l.ahRoll === user.roll; });
  return leads.filter(function (l) { return l.volRoll === user.roll; });
}

/** A person's own calling leads: the contacts given to them as the caller.
    An AH calls only what they assign to themselves (the caller field holds their own roll). */
function ownCallingLeads(user, leads) {
  if (user.role === 'volunteer' || user.role === 'ah') return leads.filter(function (l) { return l.volRoll === user.roll; });
  return [];
}

function teamOf(ahRoll, users) {
  return users.filter(function (u) { return u.role === 'volunteer' && u.ah_roll === ahRoll && u.status === 'active'; });
}

/** Can viewer see the leave of target? Own leave, their AH, Heads and Mentors; not other volunteers. */
function canSeeLeaveOf(viewer, target) {
  if (viewer.roll === target.roll) return true;
  if (viewer.role === 'head' || viewer.role === 'mentor' || viewer.isAdmin) return true;
  if (viewer.role === 'ah' && target.ah_roll === viewer.roll) return true;
  return false;
}

/** Remove fields a role should not receive. Phone numbers go only to the person calling or the AH above them. */
function publicLead(user, lead) {
  var mine = lead.volRoll === user.roll;
  var mgr = user.role === 'ah' && lead.ahRoll === user.roll;
  var copy = Object.assign({}, lead);
  if (!(mine || mgr)) { delete copy.contact; delete copy.email; }
  return copy;
}
