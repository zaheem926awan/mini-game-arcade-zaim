/**
 * Neo Arcade Vault - motion system (no dependencies).
 *
 * Adapted, in a more careful form, from the techniques in the reference page: scroll-triggered
 * reveals, word-by-word headline entrances, ambient embers, button ripple + magnet, hover
 * feedback and a "power-on" footer.
 *
 * Principles
 *  - Progressive enhancement: with no JS, or with prefers-reduced-motion, nothing is hidden or moved.
 *  - Content that is already on screen is never hidden and re-shown (no flash).
 *  - Only transform / opacity are animated, so nothing shifts the layout.
 *  - One IntersectionObserver per job; canvases animate only while visible and the tab is active.
 *  - Phones get a lighter version: fewer embers at 30fps, no pointer effects, shorter transitions.
 *  - Works on the JavaScript-rendered portal too: new nodes are picked up by a debounced MutationObserver
 *    that ignores everything inside a running game.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.__neoMotion) return;
  window.__neoMotion = true;

  var doc = document, root = doc.documentElement;
  function mq(q) { try { return window.matchMedia(q).matches; } catch (e) { return false; } }

  if (mq('(prefers-reduced-motion: reduce)')) return;          // content stays fully visible, nothing animates

  var FINE = mq('(hover: hover) and (pointer: fine)');
  var SMALL = mq('(max-width: 720px)');
  var LOWPOWER = !!((navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2));
  var HAS_IO = 'IntersectionObserver' in window;
  var HAS_MO = 'MutationObserver' in window;
  var HAS_RAF = typeof window.requestAnimationFrame === 'function';

  var REVEAL = '.content-card, .toc, .card-grid > .info-card, .page-game-card, .game-page-info > section, .home-info > h2, .home-info > p, .home-game-list > li, .contact-layout > *';
  var RIPPLE = '.vx-play, .vx-save, .btn-link, .pgc-play, .arcade-btn-primary, .hero-play-btn, .card-play-btn, .btn-primary, .nav-cta';
  var MAGNET = '.vx-play, .btn-link:not(.secondary), .pgc-play';
  var SECTION_HEADINGS = '.section-title, .home-info > h2';

  function inView(el, frac) {
    var r = el.getBoundingClientRect(), vh = window.innerHeight || root.clientHeight;
    return r.bottom > 0 && r.top < vh * (frac || 0.92);
  }

  /* ------------------------------------------------------------------ word split */
  function splitWords(el) {
    if (!el || el.classList.contains('mo-split') || el.children.length > 0) return false;
    var text = (el.textContent || '').trim();
    if (!text) return false;
    var words = text.split(/\s+/);
    el.setAttribute('aria-label', text);
    el.textContent = '';
    words.forEach(function (w, i) {
      var s = doc.createElement('span');
      s.className = 'mo-w';
      s.setAttribute('aria-hidden', 'true');
      s.style.setProperty('--wi', i);
      s.textContent = w;
      el.appendChild(s);
      if (i < words.length - 1) el.appendChild(doc.createTextNode(' '));
    });
    el.classList.add('mo-split');
    return true;
  }
  function runSplit(el) {
    if (!el) return;
    el.classList.remove('mo-run');
    void el.offsetWidth;                                         // restart the CSS animation
    el.classList.add('mo-run');
  }

  /* ------------------------------------------------------------------ reveal on scroll */
  var revealIO = null, splitIO = null, footIO = null;
  if (HAS_IO) {
    revealIO = new IntersectionObserver(function (entries) {
      var n = 0;
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target;
        revealIO.unobserve(el);
        el.style.setProperty('--mo-d', Math.min(n++, 4) * 80 + 'ms');
        el.classList.remove('mo-pre');
        setTimeout(function () {                                 // give the element's own hover transitions back
          el.classList.remove('mo-rv');
          el.style.removeProperty('--mo-d');
        }, 1300);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

    splitIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        splitIO.unobserve(e.target);
        runSplit(e.target);
      });
    }, { threshold: 0.4 });

    footIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        footIO.unobserve(e.target);
        e.target.classList.add('mo-lit');
      });
    }, { threshold: 0.15 });
  }

  function setupReveals() {
    var nodes = doc.querySelectorAll(REVEAL);
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.hasAttribute('data-mo')) continue;
      el.setAttribute('data-mo', '1');
      if (!HAS_IO || inView(el, 0.96)) continue;                 // on screen already: leave it alone
      el.classList.add('mo-rv', 'mo-pre');
      revealIO.observe(el);
    }
  }

  function setupHeadings() {
    var hs = doc.querySelectorAll(SECTION_HEADINGS);
    for (var i = 0; i < hs.length; i++) {
      var h = hs[i];
      if (h.hasAttribute('data-mo-h')) continue;
      h.setAttribute('data-mo-h', '1');
      if (!splitWords(h)) continue;
      if (!HAS_IO || inView(h, 0.9)) runSplit(h); else splitIO.observe(h);
    }
  }

  /* ------------------------------------------------------------------ hero entrances */
  function setupPageHeroes() {
    var heroes = doc.querySelectorAll('.page-hero');
    for (var i = 0; i < heroes.length; i++) {
      var hero = heroes[i];
      if (hero.hasAttribute('data-mo')) continue;
      hero.setAttribute('data-mo', '1');
      Array.prototype.forEach.call(hero.children, function (c, k) { c.style.setProperty('--si', k); });
      var h1 = hero.querySelector('h1');
      if (splitWords(h1)) runSplit(h1);
      hero.classList.add('mo-seq');
    }
  }

  var heroState = null;
  function setupPortalHero() {
    var hero = doc.querySelector('.vx-hero');
    if (!hero || hero.hasAttribute('data-mo')) return;
    hero.setAttribute('data-mo', '1');
    var active = hero.querySelector('.vx-slide.is-active .vx-title');
    if (splitWords(active)) runSplit(active);
    // each time the carousel moves to another game, replay that slide's headline
    if (HAS_MO) {
      new MutationObserver(function (recs) {
        recs.forEach(function (r) {
          var t = r.target;
          if (!t.classList || !t.classList.contains('vx-slide') || !t.classList.contains('is-active')) return;
          var title = t.querySelector('.vx-title');
          if (!title) return;
          splitWords(title); runSplit(title);
        });
      }).observe(hero, { subtree: true, attributes: true, attributeFilter: ['class'] });
    }
    heroState = { hero: hero, tx: 0, ty: 0, queued: false };
    if (FINE && !SMALL) {
      hero.addEventListener('pointermove', function (e) {
        var r = hero.getBoundingClientRect();
        heroState.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
        heroState.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
        queueDepth();
      }, { passive: true });
      hero.addEventListener('pointerleave', function () { heroState.tx = heroState.ty = 0; queueDepth(); }, { passive: true });
    }
  }
  function queueDepth() {
    if (!heroState || heroState.queued || !HAS_RAF) return;
    heroState.queued = true;
    requestAnimationFrame(applyDepth);
  }
  function applyDepth() {
    if (!heroState) return;
    heroState.queued = false;
    var art = heroState.hero.querySelector('.vx-slide.is-active .vx-art');
    if (!art) return;
    var sy = window.pageYOffset || 0;
    var scrollShift = (FINE && !SMALL) ? -Math.min(sy, 600) * 0.05 : 0;
    art.classList.add('mo-depth');
    art.style.translate = (-heroState.tx * 10).toFixed(1) + 'px ' + (-heroState.ty * 8 + scrollShift).toFixed(1) + 'px';
  }

  /* ------------------------------------------------------------------ footer power-on */
  function setupFooter() {
    var f = doc.querySelector('footer.arcade-footer');
    if (!f || f.hasAttribute('data-mo')) return;
    f.setAttribute('data-mo', '1');
    if (!HAS_IO) return;
    var i = 0;
    var brand = f.querySelector('.footer-brand'); if (brand) brand.style.setProperty('--fi', i++);
    Array.prototype.forEach.call(f.children, function (c) { if (c.tagName === 'P' && !c.classList.contains('footer-copy')) c.style.setProperty('--fi', i++); });
    Array.prototype.forEach.call(f.querySelectorAll('.footer-nav a'), function (a) { a.style.setProperty('--fi', i++); });
    var copy = f.querySelector('.footer-copy'); if (copy) copy.style.setProperty('--fi', i + 1);
    var line = doc.createElement('span');
    line.className = 'mo-footer-line'; line.setAttribute('aria-hidden', 'true');
    f.insertBefore(line, f.firstChild);
    f.classList.add('mo-foot');
    footIO.observe(f);
  }

  /* ------------------------------------------------------------------ sheen on game art */
  function setupSheen() {
    var arts = doc.querySelectorAll('.pgc-art:not([data-mo]), .card-art:not([data-mo])');
    for (var i = 0; i < arts.length; i++) {
      arts[i].setAttribute('data-mo', '1');
      var s = doc.createElement('span');
      s.className = 'mo-sheen'; s.setAttribute('aria-hidden', 'true');
      arts[i].appendChild(s);
    }
  }

  /* ------------------------------------------------------------------ ambient embers */
  function Embers(host, count, fps) {
    var self = this;
    this.host = host; this.fps = fps; this.count = count; this.parts = [];
    this.canvas = doc.createElement('canvas');
    this.canvas.className = 'mo-embers'; this.canvas.setAttribute('aria-hidden', 'true');
    host.classList.add('mo-has-embers');
    host.insertBefore(this.canvas, host.firstChild);
    this.ctx = this.canvas.getContext('2d');
    this.running = false; this.visible = false; this.last = 0; this.t = 0;
    this.resize();
    if ('ResizeObserver' in window) new ResizeObserver(function () { self.resize(); }).observe(host);
    else window.addEventListener('resize', function () { self.resize(); });
    new IntersectionObserver(function (es) { self.visible = es[0].isIntersecting; self.sync(); }, { threshold: 0 }).observe(host);
    doc.addEventListener('visibilitychange', function () { self.sync(); });
    this.tick = function (ts) { self.frame(ts); };
  }
  Embers.prototype.resize = function () {
    var w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.w = w; this.h = h;
    this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    var n = Math.max(6, Math.round(this.count * Math.min(1, (w * h) / (1200 * 560))));
    while (this.parts.length < n) this.parts.push(this.make(true));
    this.parts.length = n;
  };
  Embers.prototype.make = function (anywhere) {
    return {
      x: Math.random() * (this.w || 800), y: anywhere ? Math.random() * (this.h || 500) : (this.h || 500) + 10,
      vy: 0.12 + Math.random() * 0.34, sway: 0.2 + Math.random() * 0.6, ph: Math.random() * 6.28,
      s: 1.5 + Math.random() * 2, a: 0.18 + Math.random() * 0.42, lime: Math.random() < 0.62
    };
  };
  Embers.prototype.sync = function () {
    var should = this.visible && !doc.hidden;
    if (should && !this.running) { this.running = true; this.last = 0; requestAnimationFrame(this.tick); }
    else if (!should) this.running = false;
  };
  Embers.prototype.frame = function (ts) {
    if (!this.running) return;
    requestAnimationFrame(this.tick);
    if (this.last && ts - this.last < 1000 / this.fps - 3) return;
    var dt = this.last ? Math.min((ts - this.last) / 16.7, 3) : 1;
    this.last = ts; this.t += dt;
    var c = this.ctx, w = this.w, h = this.h;
    c.clearRect(0, 0, w, h);
    for (var i = 0; i < this.parts.length; i++) {
      var p = this.parts[i];
      p.y -= p.vy * dt;
      p.x += Math.sin(this.t * 0.02 * p.sway + p.ph) * 0.25 * dt;
      if (p.y < -10) { this.parts[i] = p = this.make(false); }
      var edge = Math.min(1, (h - p.y) / 60, p.y / 80 + 0.2);          // fade in at the bottom, out at the top
      c.globalAlpha = Math.max(0, p.a * edge * (0.65 + 0.35 * Math.sin(this.t * 0.05 + p.ph)));
      c.fillStyle = p.lime ? '#d6ff3d' : '#f4eee3';
      c.fillRect(p.x, p.y, p.s, p.s);
    }
    c.globalAlpha = 1;
  };

  var emberHosts = [];
  function setupEmbers() {
    if (!HAS_IO || !HAS_RAF || LOWPOWER) return;
    var specs = [['.vx-hero', 30, 12], ['.page-hero', 24, 10], ['footer.arcade-footer', 16, 0]];
    specs.forEach(function (sp) {
      var h = doc.querySelector(sp[0]);
      if (!h || h.__moEmbers || emberHosts.length >= 2) return;
      var small = SMALL;
      var count = small ? sp[2] : sp[1];
      if (!count) return;                                         // footer: desktop only
      if (h.matches('.vx-hero') && doc.querySelector('[data-game-page]')) return;
      h.__moEmbers = new Embers(h, count, small ? 30 : 50);
      emberHosts.push(h);
    });
  }

  /* ------------------------------------------------------------------ buttons: ripple + magnet */
  doc.addEventListener('pointerdown', function (e) {
    if (e.button > 0) return;
    var b = e.target.closest && e.target.closest(RIPPLE);
    if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
    var r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 1.2;
    var s = doc.createElement('span');
    s.className = 'mo-ripple';
    s.style.width = s.style.height = d + 'px';
    s.style.left = (e.clientX - r.left - d / 2) + 'px';
    s.style.top = (e.clientY - r.top - d / 2) + 'px';
    b.classList.add('mo-ripple-host');
    b.appendChild(s);
    s.addEventListener('animationend', function () { if (s.parentNode) s.parentNode.removeChild(s); });
    setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 900);
  }, { passive: true });

  if (FINE && !SMALL) {
    var magnetEl = null;
    doc.addEventListener('pointermove', function (e) {
      var b = e.target.closest && e.target.closest(MAGNET);
      if (!b) { if (magnetEl) { magnetEl.style.translate = ''; magnetEl = null; } return; }
      if (magnetEl && magnetEl !== b) magnetEl.style.translate = '';
      magnetEl = b;
      var r = b.getBoundingClientRect();
      var dx = Math.max(-6, Math.min(6, (e.clientX - r.left - r.width / 2) * 0.12));
      var dy = Math.max(-4, Math.min(4, (e.clientY - r.top - r.height / 2) * 0.2));
      b.style.transition = b.style.transition || 'translate 0.25s cubic-bezier(0.2, 0.8, 0.2, 1)';
      b.style.translate = dx.toFixed(1) + 'px ' + dy.toFixed(1) + 'px';
    }, { passive: true });
    doc.addEventListener('pointerleave', function () { if (magnetEl) { magnetEl.style.translate = ''; magnetEl = null; } }, true);
  }

  /* ------------------------------------------------------------------ scroll: progress bar + hero depth */
  var bar = null, ticking = false;
  function ensureBar() {
    if (bar || !HAS_RAF) return;
    bar = doc.createElement('div'); bar.className = 'mo-progress'; bar.setAttribute('aria-hidden', 'true');
    doc.body.appendChild(bar);
  }
  function onScroll() {
    if (ticking || !HAS_RAF) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var sy = window.pageYOffset || 0, max = root.scrollHeight - window.innerHeight;
      if (max > window.innerHeight * 0.6) {
        ensureBar();
        bar.classList.toggle('is-on', sy > 24);
        bar.style.transform = 'scaleX(' + Math.max(0, Math.min(1, sy / max)).toFixed(4) + ')';
      }
      if (heroState && sy < 900) applyDepth();
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  /* ------------------------------------------------------------------ boot + dynamic content */
  function scan() {
    setupPageHeroes();
    setupPortalHero();
    setupHeadings();
    setupReveals();
    setupSheen();
    setupFooter();
    setupEmbers();
  }

  var scanQueued = false;
  function queueScan() {
    if (scanQueued) return;
    scanQueued = true;
    (HAS_RAF ? requestAnimationFrame : setTimeout)(function () { scanQueued = false; scan(); });
  }

  scan();
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', queueScan);
  window.addEventListener('load', queueScan);
  if (HAS_MO && doc.body) {
    new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (!r.addedNodes.length) continue;
        var t = r.target;
        if (t.nodeType === 1 && t.closest && t.closest('.game-wrapper, #game-viewport, .gd-shell canvas, canvas')) continue;   // never react to a running game
        queueScan();
        return;
      }
    }).observe(doc.body, { childList: true, subtree: true });
  }

  window.NeoMotion = { scan: scan };
})();
