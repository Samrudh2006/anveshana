import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
for (const [label, file] of [["BEFORE", "before-tmp.html"], ["AFTER", "index.html"]]) {
  for (const w of [390, 1440]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 } });
    await p.goto(`file:///tmp/land/loghawk3/${file}`, { waitUntil: "load" });
    await p.waitForTimeout(400);
    const out = [];
    for (const id of ["tool", "measured", "install"]) {
      await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await p.waitForTimeout(150);
      await p.evaluate((id) => { location.hash = ""; location.hash = "#" + id; }, id);
      await p.waitForTimeout(1000);
      const m = await p.evaluate((id) => {
        const h = document.getElementById(id).querySelector("h2").getBoundingClientRect();
        const hd = document.querySelector("header").getBoundingClientRect();
        return { t: Math.round(h.top), hb: Math.round(hd.bottom) };
      }, id);
      out.push(`${id}:${m.t}${m.t >= m.hb + 4 ? " clear" : " HIDDEN"}`);
    }
    console.log(label, w, out.join("  "));
    await p.close();
  }
}
await b.close();
