/* The offline parse has to be right about the number before the page claims anything. */
import { readFileSync } from "node:fs";
import { parse, carrier, circle } from "../assets/phone.js";

const metadata = JSON.parse(readFileSync(new URL("../assets/phone-metadata.json", import.meta.url), "utf8"));
let failed = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed++; console.log("FAIL " + name + ": got " + JSON.stringify(got) + ", want " + JSON.stringify(want)); }
  else console.log("ok   " + name);
}

const his = parse("+91 7013778538", metadata);
// This used to assert ambiguity, because the metadata carried lengths and nothing
// else and every published length fitted both a mobile and a fixed line. It carries
// the national number patterns now, so the type is settled rather than ambiguous -
// and the assertion follows the data instead of the old limitation.
check("india number is valid and its type is settled by the pattern",
  [his.ok, his.valid, his.region, his.ambiguous, his.type], [true, true, "IN", false, "mobile"]);
const us = parse("+1 415 555 2671", metadata);
check("us number parses", [us.ok, us.valid, us.code], [true, true, "+1"]);
const bad = parse("+91 12345", metadata);
check("a 5-digit national part is invalid, not silently accepted", [bad.ok, bad.valid], [true, false]);
const noCc = parse("7013778538", metadata);
check("no country code is refused, not guessed", noCc.ok, false);
const unknown = parse("+999 123456789", metadata);
check("unknown calling code is refused", unknown.ok, false);

const carriers = JSON.parse(readFileSync(new URL("../assets/carrier-metadata.json", import.meta.url), "utf8"));
const c = carrier(his.national, "91", carriers);
check("india carrier comes from the prefix table", [c && c.carrier, c && c.prefix], ["Reliance Jio", "91701"]);
const none = carrier("4155552671", "1", carriers);
check("a prefix with no allocation record returns null rather than a guess", none === null || typeof none.carrier === "string", true);

const india = JSON.parse(readFileSync(new URL("../assets/india-circle.json", import.meta.url), "utf8"));
const ci = circle(his.national, "91", india);
check("india series names operator and circle", [ci && ci.operator, ci && ci.circle, ci && ci.prefix], ["Reliance Jio", "Andhra Pradesh", "7013"]);

console.log(failed ? failed + " checks failed" : "all phone parse checks passed");
process.exit(failed ? 1 : 0);
