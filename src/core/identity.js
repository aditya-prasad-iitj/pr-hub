/**
 * identity.js — roll from the verified email, name normalisation, and @roll / name search.
 * Two identifiers per person: full name and roll number.
 * "@b25ee" searches by roll number. Plain text searches by name or alias, with no "@".
 */

function rollFromEmail(email, allowedDomains) {
  var e = String(email || '').trim().toLowerCase();
  var at = e.indexOf('@');
  if (at < 1) return { ok: false, reason: 'no_email' };
  var domain = e.slice(at + 1);
  var domains = allowedDomains && allowedDomains.length ? allowedDomains : ['iitj.ac.in'];
  if (domains.indexOf(domain) < 0) return { ok: false, reason: 'wrong_domain', domain: domain };
  var local = e.slice(0, at);
  if (!parseRoll(local)) return { ok: false, reason: 'email_not_a_roll', local: local };
  return { ok: true, roll: local };
}

function normalizeName(name) {
  return String(name || '').replace(/\s+/g, ' ').trim();
}

function nameKey(name) {
  return normalizeName(name).toLowerCase().replace(/[^a-z0-9 ]/g, '');
}

/** Split a query into { mode: 'roll'|'name', text }. */
function parseQuery(q) {
  var s = String(q || '').trim();
  if (s.charAt(0) === '@') return { mode: 'roll', text: s.slice(1).trim().toLowerCase() };
  return { mode: 'name', text: nameKey(s) };
}

/** Score a person against a query; 0 = no match. */
function matchScore(person, query) {
  if (!query.text) return 0;
  if (query.mode === 'roll') {
    var r = String(person.roll || '').toLowerCase();
    if (r === query.text) return 100;
    if (r.indexOf(query.text) === 0) return 80;
    if (r.indexOf(query.text) > 0) return 40;
    return 0;
  }
  var names = [person.name].concat(String(person.aliases || '').split(',')).map(nameKey).filter(Boolean);
  var best = 0;
  for (var i = 0; i < names.length; i++) {
    var n = names[i];
    if (n === query.text) best = Math.max(best, 100);
    else if (n.indexOf(query.text) === 0) best = Math.max(best, 80);
    else if (n.split(' ').some(function (w) { return w.indexOf(query.text) === 0; })) best = Math.max(best, 60);
    else if (n.indexOf(query.text) > 0) best = Math.max(best, 30);
  }
  return best;
}

/**
 * Search users. opts: { roles: ['volunteer'], statuses: ['active'], limit: 8, noAh: true }.
 * Returns the people with the roll shown so two people with the same name can be told apart.
 */
function searchPeople(users, queryText, opts) {
  opts = opts || {};
  var q = parseQuery(queryText);
  var out = [];
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if (opts.roles && opts.roles.indexOf(u.role) < 0) continue;
    if (opts.statuses && opts.statuses.indexOf(u.status) < 0) continue;
    if (opts.noAh && u.ah_roll) continue;
    var s = matchScore(u, q);
    if (s > 0) out.push({ roll: u.roll, name: u.name, role: u.role, ah_roll: u.ah_roll || '', status: u.status, score: s });
  }
  out.sort(function (a, b) { return b.score - a.score || a.name.localeCompare(b.name); });
  return out.slice(0, opts.limit || 8);
}
