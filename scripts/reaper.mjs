// Every browser this repository opens carries a marker, and every close reaps
// whatever is left carrying it.
//
// browser.close() ends the session; it does not guarantee the process tree is
// gone, and a run killed at its timeout leaves the whole tree behind. Those
// orphans are invisible in the repository that made them - the failure lands on
// whichever lane runs next, as a guard that hangs for a hundred seconds and
// looks broken. So: a unique switch on the command line identifies our browser,
// and close() kills anything still matching it.
import { execFileSync } from 'node:child_process';

export function marker() {
  return 'anveshana-reap-' + process.pid + '-' + Date.now();
}

export function args(extra = []) {
  return ['--no-sandbox', ...extra];
}

export function tagged(extra, tag) {
  return args([...extra, '--anveshana-reaper=' + tag]);
}

/** Kill anything still carrying this run's marker, children first. Returns how many. */
export function reap(tag) {
  let out = '';
  try {
    out = execFileSync('pgrep', ['-f', tag], { encoding: 'utf8' });
  } catch (e) {
    return 0; // pgrep exits non-zero when nothing matches, which is the good case
  }
  const pids = out.split(/\s+/).filter(Boolean).map(Number).filter((p) => p && p !== process.pid);
  for (const pid of pids) {
    try { execFileSync('pkill', ['-KILL', '-P', String(pid)]); } catch (e) { /* no children */ }
    try { process.kill(pid, 'SIGKILL'); } catch (e) { /* already gone */ }
  }
  if (pids.length) console.log('reaped ' + pids.length + ' browser process(es) left by ' + tag);
  return pids.length;
}

/** Close a browser and reap its tree, even if close() throws. */
export async function closeAndReap(browser, tag) {
  try {
    if (browser) await browser.close();
  } finally {
    reap(tag);
  }
}
