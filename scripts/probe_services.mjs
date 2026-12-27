// Live probe of every handle service: one real handle, one name that cannot exist,
// with an Origin header so the browser path is what gets measured.
//
//   node scripts/probe_services.mjs            # probe and print
//   node scripts/probe_services.mjs --write    # probe and record tests/results/services-probe.json
//
// A service that answers "found" for a name nobody owns is worse than no service:
// it turns found into noise. Those are recorded as wildcard and the guard fails on
// them, so the page has to say so rather than quietly counting them.
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
const OUT = join(ROOT, "tests", "results", "services-probe.json");
const CANDIDATES = ["torvalds", "sindresorhus", "gaearon", "tj", "kentcdodds"];

// A service whose population does not overlap that list needs its own handle, or the
// present side is never proven and the guard only covers the half that fails loudly.
// Lichess: "thibault" is the founder's account, and the one Lichess's own API
// documentation uses in its examples.
const KNOWN = { lichess: "thibault" };
const FAKE = "anveshana-probe-7f3k9";
// Lichess allows about one request per second and answers 429 past it, so a full
// sweep of every service can trip its limit before its own turn comes. --only
// probes the named services and merges the result into the existing record, so a
// rate-limited service is measured on its own quiet pass instead of going
// undecided every time the whole set runs.
const onlyArg = process.argv.indexOf("--only");
const ONLY = onlyArg > -1 ? (process.argv[onlyArg + 1] || "").split(",").filter(Boolean) : null;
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
for (const site of SITES.filter((s) => !ONLY || ONLY.includes(s.id))) {
  // Which handle exists differs by service, so the probe tries the same short list
  // everywhere and takes the first one the service confirms. A probe that only
  // knows one handle calls a service undecided when the handle was simply absent.
  let REAL = KNOWN[site.id] || CANDIDATES[0];
  let preFound = null;
  for (const candidate of KNOWN[site.id] ? [KNOWN[site.id]] : CANDIDATES) {
    try {
      const check = await checkHandleSite(site, candidate);
      preFound = check.found;
      if (check.found) { REAL = candidate; break; }
    } catch (e) { /* try the next */ }
    await new Promise((r) => setTimeout(r, site.id === "lichess" ? 4000 : 400));
  }
  const pause = site.id === "lichess" ? 4000 : 400;
  await new Promise((r) => setTimeout(r, pause));
  let real = await probe(site.url(REAL));
  for (let attempt = 0; attempt < 3 && real.status === 429; attempt++) {
    await new Promise((r) => setTimeout(r, 6000));
    real = await probe(site.url(REAL));
  }
  await new Promise((r) => setTimeout(r, site.id === "lichess" ? 4000 : 1200));
  let fake = await probe(site.url(FAKE));
  if (fake.status === 429) {
    await new Promise((r) => setTimeout(r, 3000));
    fake = await probe(site.url(FAKE));
  }
  // The status alone is not the test: several services answer 200 for any handle
  // and separate real from absent in the body. What matters is what the tool
  // concludes, so the probe asks the tool.
  // A 429 or a network failure means the check did not run; it is not evidence that
  // the name is absent, so it is recorded as unmeasured rather than as not-found.
  const measured = (probeResult) => probeResult.status !== null && probeResult.status !== 429;
  let realFound = null;
  let fakeFound = null;
  // One service, one call where it can be helped: a rate-limited service (Lichess
  // allows 1 request per second) turns a duplicate check into a 429, and a 429 is
  // recorded as unmeasured, which is what kept the present side unproven. When the
  // handle is a known one and the pass above already confirmed it, that answer stands.
  if (KNOWN[site.id] && preFound === true) realFound = true;
  else try { realFound = (await checkHandleSite(site, REAL)).found; } catch (e) { realFound = null; }
  try { fakeFound = (await checkHandleSite(site, FAKE)).found; } catch (e) { fakeFound = null; }
  if (!measured(real)) realFound = null;
  if (!measured(fake)) fakeFound = null;
  // The condition that matters is the absent side: a service that reports a name
  // nobody owns as found turns "found" into noise. The present side needs a handle
  // that exists on that service, which the sample list may not contain.
  const verdict = !allowed(fake.cors) ? "no-cors"
    : fakeFound === null ? "undecided"
    : fakeFound !== false ? "wildcard"
    : realFound === true ? "distinct"
    : "absent-side-only";
  const reason = verdict === "undecided"
    ? `the service did not answer the absent-name probe (status ${fake.status}); nothing is proven either way`
    : verdict === "absent-side-only"
      ? (KNOWN[site.id]
          ? `the endpoint answered ${real.status} for ${REAL}, so the account exists, but the tool's own check could not confirm it inside the service's rate limit`
          : "the absent side is proven and no handle from the sample exists on this service")
      : "";
  entries.push({
    id: site.id, label: site.label, handle: REAL, fake: FAKE,
    real: { status: real.status, ms: real.ms, found: realFound },
    fake: { status: fake.status, ms: fake.ms, found: fakeFound },
    cors: fake.cors, verdict, reason,
  });
  console.log(`${site.id.padEnd(14)} real ${String(real.status).padEnd(4)} found=${String(realFound).padEnd(5)} fake ${String(fake.status).padEnd(4)} found=${String(fakeFound).padEnd(5)} cors ${fake.cors || "-"} -> ${verdict}`);
}

let services = entries;
if (ONLY) {
  // Merge into the record that is already there. A service that only answers 429
  // this minute must not erase a pair that was measured: the older verdict stays and
  // the failed re-check is recorded next to it, so the file never reads as proven
  // when the last thing that ran on it was a rate limit.
  let previous = [];
  try { previous = JSON.parse(readFileSync(OUT, "utf8")).services || []; } catch (e) { /* first run */ }
  const PROVEN = ["distinct", "absent-side-only", "wildcard", "no-cors"];
  services = previous.map((old) => {
    const fresh = entries.find((e) => e.id === old.id);
    if (!fresh) return old;
    if (fresh.verdict === "undecided" && PROVEN.includes(old.verdict)) {
      return { ...old, recheck: { at: fresh.real && fresh.real.at ? fresh.real.at : new Date().toISOString(), verdict: fresh.verdict, reason: fresh.reason } };
    }
    return fresh;
  });
  for (const e of entries) if (!services.some((x) => x.id === e.id)) services.push(e);
}
const record = { probed_at: new Date().toISOString(), origin: ORIGIN, fake_handle: FAKE, services };
if (process.argv.includes("--write")) {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(record, null, 2) + "\n");
  console.log(`\nwrote ${OUT}`);
}
const bad = services.filter((e) => !["distinct", "absent-side-only"].includes(e.verdict));
if (bad.length) console.log(`\n${bad.length} service(s) are not distinct: ${bad.map((e) => e.id + ":" + e.verdict).join(", ")}`);
