import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto("file:///tmp/land/loghawk3/before-tmp.html", { waitUntil: "load" });
await p.waitForTimeout(400);
const y = await p.evaluate(() => Math.round(document.getElementById("mech-hud").getBoundingClientRect().top + window.scrollY));
await p.evaluate((y) => window.scrollTo({ top: y + 500, behavior: "instant" }), y);
await p.waitForTimeout(300);
const m = await p.evaluate(() => {
  const bar = document.getElementById("mech-hud").getBoundingClientRect();
  const hd = document.querySelector("header").getBoundingClientRect();
  return { barTop: Math.round(bar.top), barBottom: Math.round(bar.bottom), headerBottom: Math.round(hd.bottom) };
});
console.log("BEFORE (HEAD~1)", JSON.stringify(m), m.barTop < m.headerBottom ? "BAR HIDDEN BEHIND HEADER" : "bar clear");
await p.screenshot({ path: "/downloads/loghawk-hud-before-1440.png" });
await p.evaluate(() => { location.hash = "#limits"; });
await p.waitForTimeout(1200);
const a = await p.evaluate(() => {
  const h = document.getElementById("limits").querySelector("h2").getBoundingClientRect();
  const hd = document.querySelector("header").getBoundingClientRect();
  return { headingTop: Math.round(h.top), headerBottom: Math.round(hd.bottom) };
});
console.log("BEFORE anchor #limits", JSON.stringify(a), a.headingTop < a.headerBottom ? "HEADING UNDER HEADER" : "clear");
await p.screenshot({ path: "/downloads/loghawk-anchor-before-1440-limits.png" });
await b.close();
