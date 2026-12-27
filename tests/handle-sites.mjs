// The handle module's per-site rules, offline.
//
// A site that answers "no such account" with something other than a 404 has to say
// so, or its answer is read as a failed check: Codeforces returns HTTP 400 with
// {"status":"FAILED","comment":"handles: User with handle X not found"}, and read
// as an error every invented handle was reported as "could not check" instead of
// "no account". A site that documents a rate limit has to declare it, or a bulk run
// fires every handle at it at once and earns a 429 for each.
import { SITES } from '../assets/core/username.js';

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
};
const site = (id) => SITES.find((s) => s.id === id);

const cf = site('codeforces');
const notFound = { status: 400, ok: false, text: '{"status":"FAILED","comment":"handles: User with handle zzq not found"}' };
const other400 = { status: 400, ok: false, text: '{"status":"FAILED","comment":"handles: something else"}' };
const ok200 = { status: 200, ok: true, text: '{"status":"OK","result":[{"handle":"torvalds"}]}' };
check('Codeforces: a 400 "not found" is an absence', cf.missing(notFound) === true);
check('Codeforces: another 400 is not an absence', cf.missing(other400) === false);
check('Codeforces: a 200 is not an absence', cf.missing(ok200) === false);

const lichess = site('lichess');
const codewars = site('codewars');
check('Lichess declares the one-per-second limit', (lichess.minIntervalMs || 0) >= 1000, `${lichess.minIntervalMs} ms`);
check('Codewars declares its limit', (codewars.minIntervalMs || 0) >= 200, `${codewars.minIntervalMs} ms`);

const ids = SITES.map((s) => s.id);
check('every site has a unique id', new Set(ids).size === ids.length, `${ids.length} sites`);
const noRule = SITES.filter((s) => typeof s.missing !== 'function').map((s) => s.id);
check('every site says how it reports an absence', noRule.length === 0, noRule.join(', ') || 'all declared');
const badUrl = SITES.filter((s) => !/^https:\/\//.test(s.url('probe'))).map((s) => s.id);
check('every site is fetched over https', badUrl.length === 0, badUrl.join(', ') || 'all https');

console.log(`\n${pass}/${pass + fail} handle-site checks passed`);
process.exit(fail ? 1 : 0);
