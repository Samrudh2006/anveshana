// Yesterday's markup with today's script has to say so, not sit there dead.
//
// Pages serves the page with max-age=600 and caches the script and the markup
// separately, so a returning reader can end up running a newer app.js against an
// older app.html. Before this guard the script bound nothing and the page looked
// alive with controls that did nothing. Now boot() checks the markup it needs and
// renders an alert bar asking for a reload.
//
// The fixture is today's app.html with the two ids the script requires renamed, so
// it is exactly "the markup before this version" without fetching an old commit.
import { chromium } from 'playwright-core';
import { marker, tagged, closeAndReap } from '../scripts/reaper.mjs';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
const FIXTURE = ROOT + 'stale-fixture.html';
const PORT = 8179;
const server = spawn(process.execPath, [ROOT + 'tests/serve.mjs', String(PORT)], { stdio: 'ignore' });
await sleep(700);

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
};

const markup = readFileSync(ROOT + 'app.html', 'utf8');
const stale = markup.replace('id="view"', 'id="view-old"').replace('id="flash"', 'id="flash-old"');
if (stale === markup) {
  console.log('FAIL  the fixture could not be built: app.html no longer carries #view and #flash');
  process.exit(1);
}
writeFileSync(FIXTURE, stale);

const tag = marker();
const browser = await chromium.launch({ executablePath, headless: true, args: tagged([], tag) });
const errors = [];
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(String(e.message)));

  // 1. today's markup and today's script: no bar, the app is there.
  await page.goto(`http://127.0.0.1:${PORT}/app.html`, { waitUntil: 'networkidle' });
  await sleep(400);
  const current = await page.evaluate(() => ({
    banner: !!document.getElementById('stale-copy'),
    form: !!document.querySelector('#q'),
    rendered: (document.getElementById('view') || {}).children.length > 0
  }));
  check('the current page shows no stale-copy bar', current.banner === false);
  check('the current page still renders the lookup form', current.form && current.rendered);

  // Loading is not interacting. A helper that recursed shipped a page that
  // rendered and then died on the first lookup write, and a load-only check
  // passed it; this one runs a lookup and waits for a section to render.
  await page.goto(`http://127.0.0.1:${PORT}/app.html?q=example.com`, { waitUntil: 'domcontentloaded' });
  const rendered = await page.waitForSelector('[data-section]', { timeout: 45000 }).then(() => true).catch(() => false);
  const sections = rendered ? await page.locator('[data-section]').count() : 0;
  check('a lookup completes and renders sections on the current page', rendered && sections > 0, `${sections} section(s)`);

  // 2. yesterday's markup with today's script: the bar, naming what is missing.
  await page.goto(`http://127.0.0.1:${PORT}/stale-fixture.html`, { waitUntil: 'networkidle' });
  await sleep(400);
  const old = await page.evaluate(() => {
    const bar = document.getElementById('stale-copy');
    return {
      banner: !!bar,
      missing: bar ? bar.dataset.missing : null,
      words: bar ? bar.textContent : '',
      reload: !!(bar && [...bar.querySelectorAll('button')].find((b) => /reload/i.test(b.textContent)))
    };
  });
  check('an older markup gets the stale-copy bar', old.banner === true);
  check('the bar names the selectors it could not find', /#view/.test(old.missing || '') && /#flash/.test(old.missing || ''), old.missing);
  check('the bar says it is an older cached copy and asks for a reload', /older cached copy/i.test(old.words) && /reload/i.test(old.words));
  check('the bar offers a reload control', old.reload);
  check('neither page threw a console error', errors.length === 0, errors.slice(0, 2).join(' | '));
} finally {
  await closeAndReap(browser, tag);
  server.kill();
  rmSync(FIXTURE, { force: true });
}

console.log(`\n${pass}/${pass + fail} stale-markup checks passed`);
process.exit(fail ? 1 : 0);
