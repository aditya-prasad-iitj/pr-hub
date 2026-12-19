/* calendar and leave, daily report */
var CAL_LABEL = { called: 'Called', nocalls: 'No calls', leave: 'On leave', future: 'Upcoming', noblock: 'No block yet' };

function calCellHtml(s) {
  var t = s.state === 'leave' ? ' title="' + esc(s.title || 'Leave') + '"' : '';
  return '<td><span class="cd ' + s.state + (s.day === S.view.cal.today ? ' today' : '') + '"' + t + ' role="img" aria-label="' + esc(dayShort(s.day) + ': ' + CAL_LABEL[s.state] + (s.state === 'called' ? ' (' + s.calls + ')' : '')) + '">' + (s.state === 'called' ? s.calls : (s.state === 'leave' ? 'L' : '')) + '</span></td>';
}

function calLegend() {
  return '<div class="legend small">' + ['called', 'nocalls', 'leave', 'future', 'noblock'].map(function (k) { return '<span><i class="key ' + k + '"></i>' + CAL_LABEL[k] + '</span>'; }).join('') + '</div>';
}

VIEWS.cal = function () {
  var c = S.view.cal, me = S.me, out = '';
  var nav = '<div class="row" style="gap:6px"><button class="btn small" data-act="month" data-n="-1" aria-label="Previous month">&larr;</button><b style="min-width:92px;text-align:center">' + esc(monthLabel(c.month)) + '</b><button class="btn small" data-act="month" data-n="1" aria-label="Next month">&rarr;</button></div>';
  if (c.scope === 'summary') {
    out += pageHead('Team calendars', 'Each day shows how many people in the team called, and how many were on leave.', nav) + '<div class="card">';
    out += c.summaries.map(function (a) {
      return '<div style="padding:20px 0;border-bottom:1px solid var(--rule)"><div class="row between" style="margin-bottom:8px"><h3>' + esc(a.name) + ' <span class="muted small" style="font-weight:400">' + a.members + ' people</span></h3><button class="btn small" data-act="calAh" data-roll="' + esc(a.roll) + '">Open team</button></div><div class="table-scroll"><table class="cal"><tr>' + c.days.map(function (d) { return '<th>' + weekday(d) + '<br>' + (+d.slice(8)) + '</th>'; }).join('') + '</tr><tr>' +
        a.summary.map(function (s) { return '<td><span class="cd ' + (s.called ? 'called' : 'nocalls') + '" title="' + s.called + ' called, ' + s.onLeave + ' on leave">' + (s.called || '') + '</span>' + (s.onLeave ? '<div class="tiny muted">' + s.onLeave + 'L</div>' : '') + '</td>'; }).join('') + '</tr></table></div></div>';
    }).join('') + calLegend() + '</div>';
    return out;
  }
  out += pageHead(c.scope === 'team' ? 'Team calendar' : 'My calendar', c.scope === 'team' ? 'Who called on which day, and who was on leave.' : 'Days you called, and your leave.', (S.view.calAh ? '<button class="btn small" data-act="calAh" data-roll="">&larr; All teams</button>' : '') + nav) + '<div class="card">' +
    '<div class="table-scroll"><table class="cal"><tr><th class="name">&nbsp;</th>' + c.days.map(function (d) { return '<th class="' + (d === c.today ? 'today' : '') + '">' + weekday(d) + '<br>' + (+d.slice(8)) + '</th>'; }).join('') + '</tr>' +
    c.rows.map(function (r) { return '<tr><th class="name">' + esc(r.name) + (r.kind === 'AH' ? ' <span class="tiny muted">AH</span>' : '') + '</th>' + r.days.map(calCellHtml).join('') + '</tr>'; }).join('') + '</table></div>' + calLegend() + '</div>';
  var canTeam = me.role === 'ah' || me.role === 'head';
  if (me.role !== 'mentor') {
    out += '<div class="grid two"><div class="card"><h2>Add leave</h2><p class="muted small">One day or a range. Pick the same date twice for a single day.</p>' +
      (canTeam && S.view.team ? '<div class="field"><label for="lv-who">For</label><select id="lv-who"><option value="">Me</option>' + (S.view.team.team || []).map(function (t) { return '<option value="' + esc(t.roll) + '">' + esc(t.name) + '</option>'; }).join('') + '</select></div>' : '') +
      '<div class="grid"><div class="field"><label for="lv-s">From</label><input type="date" id="lv-s" value="' + esc(c.today) + '"></div><div class="field"><label for="lv-e">To</label><input type="date" id="lv-e" value="' + esc(c.today) + '"></div></div>' +
      '<div class="field"><label for="lv-t">Short title (required)</label><input id="lv-t" type="text" maxlength="40" placeholder="e.g. Exams, Home visit"></div>' +
      '<div class="field"><label for="lv-d">Details (optional)</label><textarea id="lv-d" maxlength="500"></textarea></div>' +
      '<button class="btn primary" data-act="addLeave">Add leave</button></div>';
    
    var ml = S.view.myLeave || [];
    out += '<div class="card"><h2>My upcoming leave</h2>' + (ml.length ? '' : '<p class="muted">None planned.</p>') + ml.map(function (l) {
      return '<div class="row between" style="padding:14px 0;border-top:1px solid var(--rule)"><span><b>' + esc(l.title) + '</b><div class="small muted">' + esc(dayShort(l.start)) + (l.end !== l.start ? ' to ' + esc(dayShort(l.end)) : '') + (l.description ? ' &middot; ' + esc(l.description) : '') + '</div></span><button class="btn small danger" data-act="cancelLeave" data-id="' + esc(l.leaveId) + '">Cancel</button></div>';
    }).join('') + '</div></div>';
  }
  return out;
};
ACT.month = function (el) { S.view.month = shiftMonth(S.view.month, +el.dataset.n); loadTab(true); };
ACT.calAh = function (el) { S.view.calAh = el.dataset.roll || null; loadTab(true); };
ACT.addLeave = function (el) {
  var a = { start: val('lv-s'), end: val('lv-e'), title: val('lv-t'), description: val('lv-d') };
  if (val('lv-who')) a.roll = val('lv-who');
  run(el, 'addLeave', a).then(function (r) { if (r) { toast(r.merged ? 'Leave added (joined with nearby leave).' : 'Leave added.'); loadTab(true); } });
};
ACT.cancelLeave = function (el) { run(el, 'cancelLeave', { leaveId: el.dataset.id }, 'Leave cancelled.').then(function (r) { if (r) loadTab(true); }); };

/* ---------- report ---------- */
function trendHtml(tr) {
  var max = Math.max.apply(null, tr.map(function (t) { return t.total; }).concat([1]));
  return '<div class="trend" role="img" aria-label="Calls in the last 7 days">' + tr.map(function (t) {
    var h = Math.round((t.total / max) * 100);
    return '<div><div class="num tiny">' + t.total + '</div><div class="col" style="height:' + Math.max(h, 3) + '%" title="' + t.total + ' calls">' + [['green', t.green], ['blue', t.blue], ['yellow', t.yellow], ['red', t.red]].map(function (x) { return '<span style="flex:' + x[1] + ';background:var(--' + x[0] + '-fill)"></span>'; }).join('') + '</div><div>' + (+t.day.slice(8)) + '</div></div>';
  }).join('') + '</div>';
}

VIEWS.report = function () {
  var d = S.view.report, r = d.report, day = S.view.day || S.who.today;
  var acts = '';
  if (S.me.role !== 'ah') {
    var ahs = S.view.ahList || [];
    acts += '<label class="visually-hidden" for="rp-ah">AH</label><select id="rp-ah" data-act="reportAh" style="width:auto"><option value="all"' + (!S.view.reportAh || S.view.reportAh === 'all' ? ' selected' : '') + '>All AHs</option>' + ahs.map(function (a) { return '<option value="' + esc(a.roll) + '"' + (S.view.reportAh === a.roll ? ' selected' : '') + '>' + esc(a.name) + '</option>'; }).join('') + '</select>';
  }
  acts += '<input type="date" id="rp-day" style="width:auto" value="' + esc(day) + '" max="' + esc(S.who.today) + '" data-act="reportDay" aria-label="Report date">';
  var t = r.totals;
  var out = pageHead('Daily report', dayLong(day) + (d.finalized ? ' &middot; finalized ' + esc(ago(d.finalized.at)) : ' &middot; not finalized yet'), acts);
  out += figs([['Calls', String(t.total), r.rows.length + ' people'], ['Interested', String(t.green), '', true], ['Follow up', String(t.blue), ''], ['Not interested', String(t.red), ''], ['Conversion', Math.round(r.conversion * 100) + '<small>%</small>', 'interested / calls']]);
  out += '<div class="grid two"><div class="card"><h2>Last 7 days</h2>' + trendHtml(d.trend) + '</div>';
  out += '<div class="card"><h2>WhatsApp text</h2><pre class="report" id="rp-text">' + esc(r.text) + '</pre><div class="row"><button class="btn primary" data-act="copyReport">Copy text</button>' +
    (d.canFinalize ? (d.finalized ? '<span class="pill">Finalized ' + esc(ago(d.finalized.at)) + '</span>' : '<button class="btn" data-act="finalize">Finalize and save</button>') : '') + '</div></div></div>';
  if (r.rows.length) out += '<div class="card"><h2>Who called</h2><div class="table-scroll"><table class="t"><tr><th>Name</th><th>College</th><th>Calls</th><th>Results</th></tr>' + r.rows.map(function (x) {
    return '<tr><td><b>' + esc(x.name) + '</b>' + (x.kind === 'AH' ? ' <span class="tiny muted">AH</span>' : '') + (d.onLeave.indexOf(x.person) >= 0 ? ' <span class="pill leave">leave</span>' : '') + '</td><td><span class="row" style="gap:8px;flex-wrap:nowrap">' + esc(x.college) + sheetBtn(x.sheetUrl, x.college) + '</span></td><td class="num">' + x.counts.total + ' / ' + x.assigned + '</td><td>' + countsLine(x.counts) + '</td></tr>';
  }).join('') + '</table></div></div>';
  if (d.insights && d.insights.length) out += '<div class="card"><h2>Notes</h2><ul class="notes">' + d.insights.map(function (i) { return '<li>' + esc(typeof i === 'string' ? i : i.text) + '</li>'; }).join('') + '</ul></div>';
  return out;
};
ACT.reportDay = function (el) { if (el.value) { S.view.day = el.value; loadTab(true); } };
ACT.reportAh = function (el) { S.view.reportAh = el.value; loadTab(true); };
ACT.copyReport = function () { copyText(S.view.report.report.text); };
ACT.finalize = function (el) {
  var a = { day: S.view.day || S.who.today };
  if (S.me.role !== 'ah') a.ahRoll = S.view.reportAh;
  if (S.me.role !== 'ah' && (!a.ahRoll || a.ahRoll === 'all')) { toast('Pick one AH to finalize.', true); return; }
  confirmModal('Finalize this report?', 'It is saved as the AH\'s row for ' + dayLong(a.day) + ' and added to the daily data sheet. It cannot be changed afterwards except by a Head.', 'Finalize', function (btn) {
    run(btn, 'finalizeReport', a).then(function (r) { if (r) { closeModal(); toast('Report saved.'); loadTab(true); } });
  });
};

/* ---------- delegated events ---------- */
document.addEventListener('click', function (e) {
  var el = e.target.closest ? e.target.closest('[data-act]') : null;
  if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT') return;
  if (el.dataset.scrim && e.target !== el) return;
  var f = ACT[el.dataset.act]; if (f) { e.preventDefault(); f(el); }
});
document.addEventListener('change', function (e) {
  var el = e.target; if (!el.dataset || !el.dataset.act) return;
  if (el.tagName === 'INPUT' || el.tagName === 'SELECT') { var f = ACT[el.dataset.act]; if (f) f(el); }
});
ACT.closeModal = closeModal;
ACT.yes = function (el) { var f = window.__yes; if (f) f(el); };
