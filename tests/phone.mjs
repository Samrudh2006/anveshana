/* The offline parse has to be right about the number before the page claims anything. */
import { readFileSync } from "node:fs";
import { parse } from "../assets/phone.js";

const metadata = JSON.parse(readFileSync(new URL("../assets/phone-metadata.json", import.meta.url), "utf8"));
let failed = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed++; console.log("FAIL " + name + ": got " + JSON.stringify(got) + ", want " + JSON.stringify(want)); }
  else console.log("ok   " + name);
}

const his = parse("+91 7013778538", metadata);
check("india number is valid and its type is honestly ambiguous", [his.ok, his.valid, his.region, his.ambiguous], [true, true, "IN", true]);
const us = parse("+1 415 555 2671", metadata);
check("us number parses", [us.ok, us.valid, us.code], [true, true, "+1"]);
const bad = parse("+91 12345", metadata);
check("a 5-digit national part is invalid, not silently accepted", [bad.ok, bad.valid], [true, false]);
const noCc = parse("7013778538", metadata);
check("no country code is refused, not guessed", noCc.ok, false);
const unknown = parse("+999 123456789", metadata);
check("unknown calling code is refused", unknown.ok, false);

console.log(failed ? failed + " checks failed" : "all phone parse checks passed");
process.exit(failed ? 1 : 0);
