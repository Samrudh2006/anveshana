import { SITES, checkHandleSite } from '../assets/core/username.js';
// Username module accuracy. The tool's answer comes from each service's API.
// Ground truth comes from a different place: the public profile page, fetched
// separately and classified by hand-written rules. A check is only scored when
// the page verdict is unambiguous; the rest are counted as unverifiable and
// left out of the maths.

const { fetchText } = await import('../assets/core/http.js');

const REAL = ['torvalds', 'sindresorhus', 'gaearon', 'tj', 'mathiasbynens', 'kentcdodds'];
const FAKE = ['anveshana-probe-7f3k9', 'zzq-nonexistent-4t8m2', 'qqvv-xyz-9931a', 'probe-handle-0000z', 'nonexistent-8k2lp', 'ghost-user-77qq'];
const HANDLES = [...REAL, ...FAKE];

// Profile-page rules. 'absent' markers are strings the service renders for a
// missing account; anything else with a 200 counts as existing.
const PAGE_RULES = {
  github: { absentStatus: [404], absentText: ['Not Found'] },
  // gitlab and bluesky render a profile shell with a 200 for any handle, so
  // their pages cannot settle the question; they are scored as unverifiable.
  gitlab: { absentStatus: [404], absentText: ['Page not found'], skip: true },
  // DEV.to renders a shell for any handle, so its page cannot settle existence:
  // the API answered for sindresorhus and tj while the page's own bundle carries
  // the words "not found", which scored two real accounts as absent.
  devto: { skip: true },
  huggingface: { absentStatus: [404], absentText: ['not found'] },
  npm: { absentStatus: [404], absentText: ['not found'] },
  keybase: { absentStatus: [404], absentText: ['not found', "doesn't exist"] },
  bluesky: { absentStatus: [404, 400], absentText: ["This account doesn't exist", 'not found'], skip: true },
  codeforces: { absentStatus: [404], absentText: ['User not found', 'not found'] },
  hackernews: { absentStatus: [404], absentText: ['No such user'] },
  // Both render a real 404 for an account that is not there, which is the
  // strongest kind of ground truth this test can get.
  codeberg: { absentStatus: [404], absentText: ['Not found'] },
  mastodon: { absentStatus: [404], absentText: ['not found'] },
  stackoverflow: { absentStatus: [404], absentText: [], skip: true }
};

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

async function pageVerdict(site, handle) {
  const rule = PAGE_RULES[site.id];
  if (!rule || rule.skip) return 'unverifiable';
  const url = site.profile(handle);
  const res = await fetchText(url, { timeout: 15000, headers: { 'user-agent': UA, accept: 'text/html' } });
  if (res.error) return 'unverifiable';
  if (rule.absentStatus.includes(res.status)) return 'absent';
  // A 410 is not a 404 and not a profile: the service is saying the page was
  // here and is gone. That is a disagreement with the API, not a question the
  // page cannot settle, so it gets its own verdict rather than being folded into
  // "unverifiable" or into either answer. mastodon.social/@torvalds is the case
  // that taught this: the API returns a record, the page returns 410.
  // State of this branch: it has not fired in a committed record yet. The case
  // that motivates it is in tests/results/mastodon-disagreement-2026-12-30.json,
  // and the first run after this change is the one that proves it. Run the harness
  // before anything else next time, deliberately, because a new record changes the
  // headline numbers and every guard that reads them.
  if (res.status === 410) return 'page-gone';
  if (res.status !== 200) return 'unverifiable';
  const body = res.text.toLowerCase();
  for (const marker of rule.absentText) {
    if (body.includes(marker.toLowerCase())) return 'absent';
  }
  return 'exists';
}

// The tool's own code path, not a copy of it. A second implementation here is
// how this test missed two real accounts: it called site.read() without the
// handle, so DEV.to's exact-match guard always failed, and it scored a rate
// limit as "absent" instead of "the check did not run".
async function toolVerdict(site, handle) {
  const { res, found } = await checkHandleSite(site, handle);
  if (res.error) return 'error';
  if (found) return 'exists';
  const saysAbsent = site.missing ? site.missing(res) : res.status === 404;
  if (!saysAbsent && !res.ok) return 'error';
  return 'absent';
}

const rows = [];
for (const handle of HANDLES) {
  for (const site of SITES) {
    const tool = await toolVerdict(site, handle);
    const truth = await pageVerdict(site, handle);
    rows.push({ handle, site: site.id, tool, truth });
    process.stdout.write('.');
  }
}
process.stdout.write('\n');

// A disagreement is reported, not scored: the record exists and the public page
// is gone, so neither "exists" nor "absent" is the honest answer.
const disagreements = rows.filter((r) => r.truth === 'page-gone');
const scored = rows.filter((r) => r.tool !== 'error' && r.truth !== 'unverifiable' && r.truth !== 'page-gone');
const tp = scored.filter((r) => r.tool === 'exists' && r.truth === 'exists').length;
const fp = scored.filter((r) => r.tool === 'exists' && r.truth === 'absent').length;
const fn = scored.filter((r) => r.tool === 'absent' && r.truth === 'exists').length;
const tn = scored.filter((r) => r.tool === 'absent' && r.truth === 'absent').length;

if (disagreements.length) {
  console.log('disagreements (the record exists, the public page is gone):');
  for (const d of disagreements) console.log(`  ${d.site} ${d.handle}  tool said ${d.tool}, page said 410`);
  console.log('');
}
const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : 'n/a');
const summary = {
  date: new Date().toISOString().slice(0, 10),
  handles: HANDLES.length,
  realHandles: REAL.length,
  fakeHandles: FAKE.length,
  services: SITES.length,
  checksRun: rows.length,
  scored: scored.length,
  unverifiable: rows.length - scored.length - rows.filter((r) => r.tool === 'error').length - disagreements.length,
  disagreements: disagreements.length,
  toolErrors: rows.filter((r) => r.tool === 'error').length,
  tp, fp, fn, tn,
  precision: pct(tp, tp + fp),
  recall: pct(tp, tp + fn),
  accuracy: pct(tp + tn, scored.length),
  falsePositiveRate: pct(fp, fp + tn),
  falseNegativeRate: pct(fn, fn + tp)
};

console.log(JSON.stringify(summary, null, 2));

const bySite = {};
for (const r of scored) {
  const b = bySite[r.site] || (bySite[r.site] = { tp: 0, fp: 0, fn: 0, tn: 0 });
  if (r.tool === 'exists' && r.truth === 'exists') b.tp++;
  else if (r.tool === 'exists' && r.truth === 'absent') b.fp++;
  else if (r.tool === 'absent' && r.truth === 'exists') b.fn++;
  else b.tn++;
}
console.log('per service:', JSON.stringify(bySite));

const misses = rows.filter((r) => r.truth !== 'unverifiable' && r.tool !== 'error' && r.tool !== r.truth);
console.log('mismatches:', JSON.stringify(misses));

const fs = await import('node:fs');
fs.writeFileSync('/tmp/anveshana-accuracy.json', JSON.stringify({ summary, bySite, rows, misses }, null, 2));
console.log('wrote /tmp/anveshana-accuracy.json');
