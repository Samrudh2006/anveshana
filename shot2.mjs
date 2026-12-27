import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
await p.goto("file:///tmp/land/loghawk3/index.html", { waitUntil: "load" });
await p.evaluate(() => document.querySelector("#interop").scrollIntoView({ block: "start" }));
await p.waitForTimeout(400);
await p.screenshot({ path: "/downloads/loghawk-interop-390-viewport.png" });
await b.close();
