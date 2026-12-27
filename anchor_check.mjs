import { chromium } from "playwright-core";
const url = "file:///tmp/land/loghawk3/index.html";
const widths = [390, 1440];
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
for (const w of widths) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } });
  await p.goto(url, { waitUntil: "load" });
  await p.waitForTimeout(500);
  const headerH = await p.evaluate(() => Math.round(document.querySelector("header").getBoundingClientRect().height));
  const hudTop = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--hud-top").trim());
  for (const id of ["tool", "measured", "limits", "install"]) {
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(200);
    await p.evaluate((id) => { location.hash = "#" + id; }, id);
    await p.waitForTimeout(1200);
    const m = await p.evaluate((id) => {
      const sec = document.getElementById(id);
      const head = sec.querySelector("h2") || sec;
      const hr = head.getBoundingClientRect();
      const hd = document.querySelector("header").getBoundingClientRect();
      return { headingTop: Math.round(hr.top), headingBottom: Math.round(hr.bottom), headerBottom: Math.round(hd.bottom) };
    }, id);
    const ok = m.headingTop >= m.headerBottom + 4;
    console.log(w, id.padEnd(9), "heading top", m.headingTop, "header bottom", m.headerBottom, ok ? "CLEAR" : "HIDDEN");
    await p.screenshot({ path: `/downloads/loghawk-anchor-${w}-${id}.png` });
  }
  // the sticky mechanism bar, measured while it is stuck
  await p.evaluate(() => document.getElementById("mechanisms").scrollIntoView({ block: "start" }));
  await p.evaluate(() => window.scrollBy(0, 300));
  await p.waitForTimeout(600);
  const hud = await p.evaluate(() => {
    const bar = document.getElementById("mech-hud").getBoundingClientRect();
    const hd = document.querySelector("header").getBoundingClientRect();
    return { barTop: Math.round(bar.top), barBottom: Math.round(bar.bottom), headerBottom: Math.round(hd.bottom) };
  });
  console.log(w, "hud", JSON.stringify(hud), hud.barTop >= hud.headerBottom - 1 ? "CLEAR" : "UNDER HEADER", "headerH", headerH, "hud-top", hudTop);
  await p.screenshot({ path: `/downloads/loghawk-hud-${w}.png` });
  await p.close();
}
await b.close();
