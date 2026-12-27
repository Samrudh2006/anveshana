import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
for (const w of [390, 1440]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } });
  await p.goto("file:///tmp/land/loghawk3/index.html", { waitUntil: "load" });
  await p.waitForTimeout(400);
  const y = await p.evaluate(() => Math.round(document.getElementById("mech-hud").getBoundingClientRect().top + window.scrollY));
  await p.evaluate((y) => window.scrollTo({ top: y + 500, behavior: "instant" }), y);
  await p.waitForTimeout(400);
  const m = await p.evaluate(() => {
    const bar = document.getElementById("mech-hud").getBoundingClientRect();
    const hd = document.querySelector("header").getBoundingClientRect();
    return { barTop: Math.round(bar.top), barBottom: Math.round(bar.bottom), headerBottom: Math.round(hd.bottom), scrollY: Math.round(window.scrollY) };
  });
  console.log(w, JSON.stringify(m), m.barTop >= m.headerBottom - 1 && m.barTop < m.headerBottom + 8 ? "STUCK BELOW HEADER" : "CHECK");
  await p.screenshot({ path: `/downloads/loghawk-hud-${w}.png` });
  await p.close();
}
await b.close();
