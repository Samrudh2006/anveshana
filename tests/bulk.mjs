// The bulk command: a list of subjects, one per line, each detected and run on
// its own, written out separately, with one summary row per line.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'anveshana-bulk-'));
const list = join(dir, 'list.txt');
writeFileSync(list, ['# comment lines are skipped', 'torvalds', '8.8.8.8', 'this is not a subject!!', ''].join('\n'));

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
};

const out = join(dir, 'out');
let stdout = '';
try {
  stdout = execFileSync('node', ['bin/anveshana.mjs', 'bulk', list, '--out', out, '--concurrency', '2'],
    { encoding: 'utf8', timeout: 180000 });
} catch (err) {
  stdout = String(err.stdout || '') + String(err.stderr || '');
}

check('the bulk run finishes and prints a summary', /recognised/.test(stdout), stdout.trim().split('\n').pop());
check('a summary file is written', existsSync(join(out, 'summary.csv')));
const csv = existsSync(join(out, 'summary.csv')) ? readFileSync(join(out, 'summary.csv'), 'utf8').trim().split('\n') : [];
check('one row per non-comment line', csv.length === 4, `${csv.length - 1} data rows`);
check('the header names the columns',
  csv[0] === 'subject,kind,sections,errors,not_checked,findings,worst,file,not_checked_sources,'
    + 'sources_asked,sources_answered,sources_no_record,sources_unanswered', csv[0]);

const rows = csv.slice(1).map((line) => line.split('","').map((c) => c.replace(/^"|"$/g, '')));
const handle = rows.find((r) => r[0] === 'torvalds');
const ip = rows.find((r) => r[0] === '8.8.8.8');
const junk = rows.find((r) => r[0] === 'this is not a subject!!');

check('a handle is detected as a handle and run', handle && handle[1] === 'username' && Number(handle[2]) > 0, handle && `${handle[1]}, ${handle[2]} sections`);
check('an IP is detected as an IP and run', ip && ip[1] === 'ip' && Number(ip[2]) > 0, ip && `${ip[1]}, ${ip[2]} sections`);
check('a line that is not a subject is skipped, not failed', junk && junk[1] === 'unknown' && junk[7] === '', junk && `${junk[1]} -> ${junk[2]} sections`);

const ipFile = ip ? ip[7] : '';
check('each subject gets its own JSON', ipFile && existsSync(ipFile), ipFile);
if (ipFile && existsSync(ipFile)) {
  const payload = JSON.parse(readFileSync(ipFile, 'utf8'));
  check('the JSON carries the subject, the sections and the findings',
    payload.subject === '8.8.8.8' && Array.isArray(payload.sections) && Array.isArray(payload.findings),
    `${payload.sections.length} sections, ${payload.findings.length} findings`);
}
check('one bad line does not stop the rest', rows.filter((r) => Number(r[2]) > 0).length === 2);
check('a check that did not run is counted apart from an error', rows.every((r) => r[4] !== '' && Number(r[4]) >= 0), rows.map((r) => r[4]).join(','));
// The source columns come from the same ledger the browser sheet reads, so the
// two surfaces cannot count sources differently: every asked source is one of
// answered, answered-no-record, or did-not-answer, and the parts add up.
check('every asked source is counted once, in one of the three outcomes',
  rows.every((r) => Number(r[9]) === Number(r[10]) + Number(r[11]) + Number(r[12])),
  rows.map((r) => `${r[0]}: ${r[9]}=${r[10]}+${r[11]}+${r[12]}`).join(' | '));
check('a subject that was run asked at least one source', rows.filter((r) => Number(r[2]) > 0).every((r) => Number(r[9]) > 0),
  rows.map((r) => `${r[0]}:${r[9]}`).join(','));
check('a skipped subject asked none', rows.filter((r) => r[7] === '').every((r) => Number(r[9]) === 0));

// The count and the names have to agree: a column that says 2 while the names
// column is empty is the same bug as a count that reads zero from a phrase.
check('the count and the named sources agree, row by row',
  rows.every((r) => (Number(r[4]) > 0) === Boolean(r[8] && r[8].trim())), rows.map((r) => `${r[4]}/${r[8]}`).join(' | '));

console.log(`\n${pass}/${pass + fail} bulk checks passed`);
process.exit(fail ? 1 : 0);
