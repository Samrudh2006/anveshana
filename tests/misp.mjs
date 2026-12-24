// Record or check the MISP events for the committed case runs.
//
//   node tests/misp.mjs --write   # build docs/interop/misp-events.jsonl
//   node tests/misp.mjs           # fail if the committed file is stale
//
// The cases under docs/interop/cases are real runs of the CLI, kept so the
// export is measured on data a source actually returned rather than on a fixture
// written to make the export look right.

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { toMisp } from '../assets/core/misp.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const caseDir = join(root, 'docs', 'interop', 'cases');
const outPath = join(root, 'docs', 'interop', 'misp-events.jsonl');

const files = readdirSync(caseDir).filter((f) => f.endsWith('.json')).sort();
const events = files.map((file) => toMisp(JSON.parse(readFileSync(join(caseDir, file), 'utf8'))));
const body = events.map((event) => JSON.stringify(event)).join('\n') + '\n';

if (process.argv.includes('--write')) {
  writeFileSync(outPath, body);
  const attributes = events.reduce((n, e) => n + e.Event.Attribute.length, 0);
  console.log(`wrote ${events.length} events, ${attributes} attributes to docs/interop/misp-events.jsonl`);
} else {
  const committed = readFileSync(outPath, 'utf8');
  if (committed !== body) {
    console.error('docs/interop/misp-events.jsonl does not match the export; run node tests/misp.mjs --write');
    process.exit(1);
  }
  console.log(`docs/interop/misp-events.jsonl matches the export (${events.length} events)`);
}
