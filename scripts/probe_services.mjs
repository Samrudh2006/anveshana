// Live probe of every handle service: one real handle, one name that cannot exist,
// with an Origin header so the browser path is what gets measured.
//
//   node scripts/probe_services.mjs            # probe and print
//   node scripts/probe_services.mjs --write    # probe and record tests/results/services-probe.json
//
// A service that answers "found" for a name nobody owns is worse than no service:
// it turns found into noise. Those are recorded as wildcard and the guard fails on
// them, so the page has to say so rather than quietly counting them.
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
const OUT = join(ROOT, "tests", "results", "services-probe.json");
const CANDIDATES = ["torvalds", "sindresorhus", "gaearon", "tj", "kentcdodds"];
const FAKE = "anveshana-probe-7f3k9";
const ORIGIN = "https://samrudh2006.github.io";

const { SITES, checkHandleSite } = await import(join(ROOT, "assets", "core", "username.js"));

async function probe(url) {
  const started = Date.now();
  try {
    const res = await fetch(url, { headers: { Origin: ORIGIN, accept: "application/json" }, signal: AbortSignal.timeout(15000) });
    const cors = res.headers.get("access-control-allow-origin");
    return { status: res.status, cors: cors || null, ms: Date.now() - started };
  } catch (error) {
    return { status: null, cors: null, ms: Date.now() - started, error: String(error).slice(0, 120) };
  }
}

const allowed = (cors) => !!cors && (cors === "*" || cors === ORIGIN);

const entries = [];
for (const site of SITES) {
  // Which handle exists differs by service, so the probe tries the same short list
  // everywhere and takes the first one the service confirms. A probe that only
  // knows one handle calls a service undecided when the handle was simply absent.
  let REAL = CANDIDATES[0];
  for (const candidate of CANDIDATES) {
    try {
      if ((await checkHandleSite(site, candidate)).found) { REAL = candidate; break; }
    } catch (e) { /* try the next */ }
    await new Promise((r) => setTimeout(r, site.id === "lichess" ? 1500 : 400));
  }
  if (site.id === "lichess") await new Promise((r) => setTimeout(r, 5000));
  let real = await probe(site.url(REAL));
  if (real.status === 429) {
    await new Promise((r) => setTimeout(r, 5000));
    real = await probe(site.url(REAL));
  }
  await new Promise((r) => setTimeout(r, site.id === "lichess" ? 2000 : 1200));
  let fake = await probe(site.url(FAKE));
  if (fake.status === 429) {
    await new Promise((r) => setTimeout(r, 3000));
    fake = await probe(site.url(FAKE));
  }
  // The status alone is not the test: several services answer 200 for any handle
  // and separate real from absent in the body. What matters is what the tool
  // concludes, so the probe asks the tool.
  let realFound = null;
  let fakeFound = null;
  try { realFound = (await checkHandleSite(site, REAL)).found; } catch (e) { realFound = null; }
  try { fakeFound = (await checkHandleSite(site, FAKE)).found; } catch (e) { fakeFound = null; }
  // The condition that matters is the absent side: a service that reports a name
  // nobody owns as found turns "found" into noise. The present side needs a handle
  // that exists on that service, which the sample list may not contain.
  const verdict = !allowed(fake.cors) ? "no-cors"
    : fakeFound !== false ? "wildcard"
    : realFound === true ? "distinct"
    : "absent-side-only";
  entries.push({
    id: site.id, label: site.label, handle: REAL, fake: FAKE,
    real: { status: real.status, ms: real.ms, found: realFound },
    fake: { status: fake.status, ms: fake.ms, found: fakeFound },
    cors: fake.cors, verdict,
  });
  console.log(`${site.id.padEnd(14)} real ${String(real.status).padEnd(4)} found=${String(realFound).padEnd(5)} fake ${String(fake.status).padEnd(4)} found=${String(fakeFound).padEnd(5)} cors ${fake.cors || "-"} -> ${verdict}`);
}

const record = { probed_at: new Date().toISOString(), origin: ORIGIN, fake_handle: FAKE, services: entries };
if (process.argv.includes("--write")) {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(record, null, 2) + "\n");
  console.log(`\nwrote ${OUT}`);
}
const bad = entries.filter((e) => !["distinct", "absent-side-only"].includes(e.verdict));
if (bad.length) console.log(`\n${bad.length} service(s) are not distinct: ${bad.map((e) => e.id + ":" + e.verdict).join(", ")}`);
