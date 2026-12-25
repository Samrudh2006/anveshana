#!/usr/bin/env node
// Anveshana CLI. Same modules as the web app, no browser, no build step.
import { writeFileSync, existsSync, readFileSync, mkdirSync } from 'node:fs';
import { toMisp, dumps } from '../assets/core/misp.js';
import { analyse } from '../assets/core/findings.js';
import { useCache, cacheStats } from '../assets/core/http.js';
import { dirname } from 'node:path';

const argv = process.argv.slice(2);
const cmd = argv[0];
const subject = argv[1];
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? fallback : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true);
};

function usage() {
  console.log(`anveshana - public-record reconnaissance

  anveshana handle <name>   [--json out.json] [--csv out.csv] [--misp out.json] [--resume] [--concurrency 2]
  anveshana domain <domain> [--json out.json] [--misp out.json]
  anveshana email  <email>  [--json out.json] [--misp out.json]
  anveshana phone  <number> [--json out.json] [--misp out.json]
  anveshana ip     <address> [--json out.json] [--misp out.json]
  anveshana bulk   <file>    [--out dir] [--concurrency 2] [--no-cache] [--ttl 900]
                                                   one subject per line; answers are
                                                   cached in .anveshana-cache for 15 minutes

Every finding carries the URL it came from and the time it was read.`);
}


// One place that knows which modules a kind runs. The single-subject path and
// the bulk path both go through it, so a list cannot drift from a single run.
async function collectFor(kind, value, emit) {
  if (kind === 'domain') return (await import('../assets/core/domain.js')).runDomain(value, { emit });
  if (kind === 'email') return (await import('../assets/core/email.js')).runEmail(value, { emit });
  if (kind === 'ip') {
    const { ipGeo, reverseDns, shodanObserved } = await import('../assets/core/ip.js');
    const { rdapIp } = await import('../assets/core/rdap.js');
    const results = await Promise.all([ipGeo(value), reverseDns(value), shodanObserved(value), rdapIp(value)]);
    results.forEach(emit);
    return;
  }
  if (kind === 'phone') {
    const { runPhone } = await import('../assets/core/phone.js');
    return runPhone(value, { emit });
  }
  if (kind === 'asn') {
    const { rdapAsn } = await import('../assets/core/rdap.js');
    emit(await rdapAsn(value));
    return;
  }
  if (kind === 'handle' || kind === 'username') {
    const { runUsername } = await import('../assets/core/username.js');
    const result = await runUsername(value, { emit });
    result.forEach(emit);
    return;
  }
  throw new Error(`no modules for ${kind}`);
}

// A list is the normal shape of real work: a domain and the addresses found on
// it, a set of handles, a column pasted out of a spreadsheet. One subject per
// line, each detected on its own, written out separately so one failure cannot
// cost the rest.
async function runBulk(file, opts) {
  const { detect } = await import('../assets/core/detect.js');
  const { readFileSync: read } = await import('node:fs');
  const lines = read(file, 'utf8').split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  if (!lines.length) {
    console.error(`${file} has no subjects in it: one per line, # starts a comment.`);
    process.exit(1);
  }
  // The same sources are asked about the same infrastructure across a list, so
  // a run over a list caches by default; --no-cache turns it off.
  // A zero TTL is a real request ("do not trust what is on disk"), so it must
  // not be swallowed by a falsy default.
  const ttl = opts.ttl === undefined || opts.ttl === true ? 900 : Number(opts.ttl);
  if (!opts.noCache) useCache(opts.cache || '.anveshana-cache', Number.isFinite(ttl) ? ttl : 900);
  const outDir = opts.out || 'bulk-out';
  mkdirSync(outDir, { recursive: true });
  const concurrency = Math.max(1, Math.min(8, Number(opts.concurrency) || 2));
  const rows = [];
  let done = 0;

  const one = async (raw) => {
    const d = detect(raw);
    if (!d.kind || d.kind === 'empty' || d.kind === 'headers' || d.kind === 'unknown') {
      rows.push({ subject: raw, kind: d.kind || 'unknown', sections: 0, errors: 0, limited: 0, findings: 0, worst: '-', file: '' });
      console.log(`  ${raw}: skipped (${d.kind || 'not recognised'})`);
      return;
    }
    const sections = [];
    let failure = '';
    try {
      await collectFor(d.kind, d.value, (s) => sections.push(s));
    } catch (err) {
      failure = String((err && err.message) || err);
      sections.push({ id: 'error', title: 'Run failed', verdict: 'error', summary: failure, rows: [], sources: [] });
    }
    const findings = analyse({ subject: d.value, sections });
    const payload = { tool: 'anveshana', subject: d.value, kind: d.kind, generatedAt: new Date().toISOString(), findings, sections };
    const safe = d.value.replace(/[^a-z0-9._@-]+/gi, '_').slice(0, 80);
    const path = `${outDir}/${safe}.json`;
    writeFileSync(path, JSON.stringify(payload, null, 2));
    const errors = sections.filter((s) => s.verdict === 'error').length;
    // A rate limit is not the same as a failure and must not read like one:
    // it means "ask again later", not "nothing is there".
    const limited = sections.filter((s) => /rate limit|too many requests|\b429\b/i
      .test(`${s.summary || ''} ${(s.rows || []).map((r) => `${r.value || ''} ${r.note || ''}`).join(' ')}`)).length;
    const worst = findings.length ? findings[0].severity : '-';
    rows.push({ subject: d.value, kind: d.kind, sections: sections.length, errors, limited, findings: findings.length, worst, file: path });
    done += 1;
    const limitedNote = limited ? `, ${limited} rate-limited` : '';
    console.log(`  [${done}/${lines.length}] ${d.value} (${d.kind}): ${sections.length} sections, ${errors} in error${limitedNote}, ${findings.length} finding(s)`);
  };

  console.log(`bulk: ${lines.length} subject(s) from ${file}, ${concurrency} at a time, into ${outDir}/`);
  const queue = [...lines];
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (queue.length) await one(queue.shift());
  }));

  const header = 'subject,kind,sections,errors,rate_limited,findings,worst,file';
  const csv = [header, ...rows.map((r) => [r.subject, r.kind, r.sections, r.errors, r.limited, r.findings, r.worst, r.file]
    .map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))].join('\n');
  writeFileSync(`${outDir}/summary.csv`, `${csv}\n`);
  const failed = rows.filter((r) => r.errors > 0).length;
  const limited = rows.reduce((n, r) => n + (r.limited || 0), 0);
  const recognised = rows.filter((r) => r.file).length;
  const c = cacheStats();
  const cachedLine = c.enabled ? `, ${c.hits} request(s) served from cache of ${c.hits + c.misses}` : '';
  const limitedLine = limited ? `, ${limited} rate-limited (ask again later, not a failure)` : '';
  console.log(`\n${recognised}/${rows.length} recognised, ${failed} with a section in error${limitedLine}${cachedLine}; wrote ${outDir}/summary.csv`);
}

// One entry function, no top-level await: a standalone binary (Node SEA) takes a
// single CommonJS file, and top-level await cannot be bundled into one.
async function main() {
// A list is its own command: it decides the kind of each line itself.
if (cmd === 'bulk') {
  await runBulk(subject, {
    out: flag('out'),
    concurrency: flag('concurrency'),
    cache: typeof flag('cache') === 'string' ? flag('cache') : undefined,
    ttl: flag('ttl'),
    noCache: flag('no-cache') === true
  });
  return;
}

// Asking for help is not an error; having no subject for a real command is.
const askedForHelp = !cmd || cmd === 'help' || cmd === '--help' || cmd === '-h';
if (askedForHelp || !subject) { usage(); process.exit(askedForHelp ? 0 : 1); }

if (cmd === 'phone') {
  try {
    const lp = await import('libphonenumber-js/max');
    globalThis.libphonenumber = lp;
  } catch {
    console.error('phone needs libphonenumber-js: run npm install once in the repo directory.');
    process.exit(2);
  }
}

const sections = [];
const emit = (s) => { sections.push(s); };

await collectFor(cmd, subject, emit);

// ---- output -------------------------------------------------------------

// What the sections mean, decided by named rules over the collected rows.
const findings = analyse({ subject, sections });
const caseData = { tool: 'anveshana', subject, kind: cmd, generatedAt: new Date().toISOString(), findings, sections };

const outJSON = flag('json');
if (outJSON && typeof outJSON === 'string') {
  mkdirSync(dirname(outJSON), { recursive: true });
  writeFileSync(outJSON, JSON.stringify(caseData, null, 2));
}

// --misp writes the same run as one MISP event: the subject, every profile a
// service confirmed, and the records that name something the subject controls.
// Unconfirmed checks are counted in the event comment, not exported.
const outMisp = flag('misp');
if (outMisp && typeof outMisp === 'string') {
  mkdirSync(dirname(outMisp), { recursive: true });
  writeFileSync(outMisp, dumps(caseData));
  console.log(`wrote ${outMisp} (${toMisp(caseData).Event.Attribute.length} attributes)`);
}

for (const s of sections) {
  console.log(`\n[${s.verdict}] ${s.title}: ${s.summary}`);
  for (const r of (s.rows || [])) {
    const value = String(r.value).replace(/\n/g, ' | ');
    console.log(`    ${r.label}: ${value}${r.note ? `  (${r.note})` : ''}`);
  }
}

if (findings.length) {
  console.log(`\n${findings.length} finding(s):`);
  for (const f of findings) {
    console.log(`    [${f.severity}] ${f.id}  ${f.title}`);
    console.log(`              why: ${f.why}`);
  }
}

const requests = sections.reduce((n, s) => n + (s.sources || []).length, 0);
const errors = sections.filter((s) => s.verdict === 'error').length;
console.log(`\n${requests} requests, ${errors} section(s) in error, ${new Date().toISOString()}`);

if (cmd === 'handle') {
  const csvPath = flag('csv');
  if (typeof csvPath === 'string') {
    const accounts = sections.find((s) => s.id === 'username-accounts');
    const lines = ['handle,service,verdict,detail,url,checked_at'];
    for (const row of accounts ? accounts.rows : []) {
      const cells = [subject, row.label, row.verdict || 'note', (row.note || '').replace(/"/g, "'"), row.link || '', new Date().toISOString()];
      lines.push(cells.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','));
    }
    writeFileSync(csvPath, `${lines.join('\n')}\n`);
    console.log(`wrote ${csvPath} (${lines.length - 1} rows)`);
  }
}
}

main().catch((e) => {
  console.error(e && e.message ? e.message : e);
  process.exit(1);
});
