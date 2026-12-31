// The front door has to open onto a run.
//
// The landing page's only call to action is "Use now" beside an empty box. It
// posted ?subject= with nothing in it, the console read the parameter, found it
// empty, and did nothing: a button that looks like the tool and is not. A click
// audit found it on fifteen projects at once.
//
// The static guard (scripts/check_use_now.py) reads the join between the two
// pages. This is the same claim measured in a real browser: click the button
// with the box empty, and require a lookup to actually run.
import { chromium } from 'playwright-core';
import { marker, tagged, closeAndReap } from '../scripts/reaper.mjs';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean);
const executablePath = CANDIDATES.find((p) => existsSync(p));
if (!executablePath) {
  console.error('No Chrome found. Set CHROME_PATH to a Chrome or Chromium binary.');
  // 3, not 2: no browser is a question that cannot be asked. 2 is a usage error.
  process.exit(3);
}

const ROOT = new URL('..', import.meta.url).pathname;
const PORT = 8181;
const server = spawn(process.execPath, [ROOT + 'tests/serve.mjs', String(PORT)], { stdio: 'ignore' });
await sleep(700);

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
};

const tag = marker();
const browser = await chromium.launch({ executablePath, headless: true, args: tagged([], tag) });
const errors = [];
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(String(e.message)));

  // 1. the landing page: Use now, box empty, from the page itself.
  await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'networkidle' });
  const form = await page.evaluate(() => {
    const f = [...document.querySelectorAll('form')].find((x) => /use now/i.test(x.textContent));
    if (!f) return null;
    const subject = f.querySelector('[name="subject"]');
    return {
      action: f.getAttribute('action'),
      run: (f.querySelector('[name="run"]') || {}).value || '',
      subject: subject ? subject.value : null
    };
  });
  check('the landing page has a Use now form that points at the console', !!form && /app\.html/.test(form.action || ''), form && form.action);
  check('the box starts empty, so the empty case is the one being tested', !!form && form.subject === '');
  check('the form carries a run flag for the console to read', !!form && form.run !== '', form && form.run);

  await Promise.all([
    page.waitForURL(/app\.html/, { timeout: 20000 }).catch(() => {}),
    page.click('form.subject button[type="submit"]')
  ]);
  const landed = await page.evaluate(() => {
    const box = document.getElementById('q');
    return { url: location.search, subject: box ? box.value : null };
  });
  check('Use now lands on the console', /app\.html/.test(page.url()), page.url());
  check('the console fills its subject box with a real subject', !!landed.subject, landed.subject);
  const ran = await page.waitForSelector('[data-section]', { timeout: 45000 }).then(() => true).catch(() => false);
  const sections = ran ? await page.locator('[data-section]').count() : 0;
  check('Use now with an empty box runs a real lookup', ran && sections > 0, `${sections} section(s)`);

  // 2. the console's own Investigate with an empty box: same rule, one page in.
  await page.goto(`http://127.0.0.1:${PORT}/app.html`, { waitUntil: 'networkidle' });
  await page.click('#lookup button[type="submit"]');
  const afterSubmit = await page.evaluate(() => {
    const box = document.getElementById('q');
    return { subject: box ? box.value : null };
  });
  check('Investigate on an empty box names the subject it ran', !!afterSubmit.subject, afterSubmit.subject);
  const ran2 = await page.waitForSelector('[data-section]', { timeout: 45000 }).then(() => true).catch(() => false);
  check('Investigate on an empty box runs a real lookup', ran2);

  // 3. the shareable link form still works: ?run=1 with no subject.
  await page.goto(`http://127.0.0.1:${PORT}/app.html?run=1`, { waitUntil: 'domcontentloaded' });
  const ran3 = await page.waitForSelector('[data-section]', { timeout: 45000 }).then(() => true).catch(() => false);
  check('?run=1 with no subject runs the worked example', ran3);

  check('no page threw a console error', errors.length === 0, errors.slice(0, 2).join(' | '));
} finally {
  await closeAndReap(browser, tag);
  server.kill();
}

console.log(`\n${pass}/${pass + fail} use-now checks passed`);
process.exit(fail ? 1 : 0);
