// Loads files into ONE shared global scope, the way Apps Script does. No module.exports needed.
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');

function filesIn(dir, exts) {
  const d = path.join(ROOT, dir);
  return fs.readdirSync(d).filter(f => exts.some(e => f.endsWith(e))).sort().map(f => path.join(d, f));
}

function newContext(extra) {
  const ctx = vm.createContext(Object.assign({ console, Date, Math, JSON, Object, Array, String, Number, RegExp, Set, Map, Error }, extra || {}));
  return ctx;
}

function loadFiles(ctx, files) {
  for (const f of files) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  return ctx;
}

function loadCore(extra) {
  const ctx = newContext(extra);
  loadFiles(ctx, filesIn('src/core', ['.js']));
  return ctx;
}

// Server files load in a fixed order (config first), after the core.
const SERVER_ORDER = ['config.gs', 'store.gs', 'auth.gs', 'leads.gs', 'sheets.gs', 'assign.gs', 'calls.gs', 'leave.gs', 'priorities.gs', 'reports.gs', 'triggers.gs', 'testmode.gs', 'batch.gs', 'http.gs', 'main.gs'];
function loadServer(extra) {
  const ctx = newContext(extra);
  loadFiles(ctx, filesIn('src/core', ['.js']));
  loadFiles(ctx, SERVER_ORDER.map(f => path.join(ROOT, 'src/server', f)).filter(fs.existsSync));
  return ctx;
}
module.exports = { loadCore, loadServer, newContext, loadFiles, filesIn, ROOT, SERVER_ORDER };
