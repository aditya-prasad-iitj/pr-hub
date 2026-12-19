/**
 * blocks.js — contiguous block selection, preview, apply, undo, release and reassign.
 * A lead is { seq, leadId, status, ahRoll, volRoll, updatedAt, ... }. Functions never mutate their input.
 *
 * Levels:
 *   head_to_ah         eligible leads have no AH yet
 *   ah_to_volunteer    eligible leads belong to this AH and have no volunteer yet
 */

function isEligible(lead, level, assignerRoll) {
  if (level === 'head_to_ah') return !lead.ahRoll;
  if (level === 'ah_to_volunteer') return lead.ahRoll === assignerRoll && !lead.volRoll;
  return false;
}

/** Runs of consecutive seq numbers among eligible leads: [{from, to, length}] in seq order. */
function eligibleRuns(leads, level, assignerRoll) {
  var seqs = leads.filter(function (l) { return isEligible(l, level, assignerRoll); })
    .map(function (l) { return l.seq; }).sort(function (a, b) { return a - b; });
  var runs = [], start = null, prev = null;
  for (var i = 0; i < seqs.length; i++) {
    if (start === null) { start = prev = seqs[i]; continue; }
    if (seqs[i] === prev + 1) { prev = seqs[i]; continue; }
    runs.push({ from: start, to: prev, length: prev - start + 1 });
    start = prev = seqs[i];
  }
  if (start !== null) runs.push({ from: start, to: prev, length: prev - start + 1 });
  return runs;
}

/**
 * Preview a block of `count` leads. Takes the first run that is long enough.
 * If no run is long enough: ok=false with the longest run, unless allowPartial, which takes the longest run whole.
 */
function previewBlock(leads, level, assignerRoll, count, allowPartial) {
  var n = Math.floor(Number(count));
  if (!(n >= 1)) return { ok: false, reason: 'bad_count' };
  var runs = eligibleRuns(leads, level, assignerRoll);
  var remaining = runs.reduce(function (s, r) { return s + r.length; }, 0);
  if (!runs.length) return { ok: false, reason: 'none_left', remaining: 0, requested: n };
  for (var i = 0; i < runs.length; i++) {
    if (runs[i].length >= n) {
      return { ok: true, from: runs[i].from, to: runs[i].from + n - 1, count: n, requested: n, short: false, remaining: remaining };
    }
  }
  var longest = runs.slice().sort(function (a, b) { return b.length - a.length || a.from - b.from; })[0];
  if (allowPartial) {
    return { ok: true, from: longest.from, to: longest.to, count: longest.length, requested: n, short: true, remaining: remaining };
  }
  return { ok: false, reason: 'no_run_long_enough', requested: n, remaining: remaining, longestRun: longest.length };
}

/** Check that every lead in [from, to] is still eligible (used at confirm time, under the lock). */
function blockStillValid(leads, level, assignerRoll, from, to) {
  var bySeq = {};
  leads.forEach(function (l) { bySeq[l.seq] = l; });
  for (var s = from; s <= to; s++) {
    if (!bySeq[s] || !isEligible(bySeq[s], level, assignerRoll)) return false;
  }
  return true;
}

function applyBlock(leads, level, assignerRoll, assigneeRoll, from, to, nowIso) {
  return leads.map(function (l) {
    if (l.seq < from || l.seq > to) return l;
    var c = Object.assign({}, l, { updatedAt: nowIso });
    if (level === 'head_to_ah') c.ahRoll = assigneeRoll;
    else c.volRoll = assigneeRoll;
    return c;
  });
}

/**
 * Undo an assignment. Leads that have since been called (have a status) stay where they are and are reported in `kept`.
 */
function undoBlock(leads, level, assigneeRoll, from, to, nowIso) {
  var kept = 0, cleared = 0;
  var out = leads.map(function (l) {
    if (l.seq < from || l.seq > to) return l;
    var holder = level === 'head_to_ah' ? l.ahRoll : l.volRoll;
    if (holder !== assigneeRoll) return l;
    if (l.status) { kept++; return l; }
    cleared++;
    var c = Object.assign({}, l, { updatedAt: nowIso });
    if (level === 'head_to_ah') { c.ahRoll = ''; c.volRoll = ''; } else { c.volRoll = ''; }
    return c;
  });
  return { leads: out, cleared: cleared, kept: kept };
}

/**
 * A volunteer is removed: their uncalled leads go back to the college's unassigned pool
 * (both AH and volunteer cleared). Called leads keep their record.
 */
function releaseVolunteer(leads, volRoll, nowIso) {
  var released = 0, kept = 0;
  var out = leads.map(function (l) {
    if (l.volRoll !== volRoll) return l;
    if (l.status) { kept++; return l; }
    released++;
    return Object.assign({}, l, { volRoll: '', ahRoll: '', updatedAt: nowIso });
  });
  return { leads: out, released: released, kept: kept };
}

/** AH moves a volunteer's uncalled leads to another volunteer (e.g. when on leave). */
function reassignUncalled(leads, ahRoll, fromVol, toVol, nowIso, limit) {
  var moved = 0;
  var out = leads.map(function (l) {
    if (l.ahRoll !== ahRoll || l.volRoll !== fromVol || l.status) return l;
    if (limit && moved >= limit) return l;
    moved++;
    return Object.assign({}, l, { volRoll: toVol, updatedAt: nowIso });
  });
  return { leads: out, moved: moved };
}
