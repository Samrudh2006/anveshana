// Header analysis, run against a real message stored in the repo.
// Fixture: SpamAssassin public corpus, easy_ham/00254, downloaded from
// https://spamassassin.apache.org/old/publiccorpus/20030228_easy_ham.tar.bz2
// on 2026-12-24. A real 2002 mailing-list message with nine Received hops.
import { readFileSync } from 'node:fs';
const { runHeaders, splitHeaders, parseReceived } = await import('../assets/core/headers.js');
const { detect } = await import('../assets/core/detect.js');

const raw = readFileSync(new URL('./fixtures/easy_ham_00254.eml', import.meta.url), 'utf8');
const sections = runHeaders(raw);
const byId = Object.fromEntries(sections.map((s) => [s.id, s]));

const checks = [];
const check = (name, pass, detail) => { checks.push({ name, pass, detail }); };

check('detected as headers', detect(raw).kind === 'headers', detect(raw).kind);
check('fields parsed', byId['headers-summary'].data.fieldCount === 31, `${byId['headers-summary'].data.fieldCount} fields`);
check('nine hops', byId['headers-path'].data.hops.length === 9, `${byId['headers-path'].data.hops.length} hops`);
check('first public ip', byId['headers-path'].data.originIp === '159.134.112.65', byId['headers-path'].data.originIp);
check('identity flag raised', byId['headers-identity'].verdict === 'risk', byId['headers-identity'].summary);
check('no auth headers reported honestly', byId['headers-auth'].verdict === 'note', byId['headers-auth'].summary.slice(0, 60));

const rec = parseReceived('from mail.example.net (mail.example.net [203.0.113.9]) by mx.example.org with ESMTPS id ABC123; Tue, 1 Apr 2025 10:00:00 +0000');
check('received parser: host', rec.from === 'mail.example.net', rec.from);
check('received parser: ip', rec.fromIp === '203.0.113.9', rec.fromIp);
check('received parser: proto', rec.withProto === 'ESMTPS', rec.withProto);
check('received parser: date', rec.date === '2025-04-01T10:00:00.000Z', rec.date);

const { fields } = splitHeaders('A: 1\nB: two\n\tcontinued\n\nbody');
check('unfolds continuation lines', fields[1].value === 'two continued', fields[1].value);

// --- modern messages: the parser must read the verdicts the servers recorded ---
// Source: Apache Pony Mail mbox export, users@tomcat.apache.org, January 2026,
// https://lists.apache.org/api/mbox.lua?list=users&domain=tomcat.apache.org&date=2026-01
// fetched 2026-12-24. Each fixture is one unmodified message from that export.
const modern = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

const pass = runHeaders(modern('tomcat-2026-01-pass.eml')).find((s) => s.id === 'headers-auth');
check('2026 pass message: dkim pass', pass.data.effective.dkim === 'pass', JSON.stringify(pass.data.effective));
check('2026 pass message: verdict ok', pass.verdict === 'ok', pass.verdict);
check('2026 pass message: two signatures read', pass.data.signatures.filter((x) => x.domain === 'backblaze.com').length === 2, `${pass.data.signatures.length} signatures`);

const fail = runHeaders(modern('tomcat-2026-01-fail.eml')).find((s) => s.id === 'headers-auth');
const failOutcome = fail.data.outcomes.find((o) => o.verdict === 'fail');
check('2026 fail message: a dkim fail recorded', !!failOutcome, JSON.stringify(failOutcome || null));
check('2026 fail message: reason captured', !!(failOutcome && /altered/i.test(failOutcome.reason || '')), failOutcome && failOutcome.reason);
check('2026 fail message: verdict risk', fail.verdict === 'risk', fail.verdict);
check('2026 fail message: mixed stated', fail.data.effective.dkim === 'mixed', fail.data.effective.dkim);

const none = runHeaders(modern('tomcat-2026-01-none.eml')).find((s) => s.id === 'headers-auth');
check('2026 none message: dmarc none read', none.data.effective.dmarc === 'none', JSON.stringify(none.data.effective));

for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}  (${c.detail})`);
const failed = checks.filter((c) => !c.pass).length;
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
