import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto("file:///tmp/land/loghawk3/index.html", { waitUntil: "load" });
await p.waitForTimeout(400);
const y = await p.evaluate(() => Math.round(document.getElementById("mech-hud").getBoundingClientRect().top + window.scrollY));
// the state before the fix: the variable was never set, so the bar stuck at top 0
await p.evaluate(() => document.documentElement.style.setProperty("--hud-top", "0px"));
await p.evaluate((y) => window.scrollTo({ top: y + 500, behavior: "instant" }), y);
await p.waitForTimeout(300);
const m = await p.evaluate(() => {
  const bar = document.getElementById("mech-hud").getBoundingClientRect();
  const hd = document.querySelector("header").getBoundingClientRect();
  return { barTop: Math.round(bar.top), barBottom: Math.round(bar.bottom), headerBottom: Math.round(hd.bottom) };
});
console.log("with --hud-top:0px", JSON.stringify(m));
await p.screenshot({ path: "/downloads/loghawk-hud-before-1440.png" });
await b.close();
