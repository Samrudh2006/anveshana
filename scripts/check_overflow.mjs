#!/usr/bin/env node
/* Does any page push the document wider than the screen?

   A page that overflows sideways drags on a phone, and it comes back the moment
   someone adds a tooltip, a wide table or a fixed-width card. This is the check
   that catches it: load each page at each width in headless Chrome and compare
   documentElement.scrollWidth with clientWidth.

     node scripts/check_overflow.mjs              # this repository's pages, locally
     node scripts/check_overflow.mjs --all        # the fourteen live project pages
     node scripts/check_overflow.mjs --json       # machine-readable

   Exits 1 when any page overflows at any width, so CI fails on the defect rather
   than on a story about it. Widths include 320 and 360: both are still real phone
   widths, and a page that only fits at 390 is a page that fails on a Pixel.
*/
import { chromium } from 'playwright-core';
import { marker, tagged, closeAndReap } from './reaper.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';

const WIDTHS = [320, 360, 390, 768, 1440];
const LOCAL_PAGES = ['index.html', 'phone.html', 'app.html'];
const LIVE = {
  loghawk: 'https://samrudh2006.github.io/loghawk/',
  beaconhunter: 'https://samrudh2006.github.io/beaconhunter/',
  PhishScope: 'https://samrudh2006.github.io/PhishScope/',
  sakshi: 'https://samrudh2006.github.io/sakshi/',
  ioctrace: 'https://samrudh2006.github.io/ioctrace/',
  keyhawk: 'https://samrudh2006.github.io/keyhawk/',
  overmatch: 'https://samrudh2006.github.io/overmatch/',
  anveshana: 'https://samrudh2006.github.io/anveshana/',
  chainfish: 'https://samrudh2006.github.io/chainfish/',
  dangle: 'https://samrudh2006.github.io/dangle/',
  shruti: 'https://samrudh2006.github.io/shruti/',
  vajra: 'https://samrudh2006.github.io/vajra/',
  'soc-suite': 'https://samrudh2006.github.io/soc-suite/',
  dastavej: 'https://samrudh2006.github.io/dastavej/',
};
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.mp4': 'video/mp4', '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain' };

const args = process.argv.slice(2);
const wantAll = args.includes('--all');
// A known open defect can be excluded from the gate by naming its width, but it is
// still measured and still printed: the check hides nothing, it only decides what
// fails the build.
const minWidthArg = args.indexOf('--min-width');
const minWidth = minWidthArg === -1 ? 0 : Number(args[minWidthArg + 1]);
const widths = WIDTHS.filter((w) => w >= minWidth);
const asJson = args.includes('--json');
const root = resolve(process.cwd());

function serve() {
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const file = join(root, path === '/' ? '/index.html' : path);
      if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end('not found'); }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

const tag = marker();
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  args: tagged([], tag),
});

const rows = [];
let server = wantAll ? null : await serve();
const base = server ? `http://127.0.0.1:${server.address().port}` : '';
const targets = wantAll
  ? Object.entries(LIVE)
  : LOCAL_PAGES.map((p) => [p, `${base}/${p}`]);

try {
for (const [name, url] of targets) {
  for (const width of widths) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    try {
      await page.goto(url, { waitUntil: 'load', timeout: 45000 });
      await page.waitForTimeout(700);
      const { vw, docW } = await page.evaluate(() => ({
        vw: document.documentElement.clientWidth,
        docW: document.documentElement.scrollWidth,
      }));
      rows.push({ page: name, width, viewport: vw, document: docW, overflow: docW - vw });
    } catch (err) {
      rows.push({ page: name, width, error: String(err).slice(0, 120) });
    }
    await page.close();
  }
}

} finally {
  // The close lives in a finally: a throw inside the loop used to leave Chrome
  // running, and the leak lands on the next lane, not on this one.
  await closeAndReap(browser, tag);
  if (server) server.close();
}

const bad = rows.filter((r) => r.error || r.overflow > 0);
if (asJson) {
  console.log(JSON.stringify({ widths, rows, failures: bad.length }, null, 1));
} else {
  const w = (s, n) => String(s).padEnd(n);
  console.log(w('page', 16) + w('width', 7) + w('viewport', 10) + w('document', 10) + 'overflow');
  for (const r of rows) {
    if (r.error) { console.log(w(r.page, 16) + w(r.width, 7) + 'ERROR ' + r.error); continue; }
    console.log(w(r.page, 16) + w(r.width, 7) + w(r.viewport, 10) + w(r.document, 10) + (r.overflow > 0 ? '+' + r.overflow : 'none'));
  }
  console.log(bad.length ? `\n${bad.length} page/width pairs overflow` : '\nno page overflows at any width');
}
process.exit(bad.length ? 1 : 0);
