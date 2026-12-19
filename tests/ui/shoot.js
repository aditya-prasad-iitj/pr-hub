// Drives the real UI in headless Chrome against the real server code (on fake Sheets).
// Usage: NODE_PATH=/opt/npm-tools/node_modules node tests/ui/shoot.js
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { build } = require('../../tools/bundle');
const { seed } = require('./seed');
const OUT = path.join(__dirname, 'shots'); fs.mkdirSync(OUT, { recursive: true });
const SIZES = { phone: [360, 740], tablet: [768, 1024], laptop: [1280, 800] };
const problems = [];

async function page(browser, s, who, size) {
  const ctx = await browser.newContext({ viewport: { width: SIZES[size][0], height: SIZES[size][1] }, deviceScaleFactor: 1 });
  const pg = await ctx.newPage();
  pg.on('console', m => { if (m.type() === 'error') problems.push(`[${who}/${size}] console: ${m.text()}`); });
  pg.on('pageerror', e => problems.push(`[${who}/${size}] pageerror: ${e.message}`));
  await pg.exposeFunction('__api', async (name, args) => {
    const person = typeof who === 'string' && s.P[who] ? s.P[who] : null;
    s.w.as(person || who);
    return s.w.call(name, args);
  });
  await pg.addInitScript(() => { window.MOCK_API = (n, a) => window.__api(n, a); });
  await pg.goto('file://' + path.join(__dirname, '../../dist/preview.html'));
  await pg.waitForSelector('.snav, .card', { timeout: 8000 }); await pg.waitForTimeout(150);
  return pg;
}
async function overflow(pg, tag) {
  const o = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (o > 1) problems.push(`${tag}: page scrolls sideways by ${o}px`);
}
async function shot(pg, name, tag) { await overflow(pg, tag || name); await pg.screenshot({ path: path.join(OUT, name + '.png'), fullPage: true }); }
const tab = async (pg, label) => {
  const menu = pg.locator('.mbar button[data-act="menu"]');
  if (await menu.isVisible().catch(() => false)) { await menu.click(); await pg.waitForTimeout(300); }
  await pg.click(`.snav button:has-text("${label}")`); await pg.waitForTimeout(300);
};
const must = (cond, msg) => { if (!cond) problems.push('CHECK FAILED: ' + msg); };

(async () => {
  build();
  const s = seed();
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

  for (const size of Object.keys(SIZES)) {
    // volunteer
    let pg = await page(browser, s, 'v1', size);
    await shot(pg, `volunteer-leads-${size}`, 'volunteer leads ' + size);
    if (size === 'phone') {
      const before = await pg.locator('.lead.done').count();
      await pg.locator('.lead:not(.done) select.st').first().selectOption('interested'); await pg.waitForTimeout(300);
      const after = await pg.locator('.lead.done').count();
      must(after > before, 'choosing a result marks the contact');
      const rm = pg.locator('.lead input.rmk').first();
      await rm.fill('Asked to call after 5 pm =cmd()'); await rm.press('Enter'); await pg.waitForTimeout(400);
      const v = s.w.ok('myLeads', {});
      must(v.blocks[0].leads.some(l => l.remarks.includes('call after 5 pm')), 'remark saved with Enter');
    }
    await tab(pg, 'Follow-ups'); await shot(pg, `volunteer-followups-${size}`);
    await tab(pg, 'Calendar'); await shot(pg, `volunteer-calendar-${size}`);
    await pg.close();

    // AH
    pg = await page(browser, s, 'ah1', size);
    await shot(pg, `ah-dashboard-${size}`);
    await tab(pg, 'Assign'); await shot(pg, `ah-assign-${size}`);
    await tab(pg, 'Team'); await shot(pg, `ah-team-${size}`);
    await tab(pg, 'Calendar'); await shot(pg, `ah-calendar-${size}`);
    await tab(pg, 'Report'); await shot(pg, `ah-report-${size}`);
    await pg.close();

    // head
    pg = await page(browser, s, 'head1', size);
    await shot(pg, `head-overview-${size}`);
    if (size === 'phone') { await pg.click('.mbar button[data-act="menu"]'); await pg.waitForTimeout(350); await shot(pg, 'head-menu-phone'); await pg.click('.close-nav'); await pg.waitForTimeout(300); }
    await tab(pg, 'Priorities'); await shot(pg, `head-priorities-${size}`);
    await tab(pg, 'Add sheet'); await shot(pg, `head-addsheet-${size}`);
    await tab(pg, 'Approvals'); await shot(pg, `head-approvals-${size}`);
    await tab(pg, 'Calendar'); await shot(pg, `head-calendar-${size}`);
    await tab(pg, 'Report'); await shot(pg, `head-report-${size}`);
    await pg.close();

    pg = await page(browser, s, 'mentor', size); await shot(pg, `mentor-overview-${size}`); await pg.close();
  }

  // ---- interaction checks (phone) ----
  // AH: preview then confirm an assignment
  let pg = await page(browser, s, 'ah1', 'phone');
  await tab(pg, 'Assign');
  await pg.fill('#as-n', '10'); await pg.click('button:has-text("Preview")'); await pg.waitForSelector('text=Preview');
  must(await pg.locator('button:has-text("Confirm assignment")').count() === 1, 'preview shows a confirm button');
  await pg.click('button:has-text("Confirm assignment")'); await pg.waitForTimeout(400);
  must(await pg.locator('text=Recent assignments').count() === 1, 'assignment appears in the recent list');
  // too many
  await pg.fill('#as-n', '9999'); await pg.click('button:has-text("Preview")'); await pg.waitForTimeout(300);
  must(await pg.locator('.toast.bad').count() >= 1, 'asking for too many shows a plain reason');
  // add leave
  await tab(pg, 'Calendar');
  await pg.fill('#lv-t', 'Exams'); await pg.fill('#lv-s', '2026-12-28'); await pg.fill('#lv-e', '2026-12-30'); await pg.click('button:has-text("Add leave")'); await pg.waitForTimeout(400);
  must(await pg.locator('text=My upcoming leave').count() === 1, 'leave shows in upcoming list');
  // report copy + finalize
  await tab(pg, 'Report');
  must((await pg.locator('pre.report').innerText()).includes('Out of'), 'report text has the Out of N format');
  await pg.click('button:has-text("Finalize and save")'); await pg.waitForSelector('.modal'); await pg.click('.modal button:has-text("Finalize")'); await pg.waitForTimeout(400);
  must(await pg.locator('text=Finalized').count() >= 1, 'report shows finalized');
  await shot(pg, 'ah-report-finalized-phone');
  await pg.close();

  // Head: set priorities
  pg = await page(browser, s, 'head1', 'laptop');
  await tab(pg, 'Priorities');
  const opts = await pg.locator('#pv0 option').allTextContents();
  must(opts.length >= 4, 'priority picker lists the colleges');
  await pg.click('button:has-text("Save priorities")'); await pg.waitForTimeout(400);
  await pg.close();

  // Admin test mode: switch on, add demo team, view as a demo AH, then back
  pg = await page(browser, s, 'head1', 'laptop');
  await tab(pg, 'Test mode');
  await pg.click('.switch'); await pg.waitForTimeout(400);
  await pg.click('button:has-text("Add demo team")'); await pg.waitForTimeout(500);
  await shot(pg, 'head-testmode-laptop');
  await pg.locator('.people-list .row.between', { hasText: 'Demo AH One' }).locator('button').click(); await pg.waitForTimeout(600);
  must(await pg.locator('.testband').count() === 1, 'test band shows while viewing as someone');
  must((await pg.locator('.role').first().innerText()).toUpperCase().includes('AH'), 'role badge shows the viewed role');
  await shot(pg, 'testmode-as-ah-laptop');
  await pg.click('button:has-text("Back to me")'); await pg.waitForTimeout(500);
  must(await pg.locator('.testband').count() === 0, 'back to me ends test view');
  await pg.close();

  // Unregistered person sees the registration form with the role their batch gives
  const newbie = 'b25me2000@iitj.ac.in';
  pg = await page(browser, s, newbie, 'phone');
  must(await pg.locator('#r-name').count() === 1, 'new person sees the registration form');
  must((await pg.locator('.pill').first().innerText()).includes('AH'), 'b25 roll shows AH role');
  await shot(pg, 'register-phone');
  await pg.fill('#r-name', 'Test Person'); await pg.fill('#r-phone', '9111111111'); await pg.click('button:has-text("Register")'); await pg.waitForTimeout(500);
  must(await pg.locator('text=Almost there').count() === 1, 'after registering shows the waiting screen');
  await pg.close();

  // Not signed in
  s.w.gas.state.email = '';
  await browser.close();

  fs.writeFileSync(path.join(OUT, 'problems.txt'), problems.join('\n') || 'none');
  console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'UI checks: no problems');
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
