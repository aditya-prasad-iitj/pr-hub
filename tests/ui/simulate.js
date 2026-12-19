// Walks through the site as every role, on a deliberately slow fake server, looking for anything that breaks:
// console errors, dead clicks, scroll jumps, wiped input, slow screens, missing feedback, layout overflow.
// Also runs the hosted-site mode (fetch + Sign in with Google) against the real doPost code.
// Usage: NODE_PATH=/opt/npm-tools/node_modules node tests/ui/simulate.js
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { build } = require('../../tools/bundle');
const { seed } = require('./seed');
const { messyTab } = require('../helpers/world');

const DELAY = Number(process.env.DELAY || 400);
const findings = [], timings = [];
const bad = (m) => findings.push(m);
const must = (c, m) => { if (!c) bad(m); };
const OUT = path.join(__dirname, 'sim'); fs.mkdirSync(OUT, { recursive: true });

async function open(browser, s, who, opts = {}) {
  const vp = opts.phone ? { width: 375, height: 760 } : { width: 1280, height: 820 };
  const ctx = await browser.newContext({ viewport: vp });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => bad(`[${who}] page error: ${e.message}`));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND|gsi\/client/.test(m.text())) bad(`[${who}] console: ${m.text()}`); });
  let calls = 0;
  await pg.exposeFunction('__api', async (n, a) => {
    calls++; await new Promise(r => setTimeout(r, DELAY));
    const person = s.P[who] || who; s.w.as(person); return s.w.call(n, a);
  });
  await pg.addInitScript(() => { window.MOCK_API = (n, a) => window.__api(n, a); });
  const t0 = Date.now();
  await pg.goto('file://' + path.join(__dirname, '../../dist/preview.html'));
  await pg.waitForFunction(() => document.querySelector('.ph h1') && !document.querySelector('#app .skel'), null, { timeout: 15000 });
  timings.push(`${who}: first screen ${Date.now() - t0} ms`);
  pg.calls = () => calls;
  return pg;
}
async function tab(pg, label) {
  const menu = pg.locator('.mbar button[data-act="menu"]');
  if (await menu.isVisible().catch(() => false)) { await menu.click(); await pg.waitForTimeout(250); }
  const t0 = Date.now();
  await pg.click(`.snav button:has-text("${label}")`);
  await pg.waitForFunction(() => !document.querySelector('#app .skel'), null, { timeout: 15000 });
  return Date.now() - t0;
}
async function noOverflow(pg, tag) {
  const o = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  must(o <= 1, `${tag}: page scrolls sideways by ${o}px`);
}
const refresh = (pg) => pg.evaluate(() => loadTab(true));

(async () => {
  build();
  const s = seed();
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

  // ---------------- volunteer ----------------
  {
    const pg = await open(browser, s, 'v1');
    for (const t of ['Follow-ups', 'Calendar', 'My contacts']) { const ms = await tab(pg, t); timings.push(`v1 → ${t}: ${ms} ms`); await noOverflow(pg, 'volunteer ' + t); }
    // scroll down, change a status: the page must not jump and the row must stay visible
    await pg.evaluate(() => window.scrollTo(0, 700)); await pg.waitForTimeout(100);
    const row = pg.locator('.lead:not(.done)').nth(4); const id = await row.getAttribute('id');
    const y0 = await pg.evaluate(() => window.scrollY);
    await row.locator('select.st').selectOption('followup'); await pg.waitForTimeout(DELAY + 300);
    const y1 = await pg.evaluate(() => window.scrollY);
    must(Math.abs(y1 - y0) < 5, `volunteer: page jumped from ${y0} to ${y1} after choosing a status`);
    must(await pg.locator('#' + id).count() === 1, 'volunteer: a contact vanished right after its status was set');
    must(await pg.locator('#' + id + ' input.fu').count() === 1, 'volunteer: no follow-up date box after choosing Follow up');
    // a refresh while a remark is half typed must not wipe it
    const rm = pg.locator('#' + id + ' input.rmk'); await rm.click(); await rm.type('call back after six');
    await refresh(pg); await pg.waitForTimeout(DELAY + 200);
    must((await rm.inputValue()) === 'call back after six', 'volunteer: a refresh wiped a half-typed remark');
    await rm.press('Enter'); await pg.waitForTimeout(DELAY + 200);
    must(s.w.ok('myLeads').blocks[0].leads.some(l => l.remarks === 'call back after six'), 'volunteer: remark not saved');
    // a tap that lands during a refresh still works
    await refresh(pg); await pg.click('button[data-act="filter"][data-f="all"]'); await pg.waitForTimeout(DELAY + 200);
    must(await pg.locator('button[data-act="filter"][data-f="all"].primary').count() === 1, 'volunteer: a tap during a refresh was lost');
    must(await pg.locator('.card h2 + a.ib.sm, .card .row a.ib.sm').count() >= 1, 'volunteer: no open-sheet button next to the college name');
    // leave
    await tab(pg, 'Calendar');
    await pg.fill('#lv-t', 'Exams'); await pg.fill('#lv-s', '2026-12-27'); await pg.fill('#lv-e', '2026-12-28');
    await pg.click('button[data-act="addLeave"]'); await pg.waitForTimeout(DELAY * 3 + 300);
    must(await pg.locator('text=My upcoming leave').count() === 1 && await pg.locator('button[data-act="cancelLeave"]').count() >= 1, 'volunteer: added leave not listed');
    await pg.close();
  }

  // ---------------- AH ----------------
  {
    const pg = await open(browser, s, 'ah1');
    for (const t of ['Assign', 'Team', 'My calls', 'Calendar', 'Report', 'Dashboard']) { const ms = await tab(pg, t); timings.push(`ah1 → ${t}: ${ms} ms`); await noOverflow(pg, 'AH ' + t); }
    must(await pg.locator('.coach a.ib.sm').count() >= 1, 'AH dashboard: no open-sheet buttons');
    // self-assign 5 and see them under My calls
    await tab(pg, 'My calls');
    const before = await pg.locator('.lead').count();
    await tab(pg, 'Assign');
    const opts = await pg.locator('#as-who option').allTextContents();
    must(opts[0] === 'Myself (my calls)', 'AH assign: "Myself" is not offered');
    must((await pg.locator('#as-col option').first().textContent()).includes('›'), 'AH assign: sources are not shown as "Sheet › Tab"');
    await pg.selectOption('#as-who', s.P.ah1.roll); await pg.fill('#as-n', '5');
    await pg.click('button[data-act="preview"]'); await pg.waitForSelector('button[data-act="confirmAssign"]', { timeout: 8000 });
    must((await pg.locator('#as-preview').innerText()).includes('to yourself'), 'AH assign: preview does not say "to yourself"');
    await pg.click('button[data-act="confirmAssign"]'); await pg.waitForTimeout(DELAY * 3 + 300);
    await tab(pg, 'My calls'); await pg.click('button[data-act="filter"][data-f="all"]'); await pg.waitForTimeout(200);
    const after = await pg.locator('.lead').count();
    must(after >= before + 5 || after >= 5, `AH: My calls did not grow after self-assigning (before ${before}, after ${after})`);
    // double tap on a button that is working does one request only
    await tab(pg, 'Assign'); await pg.selectOption('#as-who', s.P.v1.roll); await pg.fill('#as-n', '3');
    const c0 = pg.calls(); await pg.dblclick('button[data-act="preview"]'); await pg.waitForTimeout(DELAY * 2 + 200);
    must(pg.calls() - c0 === 1, `AH assign: a double tap sent ${pg.calls() - c0} requests`);
    // report
    await tab(pg, 'Report');
    must((await pg.locator('pre.report').innerText()).includes('Out of'), 'AH report: text missing');
    await pg.close();
  }

  // ---------------- Head: add a sheet with a good tab and a bad tab ----------------
  {
    const src = s.w.makeSource([{ name: 'Good tab', rows: messyTab('G', 40, 3) }, { name: 'Dropdown tab', rows: messyTab('D', 30, 5) }, { name: 'Notes', rows: [['just', 'notes']] }]);
    src.getSheetByName('Dropdown tab').validations.push({ r1: 2, c1: 1, r2: 999, c2: 30, list: ['zzz'] });   // rejects every write
    const url = 'https://docs.google.com/spreadsheets/d/' + src.getId() + '/edit';
    const pg = await open(browser, s, 'head1');
    for (const t of ['Assign', 'Priorities', 'Add sheet', 'Approvals', 'Calendar', 'Report', 'Overview']) { const ms = await tab(pg, t); timings.push(`head1 → ${t}: ${ms} ms`); await noOverflow(pg, 'Head ' + t); }
    must(await pg.locator('table.t a.ib.sm').count() >= 1, 'Head overview: no open-sheet buttons');
    await tab(pg, 'Add sheet');
    await pg.fill('#sh-url', url); await pg.fill('#sh-name', 'Round 3');
    await pg.click('button[data-act="sheetStart"]'); await pg.waitForTimeout(100);
    must((await pg.locator('button[data-act="sheetStart"]').innerText()).includes('working copy'), 'add sheet: no progress text while copying');
    await pg.waitForSelector('.tabs-list', { timeout: 10000 });
    must(await pg.locator('.tabrow').count() === 3, 'add sheet: tab list wrong');
    await pg.locator('#tb-inc-1').check();
    await pg.click('button[data-act="sheetConfirm"]');
    await pg.waitForSelector('.prog', { timeout: 5000 }).catch(async () => { console.log('TOAST', await pg.locator('.toast').allTextContents(), await pg.evaluate(() => JSON.stringify(readTabs()))); });
    const sawWorking = await pg.waitForSelector('.prog .spin', { timeout: 5000 }).then(() => true, () => false);
    must(sawWorking, 'add sheet: no per-tab progress shown');
    await pg.waitForSelector('text=Not added', { timeout: 20000 });
    const failText = await pg.locator('.note.bad').first().innerText();
    must(/Dropdown tab/.test(failText) && /dropdown/i.test(failText), 'add sheet: failure reason not clear: ' + failText);
    must(await pg.locator('.res').count() === 1, 'add sheet: the good tab is not listed as added');
    await pg.screenshot({ path: path.join(OUT, 'addsheet-result.png'), fullPage: true });
    // the same link again is blocked with a link to the existing copy
    await pg.click('button[data-act="sheetReset"]'); await pg.fill('#sh-url', url);
    await pg.click('button[data-act="sheetStart"]');
    await pg.waitForSelector('.note.bad', { timeout: 8000 }).catch(async () => { await pg.screenshot({ path: path.join(OUT, 'dup-debug.png'), fullPage: true }); console.log('DEBUG', s.w.hubRows('Sheets').map(r => r.status + ' ' + r.name).join(' | ')); });
    must(/already on the site/.test(await pg.locator('.note.bad').innerText()), 'add sheet: duplicate not blocked');
    must(await pg.locator('.note.bad a').count() === 1, 'add sheet: duplicate message has no link to the existing copy');
    // priorities
    await tab(pg, 'Priorities'); await pg.click('button[data-act="savePrio"]'); await pg.waitForTimeout(DELAY * 3 + 200);
    await pg.close();
  }

  // ---------------- Mentor: read only ----------------
  {
    const pg = await open(browser, s, 'mentor');
    for (const t of ['Priorities', 'Calendar', 'Report', 'Overview']) { const ms = await tab(pg, t); timings.push(`mentor → ${t}: ${ms} ms`); }
    must(await pg.locator('button[data-act="savePrio"], button[data-act="confirmAssign"], button[data-act="finalize"]').count() === 0, 'mentor: sees a button that changes data');
    await pg.close();
  }

  // ---------------- phone layout pass ----------------
  for (const who of ['v1', 'ah1', 'head1']) {
    const pg = await open(browser, s, who, { phone: true });
    await noOverflow(pg, who + ' phone first screen');
    await pg.close();
  }

  // ---------------- hosted site: fetch + Sign in with Google (stubbed Google, real doPost) ----------------
  {
    const CLIENT = 'test-client.apps.googleusercontent.com';
    s.w.ctx.setSetting_('oauth_client_id', CLIENT); s.w.ctx.resetRuntime_();
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    const mk = (email, expIn) => { const exp = Math.floor(Date.now() / 1000) + expIn; const t = 'h.' + b64({ email, exp }) + '.sig' + Math.random(); s.w.gas.state.tokens[t] = { aud: CLIENT, iss: 'accounts.google.com', exp: String(exp), email, email_verified: true }; return t; };
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
    const pg = await ctx.newPage();
    pg.on('pageerror', e => bad('[hosted] page error: ' + e.message));
    let promptCount = 0;
    await pg.exposeFunction('__token', async () => mk(s.P.ah1.roll + '@iitj.ac.in', 3600));
    await pg.exposeFunction('__prompted', async () => { promptCount++; });
    await pg.route('https://api.test/exec', async (route) => {
      await new Promise(r => setTimeout(r, DELAY));
      s.w.gas.state.email = '';
      const out = s.w.ctx.doPost({ postData: { contents: route.request().postData() } });
      await route.fulfill({ status: 200, contentType: 'application/json', body: out.text, headers: { 'access-control-allow-origin': '*' } });
    });
    await pg.addInitScript((cid) => {
      window.PRH_CONFIG = { apiUrl: 'https://api.test/exec', clientId: cid, domain: 'iitj.ac.in' };
      window.google = { accounts: { id: {
        initialize(o) { window.__gis = o; },
        renderButton(el) { const b = document.createElement('button'); b.textContent = 'Sign in with Google'; b.id = 'fake-g'; b.onclick = async () => window.__gis.callback({ credential: await window.__token() }); el.appendChild(b); },
        prompt() { window.__prompted(); }, disableAutoSelect() {}
      } } };
    }, CLIENT);
    const html = fs.readFileSync(path.join(__dirname, '../../dist/site/index.html'), 'utf8').replace(/<script>window\.PRH_CONFIG = .*?<\/script>/, '');
    await pg.route('https://site.test/', r => r.fulfill({ status: 200, contentType: 'text/html', body: html }));
    await pg.goto('https://site.test/');
    await pg.waitForSelector('#fake-g', { timeout: 8000 });
    must(promptCount >= 1, 'hosted: no automatic sign-in prompt');
    const t0 = Date.now(); await pg.click('#fake-g');
    await pg.waitForFunction(() => document.querySelector('.ph h1') && !document.querySelector('#app .skel'), null, { timeout: 15000 });
    timings.push('hosted: sign-in to dashboard ' + (Date.now() - t0) + ' ms');
    must((await pg.locator('.me-n').innerText()).length > 0, 'hosted: name not shown after sign-in');
    // the token expires: the next call is refused, a sign-in prompt appears, and work carries on
    await pg.evaluate(() => { AUTH.token = 'expired-token'; });
    await tab(pg, 'Team');
    await pg.waitForSelector('.modal #gbtn2 #fake-g', { timeout: 8000 }).catch(() => bad('hosted: no "sign in again" prompt when the token expired'));
    if (await pg.locator('.modal #fake-g').count()) { await pg.click('.modal #fake-g'); await pg.waitForTimeout(DELAY * 3); must(await pg.locator('.modal').count() === 0, 'hosted: sign-in prompt did not close'); }
    // sign out returns to the sign-in screen
    await pg.click('a[data-act="signOut"]'); await pg.waitForSelector('#fake-g', { timeout: 5000 }).catch(() => bad('hosted: sign out did not return to sign-in'));
    await pg.screenshot({ path: path.join(OUT, 'hosted-signin.png') });
    await ctx.close();
  }

  await browser.close();
  fs.writeFileSync(path.join(OUT, 'report.txt'), 'TIMINGS (server delay ' + DELAY + ' ms per call)\n' + timings.join('\n') + '\n\nFINDINGS\n' + (findings.join('\n') || 'none'));
  console.log('TIMINGS\n' + timings.join('\n'));
  console.log(findings.length ? '\nFINDINGS\n' + findings.join('\n') : '\nNo findings.');
})().catch(e => { console.error(e); process.exit(2); });
