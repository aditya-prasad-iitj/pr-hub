/**
 * clean.js — phone, status and header normalisation for messy calling sheets.
 */

var STATUS_LABELS = {
  busy: 'Busy/not answering',
  followup: 'Follow up',
  interested: 'Interested',
  not_interested: 'Not interested'
};
/** Colours used everywhere: yellow busy, blue follow up, green interested, red not interested. */
var STATUS_COLORS = { busy: '#FFFF00', followup: '#00FFFF', interested: '#00FF00', not_interested: '#FF0000' };
var STATUS_LETTER = { busy: 'y', followup: 'b', interested: 'g', not_interested: 'r', '': '.' };
var STATUS_CODES = ['busy', 'followup', 'interested', 'not_interested'];

/** Map any typed status ("Intrested ", "follow-up", "not answering") to a code, or '' if blank, or null if unknown. */
function normalizeStatus(raw) {
  var s = String(raw == null ? '' : raw).toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (/^not\s*(in?t?e?r?e?s?t?|inter|intr)/.test(s) || /not\s+in/.test(s) || s === 'ni' || s === 'red') return 'not_interested';
  if (/^(in?t?e?r?e?s?t|intrest|interest)/.test(s) || s === 'green' || s === 'yes') return 'interested';
  if (/follow|call back|callback|later|blue/.test(s)) return 'followup';
  if (/busy|not answer|no answer|not respond|not pick|switched off|yellow|ringing|unreachable/.test(s)) return 'busy';
  return null;
}

function statusLabel(code) { return STATUS_LABELS[code] || ''; }

/** The words a sheet uses for each result, from its dropdown options or its existing values.
    Writing these (not our own spelling) keeps the sheet's dropdowns and colour rules working. */
function statusVocab(options) {
  var out = {}, counts = {};
  (options || []).forEach(function (o) {
    var t = String(o == null ? '' : o).trim(), code = normalizeStatus(t);
    if (!t || !code) return;
    counts[code] = counts[code] || {};
    counts[code][t] = (counts[code][t] || 0) + 1;
  });
  Object.keys(counts).forEach(function (code) {
    var best = null;
    Object.keys(counts[code]).forEach(function (t) { if (best === null || counts[code][t] > counts[code][best]) best = t; });
    out[code] = best;
  });
  return out;
}
function labelFor(map, code) { return (map && map.statusLabels && map.statusLabels[code]) || STATUS_LABELS[code] || ''; }

/**
 * Phone: accepts 9876543210, +91 98765 43210, 09876543210, 91-9876543210, and numbers pasted as 9.87654321E9.
 * Returns { valid, e164, display, last3 }.
 */
function normalizePhone(raw) {
  var s = String(raw == null ? '' : raw).trim();
  if (/^\d+(\.\d+)?e\+?\d+$/i.test(s)) s = String(Math.round(Number(s)));
  var d = s.replace(/[^\d]/g, '');
  if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
  else if (d.length === 11 && d.charAt(0) === '0') d = d.slice(1);
  else if (d.length === 13 && d.indexOf('091') === 0) d = d.slice(3);
  if (d.length !== 10 || !/^[6-9]/.test(d)) return { valid: false, e164: '', display: s, last3: '' };
  return { valid: true, e164: '+91' + d, display: '+91 ' + d.slice(0, 5) + ' ' + d.slice(5), last3: d.slice(-3) };
}

/** Mask for samples and logs: +91 XXXXX XX123 */
function maskPhone(raw) {
  var p = normalizePhone(raw);
  return p.valid ? '+91 XXXXX XX' + p.last3 : '';
}

/** Header aliases (lowercase, punctuation stripped, matched by stem so typos like "Remakrs" still hit). */
var HEADER_ALIASES = {
  name: ['name', 'full name', 'contact name', 'person'],
  contact: ['contact', 'phone', 'mobile', 'number', 'contact no', 'phone number', 'whatsapp'],
  email: ['email', 'mail', 'email id', 'e mail'],
  college: ['college', 'institute', 'university', 'organisation', 'organization'],
  position: ['position', 'role', 'designation', 'por'],
  status: ['status', 'response', 'call status'],
  remarks: ['remarks', 'remark', 'comment', 'comments', 'notes', 'note'],
  volunteer: ['volunteer', 'volunteers', 'caller'],
  ah: ['ah', 'a h', 'assistant head', 'assigned ah']
};

function headerKey(h) { return String(h || '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim(); }

function editDistanceLE1(a, b) {
  // true if a and b differ by at most one insertion, deletion, substitution or adjacent swap
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    var diff = [];
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) diff.push(i);
    if (diff.length === 1) return true;
    return diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]];
  }
  var longer = a.length > b.length ? a : b, shorter = a.length > b.length ? b : a;
  for (var j = 0; j < longer.length; j++) {
    if (longer.slice(0, j) + longer.slice(j + 1) === shorter) return true;
  }
  return false;
}

/** Detect which column holds what. Returns { map: {field: colIndex(0-based)}, unmapped: [header...] }. */
function detectHeaderMap(headerRow) {
  var map = {}, unmapped = [];
  for (var c = 0; c < headerRow.length; c++) {
    var k = headerKey(headerRow[c]);
    if (!k) continue;
    var hit = null;
    for (var f in HEADER_ALIASES) {
      if (map[f] !== undefined) continue;
      var al = HEADER_ALIASES[f];
      for (var a = 0; a < al.length; a++) {
        if (k === al[a] || (k.length > 3 && editDistanceLE1(k, al[a]))) { hit = f; break; }
      }
      if (hit) break;
    }
    if (hit) map[hit] = c; else unmapped.push(String(headerRow[c]));
  }
  return { map: map, unmapped: unmapped };
}

/** Find the header row within the first rows of a tab (the row with the most recognised headers). */
function guessHeaderRow(rows) {
  var best = 0, bestScore = -1;
  for (var r = 0; r < Math.min(rows.length, 8); r++) {
    var score = Object.keys(detectHeaderMap(rows[r]).map).length;
    if (score > bestScore) { bestScore = score; best = r; }
  }
  return { index: best, score: bestScore };
}

/** Verification report for a tab's data rows, used by the import wizard. No raw numbers are returned. */
function verifyRows(dataRows, map) {
  var res = { rows: 0, blankRows: 0, badPhones: 0, duplicatePhones: 0, unknownStatuses: 0, missingName: 0 };
  var seen = {};
  for (var i = 0; i < dataRows.length; i++) {
    var r = dataRows[i];
    var phoneRaw = map.contact !== undefined ? r[map.contact] : '';
    var nameRaw = map.name !== undefined ? r[map.name] : '';
    if (String(phoneRaw).trim() === '' && String(nameRaw).trim() === '') { res.blankRows++; continue; }
    res.rows++;
    if (String(nameRaw).trim() === '') res.missingName++;
    var p = normalizePhone(phoneRaw);
    if (!p.valid) res.badPhones++;
    else if (seen[p.e164]) res.duplicatePhones++;
    else seen[p.e164] = true;
    if (map.status !== undefined && normalizeStatus(r[map.status]) === null) res.unknownStatuses++;
  }
  return res;
}
