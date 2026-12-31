// Case workspace, end to end, in a real browser.
//
// Loads the tool page, runs a live lookup, adds a sheet to a case, opens the
// case, verifies the hash chain and downloads the report. Uses the Chrome that
// is already on the machine (CHROME_PATH, or the usual paths) through
// playwright-core, so no browser download is needed in CI.
import { chromium } from 'playwright-core';
import { marker, tagged, closeAndReap } from '../scripts/reaper.mjs';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
  // 3, not 2: no browser is a question that cannot be asked. 2 is a usage error.
  process.exit(3);
}

const PORT = 8177;
const server = spawn(process.execPath, [new URL('./serve.mjs', import.meta.url).pathname, String(PORT)], { stdio: 'ignore' });
await sleep(700);

const checks = [];
const check = (name, pass, detail = '') => {
  checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const tag = marker();
const browser = await chromium.launch({ executablePath, headless: true, args: tagged([], tag) });
const context = await browser.newContext({ acceptDownloads: true });
const page = await context.newPage();

try {
  await page.goto(`http://localhost:${PORT}/app.html?q=example.com`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-section]', { timeout: 45000 });
  const sheets = await page.locator('[data-section]').count();
  check('a lookup renders sheets', sheets > 1, `${sheets} sheets`);

  // The landing page's "Use now" form posts ?subject=, so the app has to run that
  // too. Without this, the front door opens an empty page and looks broken.
  const landing = await context.newPage();
  await landing.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'domcontentloaded' });
  const action = await landing.locator('form.subject').getAttribute('action');
  // The form carries a hidden run flag beside the subject box, so the locator
  // names the field it means instead of taking "the first input".
  const field = await landing.locator('form.subject input[name="subject"]').getAttribute('name');
  await landing.fill('form.subject input[name="subject"]', 'example.com');
  await landing.click('form.subject button[type=submit]');
  await landing.waitForSelector('[data-section]', { timeout: 45000 }).catch(() => {});
  const landingSheets = await landing.locator('[data-section]').count();
  check('the landing page\'s Use now runs a lookup', action === './app.html' && field === 'subject' && landingSheets > 1,
    `${action}?${field}= -> ${landingSheets} sheets`);
  await landing.close();

  // The browser must run the same modules as the CLI: the IP module's registry
  // section comes from a CORS-enabled endpoint, so it has to appear here too.
  const ipPage = await context.newPage();
  await ipPage.goto(`http://localhost:${PORT}/app.html?q=8.8.8.8`, { waitUntil: 'domcontentloaded' });
  await ipPage.waitForSelector('[data-section="ip-prefix"]', { timeout: 45000 }).catch(() => {});
  const prefix = await ipPage.locator('[data-section="ip-prefix"]').innerText().catch(() => '');
  // The section exists only if the module ran in this tab; what the registry
  // answers can vary (it rate limits), so the check is that the browser ran it
  // and either got the answer or recorded the failure with its reason.
  // The reason matters as much as the answer: on 28 Dec this check went red in CI
  // because the registry timed out and the section said so in words the regex did
  // not know - "No registry answer (timeout after 10000ms)" - while the same test
  // passed locally. A recorded reason of any kind is the pass; a bare section with
  // neither an answer nor a reason is the failure.
  check('the browser runs the IP registry section too',
    /Announcing network/.test(prefix) && (/AS\d+/.test(prefix) || /error|rate|HTTP|timeout|No registry answer|refused|abort/i.test(prefix)),
    prefix.split('\n').slice(0, 3).join(' | '));
  await ipPage.close();

  // A case made on the command line has to open here, with its chain checked
  // first: that is the loop the CLI's --case and the browser's workspace share.
  const caseDoc = JSON.parse(readFileSync(new URL('./fixtures/cli-case.json', import.meta.url), 'utf8'));
  // Its own context: an imported case lands in localStorage, and the rest of
  // this test expects the case it creates itself to be the current one.
  const importContext = await browser.newContext();
  const importPage = await importContext.newPage();
  await importPage.goto(`http://localhost:${PORT}/app.html`, { waitUntil: 'domcontentloaded' });
  await importPage.setInputFiles('#file', new URL('./fixtures/cli-case.json', import.meta.url).pathname);
  await importPage.waitForSelector('.case-table', { timeout: 20000 }).catch(() => {});
  const importedRows = await importPage.locator('.case-table tbody tr').count().catch(() => 0);
  check('a CLI case file opens in the browser', importedRows === caseDoc.case.items.length,
    `${importedRows} rows from a ${caseDoc.case.items.length}-item file`);
  await importPage.click('#verify').catch(() => {});
  await importPage.waitForFunction(() => /Chain/.test((document.querySelector('#verify-out') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
  const verifyOut = await importPage.locator('#verify-out').innerText().catch(() => '');
  check('and its chain verifies inside the workspace', /Chain intact/.test(verifyOut), verifyOut.trim());
  await importContext.close();

  // A case file with no items verifies trivially - verifyChain returns ok over
  // zero items - so the import has to refuse it rather than report "chain
  // verified" over nothing.
  const emptyDir = mkdtempSync(join(tmpdir(), 'anveshana-empty-'));
  const emptyPath = join(emptyDir, 'empty-case.json');
  writeFileSync(emptyPath, JSON.stringify({ tool: 'anveshana', version: 1,
    case: { id: 'case-empty', name: 'empty', subject: '', head: null, items: [] } }));
  const emptyContext = await browser.newContext();
  const emptyPage = await emptyContext.newPage();
  await emptyPage.goto(`http://localhost:${PORT}/app.html`, { waitUntil: 'domcontentloaded' });
  await emptyPage.setInputFiles('#file', emptyPath);
  await sleep(800);
  const emptyHint = await emptyPage.evaluate(() => (document.querySelector('#hint') || {}).textContent || '');
  const emptyRows = await emptyPage.locator('.case-table tbody tr').count().catch(() => 0);
  check('an empty case file is refused rather than called verified',
    /no items/.test(emptyHint) && emptyRows === 0, emptyHint.trim().slice(0, 90));
  rmSync(emptyDir, { recursive: true, force: true });
  await emptyContext.close();

  // A pasted list runs the same way the CLI's bulk command does.
  // Its own context too: it files a case of its own, and the main page's checks
  // expect the case that page created to be the current one.
  const bulkContext = await browser.newContext();
  const bulkPage = await bulkContext.newPage();
  await bulkPage.goto(`http://localhost:${PORT}/app.html`, { waitUntil: 'domcontentloaded' });
  // A list arrives by paste; the box is one line, so the paste is what carries it.
  await bulkPage.evaluate(() => {
    const box = document.querySelector('#q');
    box.focus();
    const dt = new DataTransfer();
    dt.setData('text/plain', 'torvalds\n8.8.8.8');
    box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await bulkPage.waitForSelector('[data-section="bulk-summary"]', { timeout: 45000 }).catch(() => {});
  const summary = await bulkPage.locator('[data-section="bulk-summary"]').innerText().catch(() => '');
  const ran = await bulkPage.locator('[data-section="bulk-summary"] tbody tr, [data-section="bulk-summary"] .row').count().catch(() => 0);
  check('a pasted list runs every subject in the browser', /List summary/.test(summary) && ran >= 2,
    `${ran} rows: ${summary.split('\n').slice(0, 2).join(' ')}`);

  // Filing a list into a case must keep each sheet with its own subject.
  await bulkPage.fill('#new-case-name', 'List case');
  await bulkPage.click('[data-add]').catch(() => {});
  await bulkPage.click('#add-all').catch(() => {});
  await bulkPage.waitForTimeout(1500);
  await bulkPage.click('[data-route^="#/case/"]').catch(() => {});
  await bulkPage.waitForSelector('.case-table', { timeout: 10000 }).catch(() => {});
  const listCaseRows = await bulkPage.locator('.case-table tbody tr').count().catch(() => 0);
  const caseText = await bulkPage.locator('.case-table').innerText().catch(() => '');
  check('a list files into the case against each subject', listCaseRows > 2 && /torvalds/.test(caseText) && /8\.8\.8\.8/.test(caseText),
    `${listCaseRows} rows, subjects named: ${/torvalds/.test(caseText) && /8\.8\.8\.8/.test(caseText)}`);
  await bulkContext.close();

  const ids = await page.locator('[data-section]').evaluateAll((els) => els.map((e) => e.dataset.section));
  check('no duplicate sheets', new Set(ids).size === ids.length, ids.join(','));

  // What the rows mean, stated on the page itself.
  await page.waitForFunction(() => /findings/i.test(document.body.innerText), null, { timeout: 20000 }).catch(() => {});
  check('the page states its findings', /findings/i.test(await page.locator('body').innerText()),
    (await page.locator('[data-section="findings"]').innerText().catch(() => '')).split('\n')[0]);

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

  // The report has to verify itself, for a reader who does not have the tool.
  const served = new URL('./tmp-report.html', import.meta.url).pathname;
  writeFileSync(served, html);
  const reportPage = await context.newPage();
  await reportPage.goto(`http://localhost:${PORT}/tests/tmp-report.html`, { waitUntil: 'domcontentloaded' });
  await reportPage.click('#verify-report');
  await reportPage.waitForFunction(() => !/checking/.test(document.querySelector('#verify-result').textContent), null, { timeout: 10000 });
  const result = (await reportPage.locator('#verify-result').textContent()).trim();
  check('the report verifies itself offline', /chain intact/.test(result), result);
  await reportPage.close();
  rmSync(served, { force: true });
} catch (err) {
  check('run completed without throwing', false, String(err && err.message || err).slice(0, 200));
} finally {
  await closeAndReap(browser, tag);
  server.kill();
}

const failed = checks.filter((c) => !c.pass).length;
console.log(`\n${checks.length - failed}/${checks.length} browser checks passed`);
process.exit(failed ? 1 : 0);
