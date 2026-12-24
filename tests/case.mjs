// Case workspace check: build a case from a live domain run, verify the hash
// chain, tamper with an item to prove the check catches it, and write a report.
import { writeFileSync } from 'node:fs';
const lp = await import('libphonenumber-js/max');
globalThis.libphonenumber = lp;

const store = await import('../assets/core/case.js');
const { runDomain } = await import('../assets/core/domain.js');
const { buildReportHTML } = await import('../assets/core/report.js');
const { claimValidation } = await import('../assets/core/claims.js');

const sections = await runDomain('github.com');
sections.push(claimValidation('domain'));

const c = store.createCase('Test case: github.com', 'github.com');
for (const s of sections) {
  await store.addItem(c.id, { query: 'github.com', kind: 'domain', section: s });
}
const live = store.getCase(c.id);
console.log(`items: ${live.items.length}, head: ${live.head.slice(0, 16)}`);

const before = await store.verifyChain(live);
console.log(`verify clean case: ok=${before.ok} checked=${before.checked}`);

// Tamper: change one summary and re-run the check.
live.items[3].summary = 'edited after the fact';
const after = await store.verifyChain(live);
console.log(`verify tampered case: ok=${after.ok} broken at item ${after.checked}`);

// Put it back and confirm the chain passes again.
live.items[3].summary = sections[3].summary;
const restored = await store.verifyChain(live);
console.log(`verify restored case: ok=${restored.ok}`);

const html = buildReportHTML(live, restored);
writeFileSync('/tmp/anveshana-report.html', html);
console.log(`report: /tmp/anveshana-report.html (${html.length} bytes)`);
writeFileSync('/tmp/anveshana-case.json', JSON.stringify({ tool: 'anveshana', case: live }, null, 2));
