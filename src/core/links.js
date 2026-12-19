/**
 * links.js — deep links into a spreadsheet by sheet id, tab gid and row.
 * Rows are found by Lead ID at click time, never by a stored row number.
 */

function extractSheetId(urlOrId) {
  var s = String(urlOrId || '').trim();
  var m = /\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/.exec(s);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : '';
}

function extractGid(url) {
  var m = /[#&?]gid=(\d+)/.exec(String(url || ''));
  return m ? m[1] : '';
}

function sheetLink(sheetId, gid, row, col) {
  var url = 'https://docs.google.com/spreadsheets/d/' + sheetId + '/edit#gid=' + gid;
  if (row) url += '&range=' + (col || 'A') + row;
  return url;
}

/** Row number (1-based) of a lead id in a list of ids that starts at `firstRow`; 0 if absent. */
function rowOfLeadId(idColumn, leadId, firstRow) {
  var i = idColumn.indexOf(leadId);
  return i < 0 ? 0 : i + firstRow;
}
