// Build a standalone binary from bin/anveshana.mjs with Node's SEA feature.
//
// Run on the platform the binary is for; a SEA binary is the local node
// executable with the bundled script injected, so the build machine has to be
// the target. The workflow runs one job per platform for that reason.
//
//   node scripts/build-sea.mjs --target linux-x64
//   node scripts/build-sea.mjs --target windows-x64 --ext .exe
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};

const target = opt('target', `${process.platform}-${process.arch}`);
const ext = opt('ext', process.platform === 'win32' ? '.exe' : '');
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const out = join('dist', `anveshana-${version}-${target}${ext}`);

mkdirSync('dist', { recursive: true });

// One file, CommonJS, dependency bundled: SEA takes a single script.
execFileSync('npx', ['esbuild', 'bin/anveshana.mjs', '--bundle', '--platform=node',
  '--format=cjs', '--target=node20', '--outfile=dist/anveshana.cjs', '--log-level=warning'],
  { stdio: 'inherit', shell: process.platform === 'win32' });

const seaConfig = {
  main: 'dist/anveshana.cjs',
  output: 'dist/sea-prep.blob',
  disableExperimentalSEAWarning: true,
  useSnapshot: false,
  useCodeCache: false
};
writeFileSync('dist/sea-config.json', JSON.stringify(seaConfig, null, 2));
execFileSync(process.execPath, ['--experimental-sea-config', 'dist/sea-config.json'], { stdio: 'inherit' });

copyFileSync(process.execPath, out);
chmodSync(out, 0o755);

// A signed binary cannot be injected, and macOS arm64 refuses to run unsigned.
if (process.platform === 'darwin') {
  try { execFileSync('codesign', ['--remove-signature', out], { stdio: 'inherit' }); } catch { /* unsigned already */ }
}

const inject = ['postject', out, 'NODE_SEA_BLOB', 'dist/sea-prep.blob',
  '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2'];
if (process.platform === 'darwin') inject.push('--macho-segment-name', 'NODE_SEA');
// On Windows npx is npx.cmd, and execFileSync cannot run a .cmd without a shell.
execFileSync('npx', inject, { stdio: 'inherit', shell: process.platform === 'win32' });

if (process.platform === 'darwin') {
  execFileSync('codesign', ['--sign', '-', out], { stdio: 'inherit' });
}

const bytes = statSync(out).size;
const sha = createHash('sha256').update(readFileSync(out)).digest('hex');
writeFileSync(`${out}.sha256`, `${sha}  ${out.split(/[\\/]/).pop()}\n`);
console.log(`${out}  ${(bytes / 1048576).toFixed(1)} MiB  sha256 ${sha}`);
