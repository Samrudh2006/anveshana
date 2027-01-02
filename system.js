/* system.js - shared motion for the twelve pages. No library.
   The served HTML is the source of truth: every figure is in the DOM at its real
   value, and every section is visible, before this file does anything.
   Hiding is opt-in: this script arms the page, and one safety net reveals what is on
   screen if an observer never fires. It leaves everything further down to the
   observers, so the stagger below the fold still plays when a reader reaches it. */
(function () {
  document.documentElement.classList.add('js');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) return;

  var root = document.documentElement;
  root.classList.add('mo-armed');

  var EASE = 'cubic-bezier(.2,.6,.2,1)';
  var armed = [];        /* elements that hide until revealed */
  var bars = [];         /* {el, width} */
  var terminals = [];    /* {el, full, height} */
  var rules = [];        /* rules that draw themselves */

  function reveal(el) { if (el) el.classList.add('in'); }
  function finishAll(force) {
    /* The net reveals what is on screen and what is one screen below it, so a
       reader who scrolls still gets the stagger; force reveals the rest, for a
       capture or a stalled frame, so nothing can be caught half-faded. */
    for (var i = 0; i < armed.length; i++) {
      var el = armed[i];
      if (!el || el.classList.contains('in')) continue;
      if (force) { reveal(el); continue; }
      var r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 2) reveal(el);
    }
    if (!force) return;
    root.classList.add('mo-done');
    for (var b = 0; b < bars.length; b++) { bars[b].el.style.transition = 'none'; bars[b].el.style.width = bars[b].width; }
    for (var t = 0; t < terminals.length; t++) terminals[t].el.textContent = terminals[t].full;
    for (var g = 0; g < rules.length; g++) rules[g].classList.add('in');
  }
  function watch(el, fn) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        fn(e.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
    io.observe(el);
  }
  function fmt(v, dec, group) {
    var s = dec ? v.toFixed(dec) : String(Math.round(v));
    if (group) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return s;
  }

  /* 1. hero headline, word by word */
  var h1 = document.querySelector('h1');
  if (h1 && h1.innerHTML.indexOf('<') < 0) {
    var words = h1.textContent.split(/(\s+)/), out = '', n = 0;
    for (var i = 0; i < words.length; i++) {
      if (/^\s+$/.test(words[i]) || !words[i]) { out += words[i]; continue; }
      out += '<span class="mo-w" style="transition-delay:' + Math.min(n * 24, 240) + 'ms">' + words[i] + '</span>';
      n++;
    }
    h1.innerHTML = out;
    var ws = h1.querySelectorAll('.mo-w');
    for (var w = 0; w < ws.length; w++) armed.push(ws[w]);
    requestAnimationFrame(function () { for (var j = 0; j < ws.length; j++) reveal(ws[j]); });
  }

  /* 2. hero rows stagger after the headline */
  var heroRows = document.querySelector('[data-mo="hero-rows"]');
  if (heroRows) {
    var kids = heroRows.children;
    for (var k = 0; k < kids.length; k++) {
      kids[k].classList.add('mo-row');
      kids[k].style.transitionDelay = (200 + k * 55) + 'ms';
      armed.push(kids[k]);
    }
    setTimeout(function () { for (var k2 = 0; k2 < kids.length; k2++) reveal(kids[k2]); }, 60);
  }

  /* 3. figures: they settle, they are never rewritten.
     A digit-by-digit replay was tried and removed: in a screenshot, a print, or
     any stalled frame it can leave a wrong number on screen, and a wrong figure
     is worse than a still one. The served value is the only value. */
  /* figures are never hidden and never faded: a number that is only legible
     once an animation has finished is a number a screenshot can lose. */
  var cs = document.querySelectorAll('[data-count]');
  for (var c2 = 0; c2 < cs.length; c2++) cs[c2].classList.add('mo-fig-static');

  /* 4. bars grow to their measured width */
  var bs = document.querySelectorAll('[data-bar]');
  for (var b2 = 0; b2 < bs.length; b2++) {
    (function (el) {
      var width = el.getAttribute('data-bar') + '%';
      bars.push({ el: el, width: width });
      watch(el, function () {
        el.style.transition = 'none';
        el.style.width = '0%';
        requestAnimationFrame(function () {
          el.style.transition = 'width .45s ' + EASE;
          el.style.width = width;
        });
      });
    })(bs[b2]);
  }

  /* 5. evidence rows in sequence, source column last */
  var rowBlocks = document.querySelectorAll('[data-mo="rows"]');
  for (var r = 0; r < rowBlocks.length; r++) {
    (function (tbl) {
      var rows = tbl.querySelectorAll('tbody tr');
      for (var i2 = 0; i2 < rows.length; i2++) {
        rows[i2].classList.add('mo-row');
        rows[i2].style.transitionDelay = (i2 * 45) + 'ms';
        armed.push(rows[i2]);
      }
      var src = tbl.querySelectorAll('tbody td:last-child');
      for (var s2 = 0; s2 < src.length; s2++) {
        src[s2].classList.add('mo-row');
        src[s2].style.transitionDelay = (rows.length * 45 + 80) + 'ms';
        armed.push(src[s2]);
      }
      watch(tbl, function () {
        var all = tbl.querySelectorAll('.mo-row');
        for (var a = 0; a < all.length; a++) reveal(all[a]);
      });
    })(rowBlocks[r]);
  }

  /* 6. numbered steps, left to right */
  var steps = document.querySelector('[data-mo="steps"]');
  if (steps) {
    var li = steps.children;
    for (var s = 0; s < li.length; s++) {
      li[s].classList.add('mo-row');
      li[s].style.transitionDelay = (s * 90) + 'ms';
      armed.push(li[s]);
    }
    watch(steps, function () { for (var s3 = 0; s3 < li.length; s3++) reveal(li[s3]); });
  }

  /* 7. terminal types its own output, height reserved first */
  var ts = document.querySelectorAll('[data-mo="type"]');
  for (var t2 = 0; t2 < ts.length; t2++) {
    (function (pre) {
      var full = pre.textContent;
      terminals.push({ el: pre, full: full });
      watch(pre, function () {
        /* fractional, not offsetHeight: rounding to a whole pixel here is what
           shifts everything below the terminal by 1px once typing starts. */
        var h = pre.getBoundingClientRect().height;
        pre.style.minHeight = h + 'px';
        var i3 = 0, STEP = 9;
        pre.textContent = '';
        (function tick() {
          if (i3 >= full.length) { pre.textContent = full; return; }
          i3 = Math.min(full.length, i3 + 3);
          pre.textContent = full.slice(0, i3);
          setTimeout(tick, STEP);
        })();
      });
    })(ts[t2]);
  }

  /* 8. comparison sweep on our own column */
  var sw = document.querySelectorAll('[data-mo="sweep"]');
  for (var w2 = 0; w2 < sw.length; w2++) {
    (function (cell) {
      cell.classList.add('mo-sweep');
      watch(cell, function () { cell.classList.add('in'); });
    })(sw[w2]);
  }

  /* 9. any other section: one reveal, once */
  var secs = document.querySelectorAll('section');
  for (var q = 0; q < secs.length; q++) {
    var sec = secs[q];
    if (sec.classList.contains('hero')) continue;
    if (sec.querySelector('[data-mo="rows"],[data-mo="steps"],[data-mo="type"],[data-count],[data-bar],[data-mo="sweep"]')) continue;
    sec.classList.add('mo');
    armed.push(sec);
    watch(sec, function (el) { reveal(el); });
  }


  /* 12. rules draw themselves once, in place */
  var rl = document.querySelectorAll('hr.sys-rule');
  for (var ri = 0; ri < rl.length; ri++) {
    (function (hr) {
      hr.classList.add('mo-rule');
      rules.push(hr);
      watch(hr, function () { hr.classList.add('in'); });
    })(rl[ri]);
  }


  /* 14. reading progress: the page's scroll position, drawn. The only motion on
     this page that is driven by the reader rather than by a timer. */
  (function () {
    var bar = document.createElement('div');
    bar.className = 'read-progress';
    var fill = document.createElement('span');
    bar.appendChild(fill);
    document.body.appendChild(bar);
    var queued = false;
    function paint() {
      queued = false;
      var doc = document.documentElement;
      var max = doc.scrollHeight - window.innerHeight;
      var at = max > 0 ? Math.min(1, Math.max(0, (window.scrollY || doc.scrollTop) / max)) : 0;
      fill.style.transform = 'scaleX(' + at.toFixed(4) + ')';
    }
    function ask() { if (!queued) { queued = true; requestAnimationFrame(paint); } }
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask, { passive: true });
    paint();
  })();

  /* The safety net, declared once and used once. It reveals only what is on screen
     (and one screen below, see finishAll), so a reader who never triggers an
     observer still sees the page, and the stagger below the fold is left to the
     observers rather than finished before anyone scrolls to it.

     This used to fire three times - twice at 450 ms and again at 6 s, each with
     force - so every reveal on the page had finished before a reader reached it.
     The page had a stagger, the code said it had one, and nobody ever saw one.
     A capture or a stalled frame that needs everything revealed calls
     window.finishAllNow() instead of a timer doing it. */
  var NET_MS = 1200;
  window.finishAllNow = function () { finishAll(true); };
  setTimeout(function () { finishAll(false); }, NET_MS);
})();

/* ---------------------------------------------------------------------------
   The interactive layer. It is deliberately outside the motion gate: a reader
   who has asked for less motion still gets the tabs, the sort, the filter and
   the carousel controls, they just move without animation.
   --------------------------------------------------------------------------- */
(function () {
  /* 10. carousel: native scroll, auto-advance every 5.5 s, dots for position.
     No arrow buttons. It pauses on hover and on keyboard focus, never runs under
     prefers-reduced-motion, and the first card is in place before anything moves. */
  var cars = document.querySelectorAll('[data-car]');
  var reduceQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  for (var ci = 0; ci < cars.length; ci++) {
    (function (car) {
      var track = car.querySelector('.track');
      var dotwrap = car.querySelector('.dots');
      if (!track) return;
      function step() {
        var first = track.firstElementChild;
        if (!first) return track.clientWidth;
        var gap = parseFloat(getComputedStyle(track).columnGap || '16') || 16;
        return first.getBoundingClientRect().width + gap;
      }
      var per = 1;
      var pages = 1;
      var dots = [];
      function build() {
        if (!dotwrap) return;
        var st = step();
        per = Math.max(1, Math.round((track.clientWidth + 1) / st));
        pages = Math.max(1, track.children.length - per + 1);
        dotwrap.innerHTML = '';
        dots = [];
        for (var i = 0; i < pages; i++) {
          var b = document.createElement('button');
          b.type = 'button';
          /* Both counts, because they differ and both are true: the cards are numbered
             01 / 06 in the markup while there are four scroll positions for a three-wide
             window. A screen reader hearing "2 of 4" beside a card reading "02 / 06" has
             no way to know they agree, so the label says which cards a position shows. */
          b.setAttribute('aria-label', 'position ' + (i + 1) + ' of ' + pages +
                         ', showing cards ' + (i + 1) + ' to ' + Math.min(i + per, track.children.length) +
                         ' of ' + track.children.length);
          b.addEventListener('click', (function (n) {
            return function () { go(n); hold(); };
          })(i));
          dotwrap.appendChild(b);
          dots.push(b);
        }
      }
      function at() {
        var st = step();
        return st > 0 ? Math.round(track.scrollLeft / st) : 0;
      }
      function sync() {
        var i = Math.min(at(), pages - 1);
        for (var k = 0; k < dots.length; k++) {
          dots[k].setAttribute('aria-current', k === i ? 'true' : 'false');
        }
      }
      function go(i) {
        var st = step();
        track.scrollTo({ left: Math.max(0, i) * st, behavior: reduceQ.matches ? 'auto' : 'smooth' });
      }
      var paused = false;
      var held = 0;
      function hold() { held = Date.now(); }
      function canRun() {
        return !reduceQ.matches && !paused && !document.hidden && (Date.now() - held > 9000);
      }
      var timer = setInterval(function () {
        if (!canRun()) return;
        var next = at() + 1;
        if (next > pages - 1) next = 0;
        go(next);
      }, 5500);
      car.addEventListener('pointerenter', function () { paused = true; });
      car.addEventListener('pointerleave', function () { paused = false; });
      car.addEventListener('focusin', function () { paused = true; });
      car.addEventListener('focusout', function () { paused = false; });
      track.addEventListener('scroll', sync, { passive: true });
      track.addEventListener('pointerdown', hold, { passive: true });
      window.addEventListener('resize', function () { build(); sync(); });
      if (reduceQ.addEventListener) {
        reduceQ.addEventListener('change', function () { if (reduceQ.matches) clearInterval(timer); });
      }
      build();
      sync();
    })(cars[ci]);
  }

  /* 13. tabs: two views of the same measurement. The panels are both in the
     document; with no JS the tab strip is hidden by CSS and both read in full. */
  var tabsets = document.querySelectorAll('[data-tabs]');
  for (var ti = 0; ti < tabsets.length; ti++) {
    (function (set) {
      var tabs = [].slice.call(set.querySelectorAll('[role="tab"]'));
      var panels = tabs.map(function (t) { return document.getElementById(t.getAttribute('aria-controls')); });
      function pick(i) {
        for (var k = 0; k < tabs.length; k++) {
          var on = k === i;
          tabs[k].setAttribute('aria-selected', on ? 'true' : 'false');
          tabs[k].tabIndex = on ? 0 : -1;
          if (panels[k]) panels[k].hidden = !on;
        }
      }
      tabs.forEach(function (t, i) {
        t.addEventListener('click', function () { pick(i); });
        t.addEventListener('keydown', function (e) {
          var n = null;
          if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
          else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
          else if (e.key === 'Home') n = 0;
          else if (e.key === 'End') n = tabs.length - 1;
          if (n === null) return;
          e.preventDefault(); pick(n); tabs[n].focus();
        });
      });
      var narrow = window.matchMedia && window.matchMedia('(max-width:720px)').matches;
      var want = 0;
      if (narrow) {
        for (var q2 = 0; q2 < tabs.length; q2++) if (tabs[q2].hasAttribute('data-narrow-default')) want = q2;
      }
      pick(want);
    })(tabsets[ti]);
  }

  /* 14. filter chips: hide rows and bars, never a total. The count of what is
     shown is written into the chip's own label area by the page, not here. */
  var fsets = document.querySelectorAll('[data-filter]');
  for (var fi = 0; fi < fsets.length; fi++) {
    (function (box) {
      var chips = [].slice.call(box.querySelectorAll('[data-f]'));
      var scope = document.querySelector(box.getAttribute('data-filter'));
      if (!scope) return;
      var items = [].slice.call(scope.querySelectorAll('[data-tag]'));
      function apply(v) {
        items.forEach(function (el) {
          var tags = (el.getAttribute('data-tag') || '').split(/\s+/);
          var show = v === 'all' || tags.indexOf(v) > -1;
          el.hidden = !show;
          el.style.display = show ? '' : 'none';
        });
        chips.forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-f') === v ? 'true' : 'false'); });
      }
      chips.forEach(function (c) { c.addEventListener('click', function () { apply(c.getAttribute('data-f')); }); });
      apply(chips.length ? chips[0].getAttribute('data-f') : 'all');
    })(fsets[fi]);
  }

  /* 15. sortable tables: the button is added here, so a reader with no JS gets
     the plain table and its original order. */
  var tables = document.querySelectorAll('[data-sortable]');
  for (var si = 0; si < tables.length; si++) {
    (function (table) {
      var body = table.tBodies[0];
      if (!body) return;
      var ths = [].slice.call(table.tHead.rows[0].cells);
      ths.forEach(function (th, col) {
        var kind = th.getAttribute('data-sort') || 'text';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'srt';
        btn.innerHTML = th.innerHTML;
        btn.setAttribute('aria-label', 'sort by ' + th.textContent.trim());
        th.textContent = '';
        th.appendChild(btn);
        btn.addEventListener('click', function () {
          var dir = th.getAttribute('aria-sort') === 'ascending' ? -1 : 1;
          ths.forEach(function (o) { o.removeAttribute('aria-sort'); });
          th.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
          var rows = [].slice.call(body.rows);
          rows.sort(function (a, b) {
            var av = a.cells[col].getAttribute('data-v') || a.cells[col].textContent.trim();
            var bv = b.cells[col].getAttribute('data-v') || b.cells[col].textContent.trim();
            if (kind === 'num') { return (parseFloat(av) - parseFloat(bv)) * dir; }
            return av.localeCompare(bv) * dir;
          });
          rows.forEach(function (r) { body.appendChild(r); });
        });
      });
    })(tables[si]);
  }


  /* 14. page furniture: scroll progress, back to top, and a skip target. */
  (function () {
    var bar = document.createElement('div');
    bar.className = 'sys-prog';
    document.body.appendChild(bar);
    var top = document.createElement('button');
    top.className = 'sys-top';
    top.type = 'button';
    top.setAttribute('aria-label', 'back to top');
    top.innerHTML = '\u2191';
    top.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
    document.body.appendChild(top);
    function sync() {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var y = window.scrollY || document.documentElement.scrollTop;
      bar.style.width = (max > 0 ? Math.min(100, (y / max) * 100) : 0) + '%';
      top.setAttribute('data-show', y > 900 ? '1' : '0');
    }
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    sync();
  })();


  /* 15. dark mode: a stored choice, applied before paint by the inline head script. */
  (function () {
    var root = document.documentElement;
    var bar = document.querySelector('.topbar .sys-wrap');
    if (!bar) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sys-theme';
    function paint() {
      var dark = root.getAttribute('data-theme') === 'dark';
      btn.textContent = dark ? '\u2600' : '\u263e';
      btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
      btn.setAttribute('aria-label', dark ? 'switch to light mode' : 'switch to dark mode');
      btn.title = btn.getAttribute('aria-label');
    }
    btn.addEventListener('click', function () {
      var dark = root.getAttribute('data-theme') === 'dark';
      if (dark) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', 'dark');
      try { localStorage.setItem('theme', dark ? 'light' : 'dark'); } catch (e) {}
      paint();
    });
    bar.appendChild(btn);
    paint();
  })();

})();

// Repo facts in the accuracy block: licence, open issues and the last commit are
// claims about the repository, so they are read from the GitHub API when the page
// loads. The values written into the markup are the 24 Dec build's, kept only for
// the case where that call fails - a page stating a stale build time beside fresh
// numbers is the same defect as a stale count, just smaller.
(function () {
  var box = document.querySelector('.sys-facts');
  if (!box) return;
  function set(id, text) { var el = document.getElementById(id); if (el) el.textContent = text; }
  function api(path) {
    return fetch('https://api.github.com/repos/Samrudh2006/anveshana' + path, {
      headers: { Accept: 'application/vnd.github+json' }
    });
  }
  function load() {
    api('').then(function (r) {
      if (!r.ok) return null;
      return r.json();
    }).then(function (j) {
      if (!j) return null;
      set('fact-licence', (j.license && j.license.spdx_id) || 'none stated');
      set('fact-issues', String(j.open_issues_count));
      set('fact-status', '\u00b7 read live just now');
      return api('/commits/main');
    }).then(function (c) {
      if (!c || !c.ok) return null;
      return c.json();
    }).then(function (k) {
      if (!k) return;
      set('fact-commit', k.sha.slice(0, 7) + ' \u00b7 ' + k.commit.committer.date);
    }).catch(function () {
      // Offline or rate-limited: the build-time values stay, and the label says as of when.
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
  else load();
})();

// A tooltip is 260 px wide and hangs off its trigger. Anchored left it pushed the
// document 31 px wide at 1280 and 124 px at 1024 (a horizontal scrollbar on a
// laptop); anchored right it fell off the left edge at 390. Neither anchor is
// right for every trigger, so the offset is measured: keep the tip inside the
// viewport with a 16 px margin, on load and on resize.
(function () {
  function place() {
    var vw = document.documentElement.clientWidth;
    var tips = document.querySelectorAll('.sys-tt .tip');
    for (var i = 0; i < tips.length; i++) {
      var tip = tips[i];
      var box = tip.parentNode.getBoundingClientRect();
      tip.style.left = '0px';
      tip.style.right = 'auto';
      var w = Math.min(tip.getBoundingClientRect().width, vw - 32);
      var want = box.left + box.width / 2 - w / 2;
      var max = vw - 16 - w;
      if (want > max) want = max;
      if (want < 16) want = 16;
      tip.style.left = Math.round(want - box.left) + 'px';
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', place);
  else place();
  window.addEventListener('resize', place);
})();
