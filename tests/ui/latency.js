// Simulates a slow server (800 ms per call) and measures how fast tab switches feel.
const path = require('path'); const { chromium } = require('playwright'); const { build } = require('../../tools/bundle'); const { seed } = require('./seed');
(async () => {
  build(); const s = seed(); let calls = 0;
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await pg.exposeFunction('__api', async (n, a) => { calls++; await new Promise(r => setTimeout(r, 800)); s.w.as(s.P.ah1); return s.w.call(n, a); });
  await pg.addInitScript(() => { window.MOCK_API = (n, a) => window.__api(n, a); });
  const t0 = Date.now();
  await pg.goto('file://' + path.join(__dirname, '../../dist/preview.html'));
  await pg.waitForSelector('.figs'); const first = Date.now() - t0;
  await pg.waitForTimeout(3500);
  const before = calls, out = [];
  for (const label of ['Team', 'Calendar', 'Report', 'Assign', 'Dashboard']) {
    const a = Date.now(); await pg.click(`.snav button:has-text("${label}")`);
    await pg.waitForFunction(() => !document.querySelector('.skel')); out.push(label + ' ' + (Date.now() - a) + 'ms');
  }
  console.log('first screen', first + 'ms (server calls so far: ' + before + ')');
  console.log('tab switches with 800 ms server:', out.join(', '));
  await b.close();
})();
