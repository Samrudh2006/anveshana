#!/usr/bin/env node
// Anveshana CLI. Same modules as the web app, no browser, no build step.
import { writeFileSync, existsSync, readFileSync, mkdirSync } from 'node:fs';
import { toMisp, dumps } from '../assets/core/misp.js';
import { analyse } from '../assets/core/findings.js';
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

Every finding carries the URL it came from and the time it was read.`);
}

// One entry function, no top-level await: a standalone binary (Node SEA) takes a
// single CommonJS file, and top-level await cannot be bundled into one.
async function main() {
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

let runner;
if (cmd === 'domain') runner = (await import('../assets/core/domain.js')).runDomain(subject, { emit });
else if (cmd === 'email') runner = (await import('../assets/core/email.js')).runEmail(subject, { emit });
else if (cmd === 'ip') {
  const { ipGeo, reverseDns, shodanObserved } = await import('../assets/core/ip.js');
  const { rdapIp } = await import('../assets/core/rdap.js');
  const results = await Promise.all([ipGeo(subject), reverseDns(subject), shodanObserved(subject), rdapIp(subject)]);
  results.forEach(emit);
} else if (cmd === 'phone') {
  const { runPhone } = await import('../assets/core/phone.js');
  runPhone(subject, { emit });
} else if (cmd === 'handle') {
  const { runUsername } = await import('../assets/core/username.js');
  const result = await runUsername(subject, { emit });
  result.forEach(emit);
} else { usage(); process.exit(1); }

if (runner && typeof runner.then === 'function') await runner;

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
