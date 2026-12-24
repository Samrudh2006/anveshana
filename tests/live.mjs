// Live module check. Runs every module against real subjects and prints what
// came back, so a claim in the README can be reproduced with one command.
const lp = await import('libphonenumber-js/max');
globalThis.libphonenumber = lp;

const { runDomain } = await import('../assets/core/domain.js');
const { runEmail } = await import('../assets/core/email.js');
const { runPhone } = await import('../assets/core/phone.js');
const { runUsername } = await import('../assets/core/username.js');
const { ipGeo, reverseDns, shodanObserved } = await import('../assets/core/ip.js');
const { rdapIp } = await import('../assets/core/rdap.js');
const { claimValidation } = await import('../assets/core/claims.js');
const { detect } = await import('../assets/core/detect.js');

const out = {};
const line = (s) => process.stdout.write(`${s}\n`);

function report(name, sections) {
  out[name] = sections.map((s) => ({ id: s.id, verdict: s.verdict, summary: s.summary, rows: (s.rows || []).length, sources: (s.sources || []).length }));
  line(`\n### ${name}`);
  for (const s of sections) {
    line(`  [${s.verdict}] ${s.title}: ${s.summary}`);
    for (const r of (s.rows || []).slice(0, 6)) {
      line(`      ${r.label}: ${String(r.value).slice(0, 120).replace(/\n/g, ' / ')}${r.note ? `  (${String(r.note).slice(0, 90)})` : ''}`);
    }
    if ((s.rows || []).length > 6) line(`      ... ${s.rows.length - 6} more rows`);
    const bad = (s.sources || []).filter((x) => x.error || x.status >= 400);
    for (const b of bad) line(`      ! ${b.url} -> ${b.status} ${b.error || ''}`);
  }
}

const t0 = Date.now();

line('--- detection');
for (const sample of ['example.com', 'sam@example.com', '+91 70137 78538', '8.8.8.8', 'Samrudh2006', 'AS15169', '2001:4860:4860::8888']) {
  line(`  ${sample} -> ${JSON.stringify(detect(sample))}`);
}

report('domain example.com', await runDomain('example.com'));
report('domain github.com', await runDomain('github.com'));
report('email', await runEmail('samrudhdwivedula12@gmail.com'));
report('phone', runPhone('+917013778538'));
report('username', await runUsername('Samrudh2006'));
const ipSections = await Promise.all([ipGeo('8.8.8.8'), reverseDns('8.8.8.8'), shodanObserved('8.8.8.8'), rdapIp('8.8.8.8')]);
report('ip 8.8.8.8', ipSections);
const claims = claimValidation('phone');
report('claims (phone)', [claims]);

const requests = Object.values(out).flat().reduce((n, s) => n + s.sources, 0);
line(`\n--- ${requests} source requests recorded in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
const failures = Object.values(out).flat().filter((s) => s.verdict === 'error');
line(`--- ${failures.length} sections ended in error${failures.length ? `: ${failures.map((f) => f.id).join(', ')}` : ''}`);

const fs = await import('node:fs');
fs.writeFileSync('/tmp/anveshana-live.json', JSON.stringify(out, null, 2));
line('--- wrote /tmp/anveshana-live.json');
