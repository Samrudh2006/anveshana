import { chromium } from "playwright-core";
const pages = [
  ["beaconhunter", "docs/index.html"], ["PhishScope", "docs/index.html"], ["sakshi", "docs/index.html"],
  ["ioctrace", "index.html"], ["keyhawk", "docs/index.html"], ["overmatch", "index.html"],
  ["anveshana", "index.html"], ["chainfish", "docs/index.html"], ["dangle", "docs/index.html"],
  ["shruti", "docs/index.html"], ["vajra", "index.html"], ["soc-suite", "index.html"], ["dastavej", "index.html"],
];
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const [from, to] = [Number(process.argv[2] || 0), Number(process.argv[3] || pages.length)];
const rows = [];
for (const [repo, file] of pages.slice(from, to)) {
  for (const w of [390, 1440]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 } });
    try {
      await p.goto(`file:///tmp/land/${repo}/${file}`, { waitUntil: "load" });
      await p.waitForTimeout(500);
      const setup = await p.evaluate(() => {
        const sticky = [];
        for (const el of document.querySelectorAll("body *")) {
          const cs = getComputedStyle(el);
          if ((cs.position === "sticky" || cs.position === "fixed") && el.getBoundingClientRect().top <= 2 && el.getBoundingClientRect().height > 10) {
            sticky.push({ bottom: Math.round(el.getBoundingClientRect().bottom), tag: el.tagName + "." + (el.className || "").toString().slice(0, 24) });
          }
        }
        const ids = [...document.querySelectorAll('nav a[href^="#"], .nav a[href^="#"], header a[href^="#"]')]
          .map((a) => a.getAttribute("href").slice(1)).filter((id) => id && id !== "top" && document.getElementById(id));
        return { headerBottom: Math.max(0, ...sticky.map((s) => s.bottom)), sticky, ids: [...new Set(ids)] };
      });
      const results = [];
      for (const id of setup.ids.slice(0, 3)) {
        await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await p.waitForTimeout(150);
        await p.evaluate((id) => { location.hash = ""; location.hash = "#" + id; }, id);
        // wait for the smooth scroll to actually settle, or the read is mid-flight
        await p.evaluate(async () => {
          let last = -1, stable = 0;
          for (let i = 0; i < 40; i++) {
            await new Promise((r) => setTimeout(r, 80));
            const y = Math.round(window.scrollY);
            if (y === last) { if (++stable >= 3) return; } else { stable = 0; last = y; }
          }
        });
        const m = await p.evaluate((id) => {
          const sec = document.getElementById(id);
          const head = sec.querySelector("h1,h2,h3") || sec;
          const atEnd = Math.round(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight - 3;
          return { top: Math.round(head.getBoundingClientRect().top), atEnd };
        }, id);
        if (!m.atEnd) results.push({ id, air: m.top - setup.headerBottom });
      }
      const worst = results.length ? results.reduce((a, r) => (r.air < a.air ? r : a)) : null;
      rows.push({ repo, w, headerBottom: setup.headerBottom, ids: setup.ids.length, tested: results.length, worst: worst ? `${worst.id}:${worst.air}` : "none", all: results.map((r) => `${r.id}:${r.air}`).join(" ") });
    } catch (e) {
      rows.push({ repo, w, error: String(e).slice(0, 90) });
    }
    await p.close();
  }
}
await b.close();
console.log(JSON.stringify(rows, null, 1));
