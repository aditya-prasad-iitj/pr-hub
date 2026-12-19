const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const { build } = require('../../tools/bundle');
const { makeGas } = require('../helpers/gas-mock');
const { newContext } = require('../helpers/load');

test('the single-file bundle (what gets pasted into Apps Script) loads and runs on its own', () => {
  build();
  const gas = makeGas();
  const ctx = newContext(gas.globals);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../dist/Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });
  ctx.TEST_NOW = '2026-12-19T06:00:00Z';
  ctx.setupHub_('b24ee1001'); ctx.resetRuntime_();
  gas.state.email = 'b24ee1001@iitj.ac.in';
  const r = JSON.parse(JSON.stringify(ctx.api('whoAmI', {})));
  assert.equal(r.ok, true); assert.equal(r.data.signedIn, true); assert.equal(r.data.registered, false);
});

test('bundle outputs have no template-breaking text', () => {
  build();
  const app = fs.readFileSync(path.join(__dirname, '../../dist/app.html'), 'utf8');
  assert.ok(!/<\?|\?>/.test(app.replace(/^<script>|<\/script>\n$/g, '')));
  const idx = fs.readFileSync(path.join(__dirname, '../../dist/index.html'), 'utf8');
  assert.ok(idx.includes("include('styles')") && idx.includes("include('app')"));
});
