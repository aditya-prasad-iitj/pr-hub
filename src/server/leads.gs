/**
 * leads.gs — reading and writing leads in the working copies.
 * Matching is always by Lead ID and by college_id, never by row number or tab title.
 * Hidden columns on each lead tab: Lead ID, Seq, AH roll, Volunteer roll, Updated at, Follow-up.
 */

var _ssCache = {};

function openCopy_(copyId) {
  if (!_ssCache[copyId]) _ssCache[copyId] = SpreadsheetApp.openById(copyId);
  return _ssCache[copyId];
}

/** Where a college comes from: the sheet's name (for "Sheet › Tab" labels) and a link that opens its tab. */
function colInfo_(col) {
  var s = rows_('Sheets').filter(function (x) { return x.copy_id === col.copy_id; })[0];
  return { source: s ? s.name : '', sheetUrl: sheetLink(col.copy_id, col.tab_gid, 0, '') };
}
function withInfo_(obj, col) { var i = colInfo_(col); obj.source = i.source; obj.sheetUrl = i.sheetUrl; return obj; }

function activeColleges_() { return rows_('Colleges').filter(function (c) { return c.status === 'active'; }); }

function collegeById_(id) {
  var c = rows_('Colleges').filter(function (x) { return x.college_id === id; })[0];
  if (!c) fail_('NO_COLLEGE', 'This college is not on the site.');
  return c;
}

function openTab_(col) {
  var ss = openCopy_(col.copy_id), sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) if (String(sheets[i].getSheetId()) === String(col.tab_gid)) return sheets[i];
  fail_('NO_TAB', 'The tab for ' + col.college_name + ' was deleted from its sheet.');
}

function leadsKey_(col) { return 'leads:' + col.college_id; }

/** Read every lead of a college. fresh=true skips the 20 second cache. */
function readLeads_(col, fresh) {
  if (!fresh) {
    var cached = cacheGetBig_(leadsKey_(col));
    if (cached) return JSON.parse(cached);
  }
  var map = JSON.parse(col.column_map), sh = openTab_(col);
  var hr = +col.header_row, last = sh.getLastRow(), out = [];
  if (last > hr) {
    var width = sh.getLastColumn();
    var vals = sh.getRange(hr + 1, 1, last - hr, width).getValues();
    for (var i = 0; i < vals.length; i++) {
      var r = vals[i], id = cellStr_(r[map._leadId]);
      if (!id) continue;
      function g(k) { return map[k] === undefined ? '' : cellStr_(r[map[k]]); }
      var st = normalizeStatus(g('status'));
      out.push({
        leadId: id, collegeId: col.college_id, seq: +cellStr_(r[map._seq]) || 0, row: hr + 1 + i,
        name: normalizeName(g('name')), contact: g('contact'), email: g('email'), position: g('position'),
        status: st === null ? '' : st, statusText: g('status'), remarks: g('remarks'),
        ahRoll: cellStr_(r[map._ah]), volRoll: cellStr_(r[map._vol]), updatedAt: cellStr_(r[map._upd]), followUp: cellStr_(r[map._follow]),
        ahName: g('ah'), volName: g('volunteer')
      });
    }
  }
  cachePutBig_(leadsKey_(col), JSON.stringify(out), CACHE_TTL_LEADS);
  return out;
}

/** Give every filled row a Lead ID and Seq. Returns how many rows were new. */
function ensureLeadIds_(col) {
  var map = JSON.parse(col.column_map), sh = openTab_(col), hr = +col.header_row, last = sh.getLastRow();
  if (last <= hr) return 0;
  var n = last - hr, width = sh.getLastColumn();
  var vals = sh.getRange(hr + 1, 1, n, width).getValues();
  var maxN = 0, maxSeq = 0, added = 0;
  vals.forEach(function (r) {
    var m = /-(\d+)$/.exec(cellStr_(r[map._leadId])); if (m) maxN = Math.max(maxN, +m[1]);
    maxSeq = Math.max(maxSeq, +cellStr_(r[map._seq]) || 0);
  });
  var block = [], changed = false;
  for (var i = 0; i < n; i++) {
    var r = vals[i];
    var cur = [r[map._leadId], r[map._seq], r[map._ah], r[map._vol], r[map._upd], r[map._follow]];
    var hasData = [map.name, map.contact].some(function (k) { return k !== undefined && cellStr_(r[k]).trim() !== ''; });
    if (hasData && !cellStr_(cur[0])) {
      maxN++; maxSeq++; added++;
      cur[0] = col.college_id + '-' + maxN;
      cur[1] = String(maxSeq);
      changed = true;
    }
    block.push(cur);
  }
  if (changed) {
    sh.getRange(hr + 1, map._leadId + 1, n, 6).setValues(block);
    cacheDel_(leadsKey_(col));
  }
  return added;
}

var PATCH_COLUMNS = { ahRoll: '_ah', volRoll: '_vol', updatedAt: '_upd', followUp: '_follow' };
var PATCH_VISIBLE = { remarks: 'remarks', ahName: 'ah', volName: 'volunteer' };

/**
 * Write a batch of lead changes with one read and one write per column.
 * patch: { leadId, ahRoll?, volRoll?, status? (code), remarks?, followUp?, updatedAt?, ahName?, volName? }
 */
function applyPatches_(col, patches) {
  if (!patches.length) return { applied: 0, missing: 0 };
  var map = JSON.parse(col.column_map), sh = openTab_(col), hr = +col.header_row, last = sh.getLastRow();
  var n = last - hr;
  if (n < 1) return { applied: 0, missing: patches.length };
  var ids = sh.getRange(hr + 1, map._leadId + 1, n, 1).getValues();
  var at = {};
  for (var i = 0; i < ids.length; i++) { var k = cellStr_(ids[i][0]); if (k) at[k] = i; }
  var byIdx = {}, minI = n, maxI = -1, missing = 0;
  patches.forEach(function (p) {
    var idx = at[p.leadId];
    if (idx === undefined) { missing++; return; }
    byIdx[idx] = Object.assign(byIdx[idx] || {}, p);
    minI = Math.min(minI, idx); maxI = Math.max(maxI, idx);
  });
  if (maxI < 0) return { applied: 0, missing: missing };
  var span = maxI - minI + 1;
  var fields = {};
  Object.keys(byIdx).forEach(function (ix) { Object.keys(byIdx[ix]).forEach(function (f) { if (f !== 'leadId') fields[f] = true; }); });

  Object.keys(fields).forEach(function (f) {
    var colIdx;
    if (f === 'status') colIdx = map.status;
    else if (PATCH_COLUMNS[f]) colIdx = map[PATCH_COLUMNS[f]];
    else if (PATCH_VISIBLE[f]) colIdx = map[PATCH_VISIBLE[f]];
    if (colIdx === undefined) return;
    var range = sh.getRange(hr + 1 + minI, colIdx + 1, span, 1);
    var cur = range.getValues();
    Object.keys(byIdx).forEach(function (ix) {
      var p = byIdx[ix];
      if (p[f] === undefined) return;
      cur[ix - minI][0] = f === 'status' ? labelFor(map, p[f]) : (PATCH_VISIBLE[f] ? safeCell_(p[f]) : p[f]);
    });
    range.setValues(cur);
  });
  cacheDel_(leadsKey_(col));
  return { applied: Object.keys(byIdx).length, missing: missing };
}

/** What a client may see of a lead. Phone numbers only for the caller's own leads or their team's. */
function leadView_(col, lead, user) {
  var p = normalizePhone(lead.contact);
  var v = publicLead(user, Object.assign({}, lead, { contact: p.display, e164: p.e164 }));
  return {
    leadId: lead.leadId, collegeId: col.college_id, college: col.college_name, seq: lead.seq,
    name: lead.name, contact: v.contact === undefined ? '' : p.display, tel: v.contact === undefined ? '' : p.e164,
    phoneValid: p.valid, email: v.email === undefined ? '' : lead.email, position: lead.position,
    status: lead.status, remarks: lead.remarks, followUp: lead.followUp, ahRoll: lead.ahRoll, volRoll: lead.volRoll,
    updatedAt: lead.updatedAt
  };
}

function collegeStats_(col, leads) {
  var called = leads.filter(function (l) { return l.status; }).length;
  return withInfo_({
    id: col.college_id, name: col.college_name, total: leads.length,
    unassigned: leads.filter(function (l) { return !l.ahRoll; }).length,
    withAH: leads.filter(function (l) { return l.ahRoll; }).length,
    called: called
  }, col);
}

/**
 * Colleges for a drop down. Heads see the global unassigned pool; an AH sees the size of their own block
 * that is not yet given to a volunteer. Priority colleges come first with 1st/2nd/3rd badges.
 */
function api_listColleges(ctx, a) {
  var m = needActive_(ctx);
  if (m.role === 'volunteer') fail_('FORBIDDEN', 'Your role cannot do this.');
  var mode = a && a.mode === 'ah' ? 'ah' : 'volunteer';
  var list = activeColleges_().map(function (col) {
    var leads = readLeads_(col, false), s = collegeStats_(col, leads);
    if (m.role === 'ah') s.unassigned = leads.filter(function (l) { return l.ahRoll === m.roll && !l.volRoll; }).length;
    return s;
  });
  var pr = currentPriorities_();
  var ordered = orderColleges(list, pr, mode);
  return {
    colleges: ordered,
    defaultCollege: defaultCollege(list, pr, mode),
    priorities: pr, banner: bannerText(list, pr)
  };
}

/** Link into the sheet at a lead, or at the next uncalled lead of a volunteer. */
function api_sheetLink(ctx, a) {
  var m = needActive_(ctx);
  var col = collegeById_(String(a && a.collegeId || ''));
  var leads = readLeads_(col, false), lead = null;
  if (a && a.leadId) lead = leads.filter(function (l) { return l.leadId === a.leadId; })[0];
  else if (a && a.nextFor) {
    var target = userByRoll_(a.nextFor);
    var ok = m.roll === a.nextFor || m.role === 'head' || m.role === 'mentor' || m.isAdmin || (m.role === 'ah' && target && target.ah_roll === m.roll);
    if (!ok) fail_('FORBIDDEN', 'You cannot open this person\'s sheet position.');
    var theirs = leads.filter(function (l) { return l.volRoll === a.nextFor || (!l.volRoll && l.ahRoll === a.nextFor); });
    lead = nextUncalled(theirs) || theirs[0] || null;
  }
  if (lead && !(m.role === 'head' || m.role === 'mentor' || m.isAdmin || lead.volRoll === m.roll || lead.ahRoll === m.roll)) fail_('FORBIDDEN', 'This lead is not yours.');
  return { url: sheetLink(col.copy_id, col.tab_gid, lead ? lead.row : 0, 'A'), found: !!lead, college: col.college_name };
}
