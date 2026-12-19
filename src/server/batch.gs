/** Several read calls in one server trip: [[name, args], ...] -> [{ok, data} | {ok:false, code, error}, ...].
    The caller (and test-mode view-as) is resolved once for the whole batch. Writes are not allowed here. */
var BATCH_READS = { whoAmI: 1, myLeads: 1, dashboardData: 1, listColleges: 1, myAssignments: 1, myTeam: 1, listPending: 1, getPriorities: 1, calendarData: 1, myLeave: 1, reportData: 1, testStatus: 1, searchPeople: 1, sheetLink: 1 };
function api_batch(ctx, a) {
  var calls = (a && a.calls) || [];
  if (!Array.isArray(calls) || calls.length > 12) fail_('BAD_BATCH', 'Too many calls at once.');
  var table = apiTable_();
  return calls.map(function (c) {
    var name = c && c[0];
    if (!BATCH_READS[name]) return { ok: false, code: 'NOT_BATCHABLE', error: 'This call cannot be batched.' };
    try { return { ok: true, data: table[name](ctx, c[1] || {}) }; }
    catch (e) {
      if (e && e.appError) return { ok: false, code: e.code, error: e.message };
      console.error('batch ' + name + ' failed: ' + ((e && e.stack) || e));
      return { ok: false, code: 'SERVER', error: 'Something went wrong on our side. Please try again.' };
    }
  });
}
