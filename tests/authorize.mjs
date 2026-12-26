/* The gate has to refuse, and it has to refuse for the right reason. */
import { authorize } from "../assets/core/authorize.js";

let failed = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed++; console.log("FAIL " + name + ": got " + JSON.stringify(got) + " want " + JSON.stringify(want)); }
  else console.log("ok   " + name);
}
const T = "samrudh2006.github.io";
const at = "2026-12-26T18:30";

check("no declaration is refused", authorize({ target: T }, null).allowed, false);
check("an empty target is refused", authorize({}, { kind: "owner", target: T, at }).allowed, false);
check("an unknown kind is refused", authorize({ target: T }, { kind: "promise", target: T, at }).allowed, false);
check("a declaration for another host is refused",
  authorize({ target: T }, { kind: "owner", target: "example.com", at }).reason.includes("bound to one target"), true);
check("written permission without evidence is refused",
  authorize({ target: T }, { kind: "written-permission", target: T, at, evidence: "" }).allowed, false);
check("a declaration with no timestamp is refused",
  authorize({ target: T }, { kind: "owner", target: T }).allowed, false);
const ok = authorize({ target: T }, { kind: "owner", target: T, at });
check("an owner declaration with a timestamp is allowed", [ok.allowed, ok.kind, ok.at], [true, "owner", at]);
check("the statement names the single host it covers", ok.statement.includes(T) && ok.statement.includes("any other host"), true);

console.log(failed ? failed + " checks failed" : "all authorization checks passed");
process.exit(failed ? 1 : 0);
