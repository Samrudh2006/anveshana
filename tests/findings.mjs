// The findings rules, against a real captured lookup.
//
// The fixture is the JSON that `node bin/anveshana.mjs domain example.com --json`
// wrote on 2026-12-25 (tests/fixtures/SOURCES.md records the command and date).
// The mutation checks edit that real output rather than inventing a domain, so
// a rule that fires proves it read the row it says it read.
import { readFileSync } from 'node:fs';
import { analyse, countRules } from '../assets/core/findings.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/example-com-2026-12-25.json', import.meta.url), 'utf8'));
const clone = () => JSON.parse(JSON.stringify(fixture));
const ids = (f) => f.map((x) => x.id);

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
};

check('twelve rules are defined', countRules() === 12, `${countRules()} rules`);

const base = analyse(fixture);
check('the real lookup produces findings', base.length > 0, `${base.length}: ${ids(base).join(', ')}`);
check('a domain with a DMARC policy is not reported as missing one', !ids(base).includes('mail-dmarc-missing'));
check('every finding has a severity, a title and a reason',
  base.every((f) => ['high', 'medium', 'low', 'info'].includes(f.severity) && f.title && f.why));
check('findings are ordered by severity then id',
  base.every((f, i) => i === 0 || (['high', 'medium', 'low', 'info'].indexOf(base[i - 1].severity) < ['high', 'medium', 'low', 'info'].indexOf(f.severity)
    || (base[i - 1].severity === f.severity && base[i - 1].id <= f.id))));
check('the same input gives the same output', JSON.stringify(analyse(fixture)) === JSON.stringify(base));

// Each mutation changes one row of the real output and expects one new finding.
// The row says "missing", which is the resolver having answered that the record
// is not there. Deleting the row is not the same thing any more: no row means no
// answer, and a finding has to be raised on an answer.
const noSpf = clone();
noSpf.sections.find((s) => s.id === 'dns-mail').rows
  .find((r) => String(r.label).toLowerCase() === 'spf').value = 'missing';
check('an SPF row that says "missing" raises no-SPF', ids(analyse(noSpf)).includes('mail-no-spf'));

// The same shape for the three checks that a failed lookup must not turn into a
// finding: an unanswered question is not a negative answer.
const spfUnknown = clone();
spfUnknown.sections.find((s) => s.id === 'dns-mail').rows
  .find((r) => String(r.label).toLowerCase() === 'spf').value = 'unknown: the TXT lookup did not answer (HTTP 500)';
check('an SPF row that says the lookup failed raises nothing', !ids(analyse(spfUnknown)).includes('mail-no-spf'), ids(analyse(spfUnknown)).join(', '));

const dmarcUnknown = clone();
dmarcUnknown.sections.find((s) => s.id === 'dns-mail').rows
  .find((r) => String(r.label).toLowerCase() === 'dmarc').value = 'unknown: the _dmarc TXT lookup did not answer (HTTP 500)';
check('a DMARC row that says the lookup failed raises nothing', !ids(analyse(dmarcUnknown)).includes('mail-dmarc-missing'), ids(analyse(dmarcUnknown)).join(', '));

const dnssecUnknown = clone();
dnssecUnknown.sections.find((s) => s.id === 'dns-dnssec').rows
  .find((r) => String(r.label).toLowerCase().startsWith('ds at parent')).value = 'unknown: HTTP 500';
check('a DS row that says the lookup failed raises nothing', !ids(analyse(dnssecUnknown)).includes('dns-no-dnssec'), ids(analyse(dnssecUnknown)).join(', '));

// The domain fixture has no Gravatar section, so this one is synthetic: the rule
// reads a single row and that is all it needs.
const gravatar = (value) => ({ sections: [
  { id: 'subject', value: 'someone@example.com' },
  { id: 'email-gravatar', title: 'Gravatar', rows: [{ label: 'MD5', value: 'abc' }, { label: 'Result', value }] }
] });
check('a Gravatar row that says the lookup failed raises nothing', !ids(analyse(gravatar('unknown: HTTP 429'))).includes('id-gravatar'));
check('a Gravatar row that says the profile exists raises the finding', ids(analyse(gravatar('profile exists'))).includes('id-gravatar'));

// The reverse-DNS rule has the same two shapes: the resolver saying there is no
// PTR, and the resolver not answering at all.
const ptr = (value) => ({ sections: [
  { id: 'subject', value: '203.0.113.9' },
  { id: 'ip-ptr', title: 'Reverse DNS', rows: [{ label: 'PTR', value }] }
] });
check('a PTR row that says none is published raises the finding', ids(analyse(ptr('none published'))).includes('ip-no-ptr'));
check('a PTR row that says the query failed raises nothing', !ids(analyse(ptr('unknown: the PTR query did not answer (HTTP 500)'))).includes('ip-no-ptr'));

const overBudget = clone();
overBudget.sections.find((s) => s.id === 'spf-budget').rows[0].value = '12 lookups';
check('a 12-lookup SPF raises the budget finding', ids(analyse(overBudget)).includes('mail-spf-budget'));

const dmarcNone = clone();
dmarcNone.sections.find((s) => s.id === 'dns-mail').rows
  .find((r) => r.label === 'DMARC').value = 'p=none';
check('p=none raises the monitoring-only finding', ids(analyse(dmarcNone)).includes('mail-dmarc-none'));

const signed = clone();
signed.sections.find((s) => s.id === 'dns-dnssec').rows[0].value = '1';
check('a signed zone does not raise the DNSSEC finding', !ids(analyse(signed)).includes('dns-no-dnssec'));

const onlyWeb = clone();
onlyWeb.sections.find((s) => s.id === 'ip-ports').rows[0].value = '80, 443';
check('only 80 and 443 raises nothing about ports', !ids(analyse(onlyWeb)).includes('net-uncommon-ports'));

console.log(`\n${pass}/${pass + fail} findings checks passed`);
process.exit(fail ? 1 : 0);
