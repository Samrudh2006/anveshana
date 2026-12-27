import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
for (const w of [320, 390, 1440]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } });
  await p.goto("file:///tmp/land/loghawk3/index.html", { waitUntil: "load" });
  await p.waitForTimeout(300);
  const out = [];
  for (const id of ["tool", "measured", "install", "limits"]) {
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await p.waitForTimeout(120);
    await p.evaluate((id) => { location.hash = ""; location.hash = "#" + id; }, id);
    await p.waitForTimeout(900);
    const m = await p.evaluate((id) => {
      const h = document.getElementById(id).querySelector("h2").getBoundingClientRect();
      const hd = document.querySelector("header").getBoundingClientRect();
      return { t: Math.round(h.top), hb: Math.round(hd.bottom), atEnd: Math.round(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight - 2 };
    }, id);
    out.push(`${id}:${m.t}(${m.t - m.hb}px air${m.atEnd ? ", page end" : ""})`);
  }
  console.log(w, out.join("  "));
  if (w === 390) { await p.evaluate(() => { location.hash = "#measured"; }); await p.waitForTimeout(900); await p.screenshot({ path: "/downloads/loghawk-anchor-390-measured.png" }); }
  await p.close();
}
await b.close();
