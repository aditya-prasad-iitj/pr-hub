/* volunteer and "my own calling" screens (also used by AHs for their own block) */
var VIEWS = {};

var PHONE_IC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>';
var WA_IC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21l1.7-5A8.5 8.5 0 1 1 8 19.3z"/><path d="M9 9.5c.3 2.4 2.3 4.6 4.8 5.2l1.2-1.1 1.8.9-.5 1.7c-3.4.4-7.6-3.4-7.7-7.2l1.6-.6.9 1.8z"/></svg>';

/* compact status picker: a small select that wears the colour of the chosen result */
function statusSelect(l, collegeId) {
  return '<label class="visually-hidden" for="st-' + esc(l.leadId) + '">Result for ' + esc(l.name || 'contact') + '</label>' +
    '<select id="st-' + esc(l.leadId) + '" class="st' + (l.status ? ' s-' + l.status : '') + '" data-act="setStatusSel" data-college="' + esc(collegeId) + '" data-lead="' + esc(l.leadId) + '">' +
    '<option value="">Not called</option>' + STATUS_ORDER.map(function (k) { return '<option value="' + k + '"' + (l.status === k ? ' selected' : '') + '>' + esc(STATUS[k].label) + '</option>'; }).join('') + '</select>';
}
function statusChips(l, collegeId) { return statusSelect(l, collegeId); }

function leadCardHtml(l, collegeId) {
  var wa = l.tel ? 'https://wa.me/' + l.tel.replace('+', '') : '';
  var meta = [l.contact, l.position, l.email].filter(Boolean).map(esc).join(' &middot; ');
  return '<div class="lead' + (l.status ? ' done' : '') + '" id="lead-' + esc(l.leadId) + '">' +
    '<span class="seq">' + l.seq + '</span>' +
    '<div class="who-l"><b>' + esc(l.name || 'No name') + '</b><div class="meta">' + (meta || '&nbsp;') + '</div></div>' +
    '<div class="calls">' + (l.tel ? '<a class="ib call" href="tel:' + esc(l.tel) + '" aria-label="Call ' + esc(l.name) + '" title="Call ' + esc(l.contact) + '">' + PHONE_IC + '</a><a class="ib" href="' + esc(wa) + '" target="_blank" rel="noopener" aria-label="WhatsApp ' + esc(l.name) + '" title="WhatsApp">' + WA_IC + '</a>' : '<span class="err tiny">No number</span>') + '</div>' +
    '<div class="stc">' + statusSelect(l, collegeId) +
    (l.status === 'followup' ? '<input type="date" class="fu" aria-label="Follow up on" value="' + esc(l.followUp) + '" data-act="setFollow" data-college="' + esc(collegeId) + '" data-lead="' + esc(l.leadId) + '">' : '') + '</div>' +
    '<input type="text" class="rmk" id="rm-' + esc(l.leadId) + '" maxlength="500" placeholder="Add a remark" aria-label="Remark for ' + esc(l.name) + '" value="' + esc(l.remarks) + '" data-act="saveRemarkInput" data-college="' + esc(collegeId) + '" data-lead="' + esc(l.leadId) + '">' +
    '</div>';
}

VIEWS.leads = function () {
  var d = S.view.leads, isAH = S.me.role === 'ah';
  var title = isAH ? 'My calls' : 'My contacts';
  if (!d || !d.blocks.length) return pageHead(title) + '<div class="card center"><h1>No contacts yet</h1><p>When ' + (isAH ? 'a Head' : 'your AH') + ' gives you a block of contacts, it appears here, in sheet order.</p></div>';
  var s = d.summary, filter = S.view.filter || 'uncalled', limit = S.view.limit || 25;
  var left = s.assigned - s.called;
  var out = pageHead(title, left ? '<b>' + left + '</b> of your ' + s.assigned + ' contacts still to call. Work down the list in order.' : 'Every contact in your blocks has a result. Nice work.',
    '<span class="pill live" title="This page refreshes itself from the sheets every few seconds">Auto-updating</span>');
  out += figs([['Called', s.called + '<small> / ' + s.assigned + '</small>', '', false], ['Interested', String(s.green), '', true], ['Follow up', String(s.blue), ''], ['Not interested', String(s.red), ''], ['Busy', String(s.yellow), '']]);
  out += '<div class="section-h"><h2>Contacts</h2><div class="row" role="group" aria-label="Show"><button class="btn small' + (filter === 'uncalled' ? ' primary' : '') + '" data-act="filter" data-f="uncalled">Not called</button><button class="btn small' + (filter === 'all' ? ' primary' : '') + '" data-act="filter" data-f="all">All</button></div></div>';
  d.blocks.forEach(function (b) {
    var list = b.leads.filter(function (l) { return filter === 'all' || !l.status || (S.view.keep && S.view.keep[l.leadId]); });
    var nextIdx = b.leads.findIndex(function (l) { return !l.status; });
    var first = b.leads.length ? b.leads[0].seq : 0, last = b.leads.length ? b.leads[b.leads.length - 1].seq : 0;
    out += '<div class="card"><div class="row between" style="align-items:center"><div class="row" style="gap:10px"><h2>' + esc(b.college) + '</h2>' + sheetBtn(b.sheetUrl, b.college) + '</div><span class="mono small muted">#' + first + '&ndash;' + last + ' &middot; ' + b.progress.called + '/' + b.progress.assigned + ' called</span></div>' + heatHtml(b.heat, nextIdx);
    list.slice(0, limit).forEach(function (l) { out += leadCardHtml(l, b.collegeId); });
    if (list.length > limit) out += '<div style="padding-top:20px;border-top:1px solid var(--rule)"><button class="btn" data-act="more">Show ' + Math.min(25, list.length - limit) + ' more (' + (list.length - limit) + ' left)</button></div>';
    if (!list.length) out += '<p class="ok" style="padding-top:8px">Everything in this block has a result.</p>';
    out += '</div>';
  });
  return out + legendHtml();
};

VIEWS.follow = function () {
  var d = S.view.leads, today = S.who.today;
  if (!d || !d.followUps.length) return pageHead('Follow-ups') + '<div class="card center"><h1>No follow-ups</h1><p>Contacts you mark "Follow up" collect here with the date you set, oldest first.</p></div>';
  var due = d.followUps.filter(function (l) { return l.followUp && l.followUp <= today; }).length;
  var out = pageHead('Follow-ups', d.followUps.length + ' contacts to call back' + (due ? ', <b>' + due + ' due today or earlier</b>' : '') + '.');
  out += '<div class="card"><div class="table-scroll"><table class="t"><tr><th>Due</th><th>Contact</th><th>College</th><th></th><th>Result</th></tr>' + d.followUps.map(function (l) {
    var isDue = l.followUp && l.followUp <= today;
    return '<tr><td><span class="pill' + (isDue ? ' warn' : '') + '">' + (l.followUp ? esc(dayShort(l.followUp)) : 'No date') + '</span></td><td><b>' + esc(l.name) + '</b></td><td class="muted">' + esc(l.college) + '</td>' +
      '<td>' + (l.tel ? '<a class="ib call" href="tel:' + esc(l.tel) + '" aria-label="Call ' + esc(l.name) + '">' + PHONE_IC + '</a>' : '') + '</td><td style="min-width:190px">' + statusSelect(l, l.collegeId) + '</td></tr>';
  }).join('') + '</table></div></div>';
  return out;
};

function patchLocal(leadId, patch) {
  var d = S.view.leads; if (!d) return;
  d.blocks.forEach(function (b) { b.leads.forEach(function (l) { if (l.leadId === leadId) Object.assign(l, patch); }); });
  d.followUps = [];
  d.blocks.forEach(function (b) { b.leads.forEach(function (l) { if (l.status === 'followup') d.followUps.push(l); }); });
  d.followUps.sort(function (x, y) { return (x.followUp || '9999') < (y.followUp || '9999') ? -1 : 1; });
}

function applyStatus(id, college, next) {
  var cur = null; S.view.leads.blocks.forEach(function (b) { b.leads.forEach(function (l) { if (l.leadId === id) cur = l; }); });
  var before = cur ? cur.status : '';
  patchLocal(id, { status: next }); S.view.keep = S.view.keep || {}; S.view.keep[id] = 1; render();   // instant feedback, then confirm with the server
  api('updateLead', { collegeId: college, leadId: id, status: next }).then(function (r) { patchLocal(id, r.lead); render(); }, function (e) {
    patchLocal(id, { status: before }); render(); toast(e.error || 'Could not save.', true);
  });
}
ACT.setStatusSel = function (el) { applyStatus(el.dataset.lead, el.dataset.college, el.value); };
ACT.saveRemarkInput = function (el) {
  var id = el.dataset.lead;
  el.classList.add('saving');
  api('updateLead', { collegeId: el.dataset.college, leadId: id, remarks: el.value }).then(function (r) {
    patchLocal(id, r.lead); el.classList.remove('saving'); el.classList.add('saved'); setTimeout(function () { el.classList.remove('saved'); }, 1400);
  }, function (e) { el.classList.remove('saving'); toast(e.error || 'Could not save the remark.', true); });
};
ACT.setFollow = function (el) {
  api('updateLead', { collegeId: el.dataset.college, leadId: el.dataset.lead, followUp: el.value }).then(function (r) { patchLocal(el.dataset.lead, r.lead); toast('Date saved.'); }, function (e) { toast(e.error, true); });
};
ACT.saveRemarks = function (el) {
  var id = el.dataset.lead;
  run(el, 'updateLead', { collegeId: el.dataset.college, leadId: id, remarks: val('rm-' + id) }, 'Remarks saved.').then(function (r) { if (r) patchLocal(id, r.lead); });
};
ACT.filter = function (el) { S.view.filter = el.dataset.f; S.view.limit = 25; S.view.keep = {}; render(); };
ACT.more = function () { S.view.limit = (S.view.limit || 25) + 25; render(); };
