import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
for (const w of [320, 360, 390, 768, 1440]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } });
  await p.goto("file:///tmp/land/loghawk3/index.html", { waitUntil: "load" });
  await p.waitForTimeout(300);
  const r = await p.evaluate(() => ({ h: Math.round(document.querySelector("header").getBoundingClientRect().height), v: getComputedStyle(document.documentElement).getPropertyValue("--hud-top").trim() }));
  console.log(w, JSON.stringify(r));
  await p.close();
}
await b.close();
