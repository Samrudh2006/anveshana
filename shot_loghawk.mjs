import { chromium } from "playwright-core";
const widths = [320, 360, 390, 768, 1440];
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
for (const w of widths) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 } });
  await page.goto("file:///tmp/land/loghawk3/index.html", { waitUntil: "load" });
  await page.waitForTimeout(600);
  const info = await page.evaluate(() => {
    const wide = [];
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (r.width > window.innerWidth + 1) wide.push((el.tagName + "." + (el.className || "")).slice(0, 60) + " " + Math.round(r.width));
    }
    return { scroll: document.documentElement.scrollWidth, inner: window.innerWidth, wide: wide.slice(0, 5) };
  });
  console.log(w, "scroll", info.scroll, "inner", info.inner, "over", info.scroll > info.inner + 1, info.wide);
  const el = await page.$("#interop");
  if (el) await el.screenshot({ path: `/downloads/loghawk-interop-${w}.png` });
  await page.close();
}
await browser.close();
