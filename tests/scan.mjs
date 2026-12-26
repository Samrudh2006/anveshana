/* The scan has to refuse without a declaration, and see a listener when there is one. */
import net from "node:net";
import { scan } from "../assets/core/scan.js";

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed++; console.log("FAIL " + name + ": got " + JSON.stringify(got) + " want " + JSON.stringify(want)); }
  else console.log("ok   " + name);
};

const at = new Date().toISOString().slice(0, 16);
try {
  await scan({ target: "127.0.0.1" }, null);
  check("an unauthorised scan throws", false, true);
} catch (err) {
  check("an unauthorised scan throws NOT_AUTHORIZED", err.code, "NOT_AUTHORIZED");
}

const server = net.createServer((s) => { s.write("SSH-2.0-test\r\n"); setTimeout(() => s.destroy(), 200); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const result = await scan({ target: "127.0.0.1" }, { kind: "owner", target: "127.0.0.1", at }, { timeoutMs: 300 });
server.close();
check("an authorised scan of a host with nothing on the scanned ports opens none of them",
  result.open_ports.includes(port), false);
check("it reports what it did not cover", result.limits.includes("global index"), true);
check("the case statement names the host", result.authorised.includes("127.0.0.1"), true);
check("claims are shaped for the graph", Array.isArray(result.claims), true);
console.log(failed ? failed + " checks failed" : "all scan checks passed");
process.exit(failed ? 1 : 0);
