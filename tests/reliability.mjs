// The count of checks that did not run, and the names of the sources that did
// not answer. Fixtures, not the network: the point is the derivation, and a live
// run cannot be made to refuse on demand.
import { notChecked, reliabilityLine, perSubjectLine } from '../assets/core/reliability.js';

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
};

const section = (rows, extra = {}) => ({ id: 'username-accounts', title: 'Accounts found', verdict: 'warn', rows, ...extra });

// A refused source, a source that answered no, and a source that answered yes.
const mixed = section([
  { label: 'Hacker News', value: 'check failed (HTTP 403)' },
  { label: 'GitHub', value: 'account found' },
  { label: 'Reddit', value: 'no account' }
]);
const found = notChecked([mixed]);
check('a refused check is counted', found.length === 1, JSON.stringify(found));
check('the source is named', found[0] && found[0].source === 'Hacker News', found[0] && found[0].source);
check('the reason is carried, not just the count', found[0] && found[0].reason === 'HTTP 403', found[0] && found[0].reason);
check('an account found is not a gap', !found.some((f) => f.source === 'GitHub'));
check('an answer of "no account" is not a gap', !found.some((f) => f.source === 'Reddit'));

// The wording of the failure must not decide whether it is counted. The version
// this replaced matched /rate limit|429/ against the rendered text, so a 403 or a
// reworded summary silently counted as zero.
const reworded = section([{ label: 'Hacker News', value: 'check failed (HTTP 403)' }]);
const phrased = section([{ label: 'Hacker News', value: 'check failed (rate limit, 429)' }]);
check('the count does not depend on how the failure is worded',
  notChecked([reworded]).length === notChecked([phrased]).length, `${notChecked([reworded]).length} vs ${notChecked([phrased]).length}`);

// A section that failed before it could ask anything is a gap too.
const thrown = { id: 'ip-geo', title: 'Address and network', verdict: 'error', summary: 'fetch failed: ETIMEDOUT', rows: [] };
const fromSection = notChecked([thrown]);
check('a section that failed as a whole is counted', fromSection.length === 1, JSON.stringify(fromSection));
check('and its own summary is the reason', fromSection[0] && /ETIMEDOUT/.test(fromSection[0].reason), fromSection[0] && fromSection[0].reason);

// Nothing missing is an empty list and an empty line, not "0 could not be checked".
check('a clean run yields no gaps', notChecked([section([{ label: 'GitHub', value: 'account found' }])]).length === 0);
check('a clean run prints nothing', reliabilityLine([]) === '' && perSubjectLine([]) === '', JSON.stringify([reliabilityLine([]), perSubjectLine([])]));
check('missing input does not throw', notChecked([]).length === 0 && notChecked(undefined).length === 0);
check('a row without a string value does not throw', notChecked([section([{ label: 'x', value: null }, null])]).length === 0);

// The line for a whole list: which source cost the most subjects, read first.
const entries = [
  { subject: 'a', source: 'Hacker News', reason: 'HTTP 403' },
  { subject: 'b', source: 'Hacker News', reason: 'HTTP 403' },
  { subject: 'a', source: 'DEV.to', reason: 'response was not JSON' }
];
const line = reliabilityLine(entries, { subjects: 3 });
check('the line says how many subjects lost a check', /on 2 of 3 subjects/.test(line), line);
check('the line names the source and the reason', /Hacker News \(HTTP 403\)/.test(line), line);
check('the line counts the subjects a source cost', /Hacker News \(HTTP 403\) on 2/.test(line), line);
check('the biggest gap is named first', line.indexOf('Hacker News') < line.indexOf('DEV.to'), line);
check('a single subject is not counted as "on 1"', !/on 1$/.test(reliabilityLine([entries[0]], { subjects: 1 })));

const many = Array.from({ length: 7 }, (_, i) => ({ subject: 'a', source: `Source ${i}`, reason: 'HTTP 500' }));
const capped = reliabilityLine(many, { subjects: 1 });
check('the line caps the names and says how many are left', /and 3 more sources/.test(capped), capped);

const per = perSubjectLine(entries.map((e) => ({ source: e.source, reason: e.reason })));
check('the per-subject note leads with the count', /^, 2 could not be checked: /.test(per), per);
check('the same source named twice in one subject is one gap', /^, 2 could not be checked: /.test(perSubjectLine([entries[0], entries[0], entries[2]].map((e) => ({ source: e.source, reason: e.reason })))), perSubjectLine([entries[0], entries[0], entries[2]].map((e) => ({ source: e.source, reason: e.reason }))));
const five = Array.from({ length: 5 }, (_, i) => ({ source: `Source ${i}`, reason: 'HTTP 500' }));
check('the per-subject note caps at three names', /and 2 more$/.test(perSubjectLine(five)), perSubjectLine(five));

console.log(`\n${pass}/${pass + fail} reliability checks passed`);
process.exit(fail ? 1 : 0);
