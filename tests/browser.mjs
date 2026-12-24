// Case workspace, end to end, in a real browser.
//
// Loads the tool page, runs a live lookup, adds a sheet to a case, opens the
// case, verifies the hash chain and downloads the report. Uses the Chrome that
// is already on the machine (CHROME_PATH, or the usual paths) through
// playwright-core, so no browser download is needed in CI.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
].filter(Boolean);

const executablePath = CANDIDATES.find((p) => existsSync(p));
if (!executablePath) {
  console.error('No Chrome found. Set CHROME_PATH to a Chrome or Chromium binary.');
  process.exit(2);
}

const PORT = 8177;
const server = spawn(process.execPath, [new URL('./serve.mjs', import.meta.url).pathname, String(PORT)], { stdio: 'ignore' });
await sleep(700);

const checks = [];
const check = (name, pass, detail = '') => {
  checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
const context = await browser.newContext({ acceptDownloads: true });
const page = await context.newPage();

try {
  await page.goto(`http://localhost:${PORT}/app.html?q=example.com`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-section]', { timeout: 45000 });
  const sheets = await page.locator('[data-section]').count();
  check('a lookup renders sheets', sheets > 1, `${sheets} sheets`);

  const ids = await page.locator('[data-section]').evaluateAll((els) => els.map((e) => e.dataset.section));
  check('no duplicate sheets', new Set(ids).size === ids.length, ids.join(','));

  // Name the case, then add the first sheet.
  await page.fill('#new-case-name', 'CI case');
  await page.click('[data-add]');
  await page.waitForFunction(() => document.querySelector('#rail h3') && document.querySelector('#rail h3').textContent.includes('CI case'), null, { timeout: 10000 });
  check('a case is created and named', true);

  // Open the case and confirm the item landed.
  await page.click('[data-route^="#/case/"]');
  await page.waitForSelector('.case-table', { timeout: 10000 });
  const rows = await page.locator('.case-table tbody tr').count();
  check('the sheet is filed as evidence', rows === 1, `${rows} row`);

  // Verify the chain.
  await page.click('#verify');
  await page.waitForFunction(() => /Chain intact/.test(document.querySelector('#verify-out').textContent), null, { timeout: 10000 });
  const verifyText = await page.locator('#verify-out').textContent();
  check('the hash chain verifies', /Chain intact: 1 items/.test(verifyText), verifyText.trim());

  // Download the report and confirm it is a real document.
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('#export-html')]);
  const path = await download.path();
  const html = readFileSync(path, 'utf8');
  check('the report downloads', html.length > 5000, `${html.length} bytes`);
  check('the report carries the chain head', /Chain head/.test(html) && /sha256\(previousHash/.test(html));
  check('the report embeds its own case data', /id="anveshana-case"/.test(html));
} catch (err) {
  check('run completed without throwing', false, String(err && err.message || err).slice(0, 200));
} finally {
  await browser.close();
  server.kill();
}

const failed = checks.filter((c) => !c.pass).length;
console.log(`\n${checks.length - failed}/${checks.length} browser checks passed`);
process.exit(failed ? 1 : 0);
