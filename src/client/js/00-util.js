/* util: escaping, formatting, tiny UI helpers. Every piece of text from the server goes through esc(). */
var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var STATUS = {
  busy: { label: 'Busy / not answering', short: 'Busy', cls: 'y', letter: 'y' },
  followup: { label: 'Follow up', short: 'Follow up', cls: 'b', letter: 'b' },
  interested: { label: 'Interested', short: 'Interested', cls: 'g', letter: 'g' },
  not_interested: { label: 'Not interested', short: 'Not interested', cls: 'r', letter: 'r' }
};
var STATUS_ORDER = ['interested', 'followup', 'busy', 'not_interested'];

function esc(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function $(id) { return document.getElementById(id); }
function val(id) { var e = $(id); return e ? e.value : ''; }
function dayShort(d) { if (!d) return ''; var p = d.split('-'); return +p[2] + ' ' + MONTHS[+p[1] - 1]; }
function dayLong(d) { if (!d) return ''; var p = d.split('-'); return +p[2] + ' ' + MONTHS[+p[1] - 1] + ' ' + p[0]; }
function monthLabel(ym) { var p = ym.split('-'); return MONTHS[+p[1] - 1] + ' ' + p[0]; }
function shiftMonth(ym, n) { var p = ym.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1 + n, 1)); return d.toISOString().slice(0, 7); }
function weekday(d) { var p = d.split('-'); return 'SMTWTFS'.charAt(new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()); }
function ago(iso) {
  if (!iso) return 'no updates yet';
  var s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  return Math.floor(s / 86400) + ' d ago';
}
function pct(n, d) { return d ? Math.round((n / d) * 100) : 0; }
function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
function initials(n) { return String(n || '?').split(' ').map(function (w) { return w.charAt(0); }).slice(0, 2).join('').toUpperCase(); }

function heatHtml(heat, nextIdx) {
  var out = '<div class="heat" role="img" aria-label="' + esc(heatSummary(heat)) + '">';
  for (var i = 0; i < heat.length; i++) {
    var c = heat.charAt(i);
    out += '<i class="' + (c === '.' ? '' : 'c-' + c) + (i === nextIdx ? ' next' : '') + '"></i>';
  }
  return out + '</div>';
}
function heatSummary(heat) {
  var n = { g: 0, b: 0, r: 0, y: 0, '.': 0 };
  for (var i = 0; i < heat.length; i++) n[heat.charAt(i)]++;
  return heat.length + ' contacts: ' + n.g + ' interested, ' + n.b + ' follow up, ' + n.r + ' not interested, ' + n.y + ' busy, ' + n['.'] + ' not called';
}
function legendHtml() {
  return '<div class="legend"><span><i class="c-g"></i>Interested</span><span><i class="c-b"></i>Follow up</span><span><i class="c-r"></i>Not interested</span><span><i class="c-y"></i>Busy / not answering</span><span><i></i>Not called</span></div>';
}
function stackBar(p, total) {
  var t = total || p.assigned || 1, c = p.called || 0;
  function w(n) { return (n / t * 100).toFixed(2) + '%'; }
  return '<div class="bar" aria-hidden="true"><span class="g" style="width:' + w(p.green) + '"></span><span class="b" style="width:' + w(p.blue) + '"></span><span class="r" style="width:' + w(p.red) + '"></span><span class="y" style="width:' + w(p.yellow) + '"></span></div>';
}
function countsLine(p) {
  function c(cls, n, label) { return '<span title="' + label + '"><span class="dot c-' + cls + '"></span>' + (n || 0) + '</span>'; }
  return '<span class="cl small num" aria-label="' + (p.green || 0) + ' interested, ' + (p.blue || 0) + ' follow up, ' + (p.red || 0) + ' not interested, ' + (p.yellow || 0) + ' busy">' + c('g', p.green, 'Interested') + c('b', p.blue, 'Follow up') + c('r', p.red, 'Not interested') + c('y', p.yellow, 'Busy') + '</span>';
}
/* page header: the title of the screen, one line of context, actions on the right */
function pageHead(title, sub, acts) {
  return '<header class="ph"><div><h1>' + esc(title) + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + '</div>' + (acts ? '<div class="acts">' + acts + '</div>' : '') + '</header>';
}
/* figure strip: [[label, value, sub, lead?]] */
function figs(list) {
  return '<div class="figs">' + list.map(function (f) {
    return '<div class="fig' + (f[3] ? ' key-fig' : '') + '"><div class="l">' + esc(f[0]) + '</div><div class="v">' + f[1] + '</div>' + (f[2] ? '<div class="s">' + f[2] + '</div>' : '') + '</div>';
  }).join('') + '</div>';
}
function spin(text) { return '<span class="spin" aria-hidden="true"></span> ' + esc(text || 'Working...'); }

var toastTimer = null;
function toast(msg, bad) {
  var el = document.createElement('div');
  el.className = 'toast' + (bad ? ' bad' : '');
  el.setAttribute('role', bad ? 'alert' : 'status');
  el.textContent = msg;
  var old = document.querySelector('.toast'); if (old) old.remove();
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.remove(); }, bad ? 6000 : 3000);
}

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallbackCopy(text); });
  }
  return Promise.resolve(fallbackCopy(text));
}
function fallbackCopy(text) {
  var ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.focus(); ta.select();
  var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove(); return ok;
}

/* modal: html string in, closes on scrim click or Escape. Focus goes to the first control. */
function openModal(html) {
  var layer = $('layer');
  layer.innerHTML = '<div class="scrim" data-act="closeModal" data-scrim="1"><div class="modal" role="dialog" aria-modal="true">' + html + '</div></div>';
  var first = layer.querySelector('input,select,textarea,button');
  if (first) first.focus();
}
function closeModal() { $('layer').innerHTML = ''; }
function confirmModal(title, body, yesLabel, onYes, danger) {
  window.__yes = onYes;
  openModal('<h2>' + esc(title) + '</h2><p class="muted">' + body + '</p><div class="row" style="margin-top:14px"><button class="btn ' + (danger ? 'danger' : 'primary') + '" data-act="yes">' + esc(yesLabel) + '</button><button class="btn" data-act="closeModal">Cancel</button></div>');
}

/* "Round 2 Copy › LNMIIT JAIPUR" style label: which sheet, then which tab */
function srcLabel(source, name) { return source ? source + ' \u203a ' + name : name; }
function srcHtml(source, name) { return (source ? '<span class="src">' + esc(source) + ' \u203a </span>' : '') + esc(name); }
/* a small button that opens the college's tab in its Google Sheet */
var EXT_IC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
function sheetBtn(url, label) {
  if (!url) return '';
  return '<a class="ib sm" href="' + esc(url) + '" target="_blank" rel="noopener" title="Open ' + esc(label || 'the sheet') + ' in Google Sheets" aria-label="Open ' + esc(label || 'the sheet') + ' in Google Sheets">' + EXT_IC + '</a>';
}
