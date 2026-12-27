import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
for (const [label, file] of [["BEFORE", "before-tmp.html"], ["AFTER", "index.html"]]) {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto(`file:///tmp/land/loghawk3/${file}`, { waitUntil: "load" });
  await p.waitForTimeout(400);
  const info = await p.evaluate(() => {
    const bar = document.getElementById("mech-hud");
    const cs = getComputedStyle(bar);
    const y = Math.round(bar.getBoundingClientRect().top + window.scrollY);
    return { naturalTop: y, top: cs.top, position: cs.position, zIndex: cs.zIndex, hudVar: getComputedStyle(document.documentElement).getPropertyValue("--hud-top").trim(), parentOverflow: getComputedStyle(bar.parentElement).overflow };
  });
  const samples = [];
  for (const delta of [200, 500, 900]) {
    await p.evaluate((t) => window.scrollTo({ top: t, behavior: "instant" }), info.naturalTop + delta);
    await p.waitForTimeout(250);
    const r = await p.evaluate(() => Math.round(document.getElementById("mech-hud").getBoundingClientRect().top));
    samples.push(`+${delta}=${r}`);
  }
  console.log(label, JSON.stringify(info), samples.join(" "));
  await p.close();
}
await b.close();
