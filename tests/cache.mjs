// The cache has to be fast, honest and optional.
//
// Fast: a second run over the same list answers most requests from disk.
// Honest: a cached source keeps the timestamp it was really fetched at and
// says it is cached, so nobody mistakes a remembered answer for a live one.
// Optional: --no-cache and a zero TTL both go to the network.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'anveshana-cache-'));
const list = join(dir, 'list.txt');
writeFileSync(list, 'torvalds\n8.8.8.8\n');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
};

const run = (args) => {
  const started = Date.now();
  let out = '';
  try {
    out = execFileSync('node', ['bin/anveshana.mjs', 'bulk', list, ...args], { encoding: 'utf8', timeout: 180000 });
  } catch (err) {
    out = String(err.stdout || '') + String(err.stderr || '');
  }
  return { out, ms: Date.now() - started };
};

const cold = run(['--out', join(dir, 'cold'), '--cache', join(dir, 'cache')]);
check('a cold run goes to the network', /0 request\(s\) served from cache/.test(cold.out), cold.out.trim().split('\n').pop());

const warm = run(['--out', join(dir, 'warm'), '--cache', join(dir, 'cache')]);
const warmLine = warm.out.trim().split('\n').pop();
const hitCount = Number((warmLine.match(/(\d+) request\(s\) served from cache/) || [])[1] || 0);
check('a warm run answers from the cache', hitCount > 0, warmLine);
check('and it is faster than the cold run', warm.ms < cold.ms, `${cold.ms} ms cold, ${warm.ms} ms warm`);

const cachedFile = join(dir, 'warm', '8.8.8.8.json');
const payload = existsSync(cachedFile) ? JSON.parse(readFileSync(cachedFile, 'utf8')) : { sections: [] };
const sources = payload.sections.flatMap((s) => s.sources || []);
const cachedSources = sources.filter((s) => s.cached);
check('a cached source says it is cached', cachedSources.length > 0, `${cachedSources.length} of ${sources.length}`);
check('a cached source keeps the time it was really fetched', cachedSources.every((s) => s.at && Date.parse(s.at) <= Date.now()), cachedSources[0] && cachedSources[0].at);

const off = run(['--out', join(dir, 'off'), '--cache', join(dir, 'cache'), '--no-cache']);
const hitsIn = (text) => Number((text.match(/(\d+) request\(s\) served from cache/) || [])[1] || 0);
check('--no-cache goes to the network', hitsIn(off.out) === 0, off.out.trim().split('\n').pop());

const expired = run(['--out', join(dir, 'ttl'), '--cache', join(dir, 'cache'), '--ttl', '0']);
check('a zero TTL ignores what is on disk', hitsIn(expired.out) === 0, expired.out.trim().split('\n').pop());

rmSync(dir, { recursive: true, force: true });
console.log(`\n${pass}/${pass + fail} cache checks passed`);
process.exit(fail ? 1 : 0);
