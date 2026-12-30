// Measure what a reader actually gets: contrast of every text run against the colour
// behind it, the vertical gaps between blocks, how much of each panel is unused, and
// whether the pictures load. Numbers, so a fix can be checked rather than argued.
//
//   node scripts/measure_page.mjs http://127.0.0.1:8190/index.html 1440 out.json
import { chromium } from 'playwright-core';
import { marker, tagged, closeAndReap } from './reaper.mjs';
import { existsSync, writeFileSync } from 'node:fs';

const url = process.argv[2] || 'http://127.0.0.1:8190/index.html';
const width = Number(process.argv[3] || 1440);
const out = process.argv[4] || '/tmp/measure.json';
const dark = process.argv[5] === 'dark';
const CHROME = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find((p) => existsSync(p));
const tag = marker();
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: tagged([], tag) });
const page = await browser.newPage({ viewport: { width, height: 900 } });
if (dark) await page.addInitScript(() => { try { localStorage.setItem('theme', 'dark'); } catch (e) {} });
await page.goto(url, { waitUntil: 'networkidle' });
// Lazy images below the fold never load until they are near the viewport, and an
// image that has not loaded reads as broken. Walk the page first.
await page.evaluate(async () => {
  const step = Math.round(window.innerHeight * 0.8);
  for (let y = 0; y < document.body.scrollHeight; y += step) {
    window.scrollTo(0, y);
    await new Promise((r) => setTimeout(r, 120));
  }
  window.scrollTo(0, 0);
});
await page.waitForTimeout(600);

const data = await page.evaluate(() => {
  const parse = (c) => {
    const m = String(c).match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const parts = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  };
  const over = (fg, bg) => {
    const a = fg.a ?? 1;
    return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
  };
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1]; return (hi + 0.05) / (lo + 0.05); };
  const backgroundOf = (el) => {
    let node = el, stack = [];
    while (node && node !== document.documentElement) {
      const bg = parse(getComputedStyle(node).backgroundColor);
      if (bg && bg.a > 0) { stack.push(bg); if (bg.a === 1) break; }
      node = node.parentElement;
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = stack.length - 1; i >= 0; i--) base = over(stack[i], base);
    return base;
  };
  const path = (el) => {
    const bits = [];
    let n = el;
    while (n && n !== document.body && bits.length < 4) {
      const cls = (n.className || '').toString().split(/\s+/).filter(Boolean)[0];
      bits.unshift(n.tagName.toLowerCase() + (cls ? '.' + cls : ''));
      n = n.parentElement;
    }
    return bits.join('>');
  };

  const texts = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const raw = node.textContent.trim();
    if (!raw) continue;
    const el = node.parentElement;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    const color = parse(style.color);
    if (!color) continue;
    const bg = backgroundOf(el);
    const painted = over(color, bg);
    const size = parseFloat(style.fontSize);
    const weight = Number(style.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    texts.push({ path: path(el), text: raw.slice(0, 60), color: style.color, bg: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
      ratio: Number(ratio(painted, bg).toFixed(2)), size, weight, large, need: large ? 3 : 4.5 });
  }

  // Vertical gaps between consecutive blocks of the page's own structure.
  const blocks = [...document.querySelectorAll('main > section, main > div > section, main > *')]
    .map((el) => ({ el, r: el.getBoundingClientRect() })).filter((b) => b.r.height > 0);
  const gaps = [];
  for (let i = 1; i < blocks.length; i++) {
    const gap = Math.round(blocks[i].r.top - blocks[i - 1].r.bottom);
    if (gap > 0) gaps.push({ between: (blocks[i - 1].el.id || blocks[i - 1].el.className || blocks[i - 1].el.tagName) + ' -> ' + (blocks[i].el.id || blocks[i].el.className || blocks[i].el.tagName), gap });
  }
  const sectionGaps = [...document.querySelectorAll('main section')].map((el) => {
    const s = getComputedStyle(el);
    return { id: el.id || el.className, paddingTop: parseFloat(s.paddingTop), paddingBottom: parseFloat(s.paddingBottom), height: Math.round(el.getBoundingClientRect().height) };
  });

  // Panels whose content leaves a third or more of the width unused.
  const panels = [...document.querySelectorAll('.mod, .sys-card, .sheet, .side, .cost, .sys-verdict, figure, .stat, .mods article')].map((el) => {
    const box = el.getBoundingClientRect();
    const kids = [...el.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 0);
    if (!kids.length) return null;
    const used = Math.max(...kids.map((r) => r.right)) - Math.min(...kids.map((r) => r.left));
    return { selector: path(el), panel: Math.round(box.width), used: Math.round(used), unusedPct: Math.round((1 - used / box.width) * 100) };
  }).filter(Boolean).filter((p) => p.unusedPct >= 33);

  // How much of each section's own box its content actually fills.
  const sectionFill = [...document.querySelectorAll('main section')].map((el) => {
    const box = el.getBoundingClientRect();
    const kids = [...el.querySelectorAll(':scope > .sys-wrap > *, :scope > .wrap > *, :scope > *')]
      .map((c) => c.getBoundingClientRect()).filter((r) => r.width > 1 && r.height > 1);
    if (!kids.length) return null;
    const left = Math.min(...kids.map((r) => r.left)), right = Math.max(...kids.map((r) => r.right));
    const top = Math.min(...kids.map((r) => r.top)), bottom = Math.max(...kids.map((r) => r.bottom));
    return { id: el.id || el.className, width: Math.round(box.width), contentWidth: Math.round(right - left),
      unusedRightPct: Math.round(((box.right - right) / box.width) * 100),
      contentHeight: Math.round(bottom - top), sectionHeight: Math.round(box.height),
      emptyBottomPct: Math.round(((box.bottom - bottom) / box.height) * 100) };
  }).filter(Boolean);

  const images = [...document.images].map((img) => ({ src: img.currentSrc.split('/').slice(-1)[0], natural: img.naturalWidth, alt: img.alt || '', loading: img.loading }));

  return { texts, gaps, sectionGaps, panels, sectionFill, images, docHeight: document.documentElement.scrollHeight, sections: [...document.querySelectorAll('main section')].map((s) => s.id || s.className) };
});

writeFileSync(out, JSON.stringify(data, null, 1));
const fails = data.texts.filter((t) => t.ratio < t.need);
console.log(`viewport ${width}: ${data.texts.length} text runs, ${fails.length} below the ratio they need`);
for (const f of fails.sort((a, b) => a.ratio - b.ratio).slice(0, 15)) console.log(`  ${f.ratio}:1 (needs ${f.need}) ${f.size}px ${f.path}  "${f.text}"  ${f.color} on ${f.bg}`);
console.log(`gaps over 120px: ${data.gaps.filter((g) => g.gap > 120).length}`);
for (const g of data.gaps.filter((g) => g.gap > 120)) console.log(`  ${g.gap}px ${g.between}`);
console.log(`sections leaving a third or more of their width unused: ${data.sectionFill.filter((s) => s.unusedRightPct >= 33).length}`);
for (const s of data.sectionFill.filter((x) => x.unusedRightPct >= 33 || x.emptyBottomPct >= 33)) console.log(`  ${s.id}: right ${s.unusedRightPct}% unused, bottom ${s.emptyBottomPct}% empty (content ${s.contentWidth}x${s.contentHeight} in ${s.width}x${s.sectionHeight})`);
console.log(`panels with a third or more unused: ${data.panels.length}`);
for (const p of data.panels) console.log(`  ${p.unusedPct}% unused (${p.used}/${p.panel}) ${p.selector}`);
console.log(`images: ${data.images.length}, broken: ${data.images.filter((i) => !i.natural).length}, missing alt: ${data.images.filter((i) => !i.alt).length}`);
console.log(`page height ${data.docHeight}px; sections: ${data.sections.join(', ')}`);
await closeAndReap(browser, tag);
