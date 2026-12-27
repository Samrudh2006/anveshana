import { checkHandleSite, SITES } from '../assets/core/username.js';
// What a handle run costs, per source. Network-bound, so it is not in CI: run it by
// hand when the module or a source changes and keep the record it produces.
//
//   node tests/handle-latency.mjs '["torvalds","nonexistent-8k2lp"]' > out.json
//
// The record in tests/results/handle-latency-2026-12-28.json was produced this way,
// three times over the same 12 handles and 14 sites, before and after two fixes.
const handles = JSON.parse(process.argv[2]);
const rows = [];
const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
let i = 0;
const worker = async () => {
  while (i < handles.length * SITES.length) {
    const idx = i++;
    const handle = handles[idx % handles.length];
    const site = SITES[Math.floor(idx / handles.length)];
    const t0 = clock();
    let verdict = 'error', detail = '';
    try {
      const r = await checkHandleSite(site, handle);
      const unreadable = r.res.ok && r.res.json === undefined && r.res.text !== '';
      const saysAbsent = site.missing ? site.missing(r.res) : r.res.status === 404;
      const unexplained = !r.found && !saysAbsent && !r.res.ok;
      // The module's own rule: a page that did not answer is a failed check, so
      // pageError has to be part of the harness's verdict or the harness reports
      // an absence the tool never claimed.
      const err = r.pageError || r.res.error || (unexplained ? `HTTP ${r.res.status}` : null) || (unreadable ? 'not json' : null);
      verdict = r.found ? 'exists' : (err ? 'error' : 'absent');
      detail = err || `HTTP ${r.res.status}`;
    } catch (err) { detail = String(err && err.message || err); }
    rows.push({ handle, site: site.id, ms: Math.round(clock() - t0), verdict, detail });
  }
};
await Promise.all([worker(), worker(), worker(), worker()]);
const t = new Date().toISOString();
console.log(JSON.stringify({ at: t, handles: handles.length, sites: SITES.length, checks: rows.length, rows }, null, 0));
