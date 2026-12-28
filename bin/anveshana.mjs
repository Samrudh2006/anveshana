#!/usr/bin/env node
// Anveshana CLI. Same modules as the web app, no browser, no build step.
import { writeFileSync, existsSync, readFileSync, mkdirSync } from 'node:fs';
import { toMisp, dumps } from '../assets/core/misp.js';
import { analyse } from '../assets/core/findings.js';
import { useCache, cacheStats } from '../assets/core/http.js';
import { chainHash } from '../assets/core/hash.js';
import { scan } from '../assets/core/scan.js';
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
  anveshana scan   <host>    --declare owner|written-permission [--evidence "..."] [--json out.json]
                                                   active scan of ONE host you own or may test; the
                                                   declaration is required and is recorded in the output
  anveshana case   <file>    [--html out.html] [--misp out.json]  render a case, or export it to MISP
  anveshana bulk   <file>    [--out dir] [--concurrency 4] [--case case.json] [--no-cache] [--ttl 900]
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
    const { ipGeo, reverseDns, shodanObserved, prefixOverview } = await import('../assets/core/ip.js');
    const { rdapIp } = await import('../assets/core/rdap.js');
    const results = await Promise.all([ipGeo(value), prefixOverview(value), reverseDns(value), shodanObserved(value), rdapIp(value)]);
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
  const { notChecked, reliabilityLine, perSubjectLine } = await import('../assets/core/reliability.js');
  const { sourceLedger, sourceSummary } = await import('../assets/core/sources.js');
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
  // Four at a time: measured on six subjects with a cold cache, 6.3 s at one
  // at a time, 2.0 s at two, 1.3 s at four. Six and eight shave a further
  // third off but buy it by firing more requests at the same keyless services,
  // and those are the ones that rate limit.
  const concurrency = Math.max(1, Math.min(8, Number(opts.concurrency) || 4));
  const rows = [];
  // Every source that did not answer, across the whole list, with its subject.
  const gaps = [];
  // Every section, for the run-level source ledger: the same module the browser
  // uses, so the two surfaces cannot count sources differently.
  const everySection = [];
  let done = 0;

  const one = async (raw) => {
    const d = detect(raw);
    if (!d.kind || d.kind === 'empty' || d.kind === 'headers' || d.kind === 'unknown') {
      rows.push({ subject: raw, kind: d.kind || 'unknown', sections: 0, errors: 0, notChecked: 0, gapText: '',
        asked: 0, answered: 0, noRecord: 0, unanswered: 0, findings: 0, worst: '-', file: '' });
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
    // A check that did not run is not a check that came back negative. The count
    // and the names come from the rows, not from a phrase in the rendered text:
    // the phrase-matching version reported "0 rate-limited" through a run where
    // five sources had answered 403, because the wording had changed under it.
    const missing = notChecked(sections);
    for (const gap of missing) gaps.push({ subject: d.value, ...gap });
    for (const section of sections) everySection.push(section);
    const ledger = sourceLedger(sections);
    const worst = findings.length ? findings[0].severity : '-';
    rows.push({
      subject: d.value, kind: d.kind, sections: sections.length, errors,
      notChecked: missing.length, gapText: missing.map((g) => `${g.source} (${g.reason})`).join('; '),
      asked: ledger.total, answered: ledger.answered.length,
      noRecord: ledger.absent.length, unanswered: ledger.failed.length,
      findings: findings.length, worst, file: path
    });
    done += 1;
    console.log(`  [${done}/${lines.length}] ${d.value} (${d.kind}): ${sections.length} sections, ${errors} in error${perSubjectLine(missing)}, ${findings.length} finding(s)`);
  };

  console.log(`bulk: ${lines.length} subject(s) from ${file}, ${concurrency} at a time, into ${outDir}/`);
  const queue = [...lines];
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (queue.length) await one(queue.shift());
  }));

  // --case writes the whole run as one case file with the same SHA-256 chain
  // the browser workspace keeps: every section of every subject, in order, each
  // hash covering the one before it. A list is one piece of work, so its
  // evidence should be one chain and not a folder of loose files.
  if (opts.case) {
    const now = new Date().toISOString();
    const c = {
      id: `case-${Date.now().toString(36)}`,
      name: opts.name || `${file.split(/[\\/]/).pop()} (${now.slice(0, 10)})`,
      subject: `${rows.filter((r) => r.file).length} subjects from ${file}`,
      createdAt: now,
      updatedAt: now,
      items: [],
      head: null
    };
    for (const row of rows) {
      if (!row.file) continue;
      const payload = JSON.parse(readFileSync(row.file, 'utf8'));
      // The findings go into the chain too: a report that shows only what the
      // sources said, without what the rules concluded, is half the evidence.
      const withFindings = payload.findings && payload.findings.length
        ? [...payload.sections, {
          id: 'findings',
          title: 'Findings',
          verdict: payload.findings.some((f) => f.severity === 'high') ? 'warn' : 'ok',
          summary: `${payload.findings.length} finding(s) from ${payload.sections.length} section(s)`,
          rows: payload.findings.map((f) => ({ label: f.severity, value: f.title, note: `${f.id} - ${f.why}` })),
          data: payload.findings,
          sources: []
        }]
        : payload.sections;
      for (const section of withFindings) {
        const body = {
          seq: c.items.length + 1,
          module: section.id,
          title: section.title,
          verdict: section.verdict,
          summary: section.summary,
          rows: section.rows || [],
          data: section.data || null,
          sources: section.sources || [],
          query: row.subject,
          kind: row.kind,
          addedAt: payload.generatedAt
        };
        const prevHash = c.head || null;
        const hash = await chainHash(prevHash, JSON.parse(JSON.stringify(body)));
        c.items.push({ id: `item-${c.items.length + 1}`, ...body, prevHash, hash });
        c.head = hash;
      }
    }
    const out = { tool: 'anveshana', version: 1, exportedAt: now, case: c };
    writeFileSync(opts.case, JSON.stringify(out, null, 2));
    console.log(`case: ${c.items.length} item(s) from ${rows.filter((r) => r.file).length} subject(s), head ${c.head.slice(0, 16)} -> ${opts.case}`);
  }

  const header = 'subject,kind,sections,errors,not_checked,findings,worst,file,not_checked_sources,'
    + 'sources_asked,sources_answered,sources_no_record,sources_unanswered';
  const csv = [header, ...rows.map((r) => [r.subject, r.kind, r.sections, r.errors, r.notChecked, r.findings, r.worst, r.file, r.gapText,
    r.asked, r.answered, r.noRecord, r.unanswered]
    .map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))].join('\n');
  writeFileSync(`${outDir}/summary.csv`, `${csv}\n`);
  const failed = rows.filter((r) => r.errors > 0).length;
  const recognised = rows.filter((r) => r.file).length;
  const c = cacheStats();
  const cachedLine = c.enabled ? `, ${c.hits} request(s) served from cache of ${c.hits + c.misses}` : '';
  console.log(`\n${recognised}/${rows.length} recognised, ${failed} with a section in error${cachedLine}; wrote ${outDir}/summary.csv`);
  // The line a reader needs when the numbers look thin: which sources did not
  // answer, on how many subjects, and why. "0 findings" means one thing when
  // every source answered and another when four of them refused.
  const gapLine = reliabilityLine(gaps, { subjects: rows.length });
  if (gapLine) console.log(`${gapLine} - ask again later; that is not the same as nothing being there.`);
  // The source-level view, from the same ledger the browser sheet reads: asked,
  // answered, answered "no record", and did not answer are three different things.
  const runLedger = sourceLedger(everySection);
  if (runLedger.total) console.log(sourceSummary(runLedger));
}

// One entry function, no top-level await: a standalone binary (Node SEA) takes a
// single CommonJS file, and top-level await cannot be bundled into one.
async function main() {
// Render a case file into the same self-verifying HTML report the browser
// exports, so a run made on the command line can be handed to someone who does
// not have the tool either.
async function runCase(file, opts) {
  const { buildReportHTML, buildReportJSON } = await import('../assets/core/report.js');
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const c = raw.case || raw;
  if (!c || !Array.isArray(c.items)) {
    console.error(`${file} is not a case file: it has no case.items.`);
    process.exit(1);
  }
  const htmlPath = opts.html || file.replace(/\.json$/i, '') + '.html';

  // One MISP event per subject: a case can hold several subjects, and each one
  // is a separate thing to hand to a sharing platform.
  if (opts.misp) {
    const { toMisp } = await import('../assets/core/misp.js');
    const bySubject = new Map();
    for (const item of c.items) {
      if (!bySubject.has(item.query)) bySubject.set(item.query, { subject: item.query, kind: item.kind, generatedAt: item.addedAt, sections: [] });
      bySubject.get(item.query).sections.push(item);
    }
    const events = [...bySubject.values()].map((data) => toMisp(data));
    writeFileSync(opts.misp, JSON.stringify(events.length === 1 ? events[0] : events, null, 2));
    const attributes = events.reduce((n, e) => n + (e.Event && e.Event.Attribute ? e.Event.Attribute.length : 0), 0);
    console.log(`misp: ${events.length} event(s), ${attributes} attribute(s) -> ${opts.misp}`);
  }
  writeFileSync(htmlPath, buildReportHTML(c, { ok: true, head: c.head, count: c.items.length }));
  writeFileSync(htmlPath.replace(/\.html$/, '') + '.json', JSON.stringify(buildReportJSON(c), null, 2));
  console.log(`${c.items.length} item(s), head ${(c.head || '').slice(0, 16)} -> ${htmlPath}`);
}

// A list is its own command: it decides the kind of each line itself.
if (cmd === 'scan') {
  const kind = flag('declare', null);
  const evidence = flag('evidence', null);
  const at = new Date().toISOString().slice(0, 16);
  const declaration = kind ? { kind, target: subject, at, evidence: evidence === true ? null : evidence } : null;
  let result;
  try {
    result = await scan({ target: subject }, declaration, { timeoutMs: Number(flag('timeout', 1500)) });
  } catch (err) {
    console.error(String(err.message || err));
    process.exit(2);
  }
  const out = flag('json', null);
  if (out && out !== true) writeFileSync(out, JSON.stringify(result, null, 2));
  const reach = result.reachability || {};
  const silence = reach.inconclusive
    ? `\n  ${reach.unanswered} of ${result.scanned_ports} ports gave no answer (${reach.refused} refused): that is an unanswered scan, not a closed host`
    : "";
  console.log(`scan of ${result.host}: ${result.open_ports.length} open of ${result.scanned_ports} ports in ${result.took_ms} ms${silence}`);
  if (result.management_surfaces.length) console.log(`  management surfaces: ${result.management_surfaces.join(", ")}`);
  if (result.certificate) console.log(`  certificate: ${result.certificate.subject} (SANs ${result.certificate.san.length})`);
  console.log(`  ${result.authorised}`);
  console.log(`  limits: ${result.limits}`);
  process.exit(0);
}

if (cmd === 'case') {
  await runCase(subject, {
    html: typeof flag('html') === 'string' ? flag('html') : undefined,
    misp: typeof flag('misp') === 'string' ? flag('misp') : undefined
  });
  return;
}

if (cmd === 'bulk') {
  await runBulk(subject, {
    out: flag('out'),
    concurrency: flag('concurrency'),
    case: typeof flag('case') === 'string' ? flag('case') : undefined,
    name: typeof flag('name') === 'string' ? flag('name') : undefined,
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
