/**
 * PuzzleKit: small shared helpers for the four redesigned puzzle games
 * (2048 Neon Merge Lab, Tic-Tac-Toe Neon Arena, Memory Dimension, BlockForge).
 *
 *  - safe, versioned localStorage (never throws; corrupt JSON falls back to defaults)
 *  - Sfx: tiny Web Audio synth on top of the shared SoundManager (js/audio.js).
 *         It never creates audio on its own: it only plays after the portal's SoundManager
 *         has been unlocked by a user gesture, and it respects the shared mute setting.
 *  - burst(): a light DOM particle effect (skipped under prefers-reduced-motion)
 *  - icons: inline SVG icon set, so no emoji are needed in the UI
 *  - dialog helpers: focus moves into an overlay when it opens and back out when it closes
 *
 * Loaded as a plain <script> (window.PuzzleKit) and as a CommonJS module for the unit tests.
 */
(function (root) {
  'use strict';

  /* ------------------------------ storage ------------------------------ */
  function getStore() {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
  }
  function readRaw(key) {
    const s = getStore();
    if (!s) return null;
    try { return s.getItem(key); } catch (e) { return null; }
  }
  function writeRaw(key, value) {
    const s = getStore();
    if (!s) return false;
    try { s.setItem(key, String(value)); return true; } catch (e) { return false; }
  }
  /** Non-negative integer, or `fallback` for anything missing, corrupt or negative. */
  function readInt(key, fallback) {
    const n = parseInt(readRaw(key), 10);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  }
  /**
   * Versioned JSON record. A record from another version, or one that is not an object,
   * is ignored (defaults are returned) and never thrown on.
   */
  function readRecord(key, version, defaults) {
    const raw = readRaw(key);
    if (!raw) return clone(defaults);
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || parsed.v !== version) return clone(defaults);
      return Object.assign(clone(defaults), parsed);
    } catch (e) { return clone(defaults); }
  }
  function writeRecord(key, version, data) {
    return writeRaw(key, JSON.stringify(Object.assign({}, data, { v: version })));
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ------------------------------ misc helpers ------------------------------ */
  function reducedMotion() {
    try { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function fmtNum(n) {
    try { return Number(n).toLocaleString('en-US'); } catch (e) { return String(n); }
  }
  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  /** Seedable RNG (mulberry32) so tests and the optional daily-style seeds are reproducible. */
  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------ icons ------------------------------ */
  const ICON_PATHS = {
    restart: '<path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5"/>',
    undo: '<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    play: '<path d="M7 4.5v15l13-7.5z" fill="currentColor"/>',
    volume: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    mute: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6M16 9l6 6"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 17h.01"/>',
    home: '<path d="M4 11 12 4l8 7M6 10v10h12V10"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v2a3 3 0 0 0 4 2.8M16 6h4v2a3 3 0 0 1-4 2.8M12 13v4M8 20h8M10 17h4"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    up: '<path d="m6 15 6-6 6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    left: '<path d="m15 6-6 6 6 6"/>',
    right: '<path d="m9 6 6 6-6 6"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.4 2.7-5.5 6-5.5s6 2.1 6 5.5"/><circle cx="17" cy="9" r="2.4"/><path d="M17 14.2c2.4 0 4 1.6 4 4.3"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
    bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
    rotate: '<path d="M4 12a8 8 0 0 1 14-5.3M20 4v4h-4M20 12a8 8 0 0 1-14 5.3M4 20v-4h4"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>'
  };
  function icon(name, size) {
    const s = size || 20;
    return '<svg class="pk-ico" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICON_PATHS[name] || '') + '</svg>';
  }

  /* ------------------------------ sound ------------------------------ */
  /**
   * Sfx wraps the shared SoundManager. `sound` may be null (unit tests, unsupported audio).
   * Nothing is created until the SoundManager already has an AudioContext, which the portal
   * only creates after a user gesture, so there is never autoplay.
   */
  class Sfx {
    constructor(sound) { this.sound = sound || null; this.played = 0; }
    get enabled() { return !!(this.sound && this.sound.enabled); }
    /** Call from a user-gesture handler: creates or resumes the AudioContext. */
    unlock() {
      if (!this.sound || !this.sound.enabled) return;
      try { this.sound.init(); } catch (e) { /* audio is optional */ }
    }
    get ctx() { return this.sound && this.sound.enabled && this.sound.ctx ? this.sound.ctx : null; }
    /** One enveloped oscillator. f2 glides the pitch; delay/dur in seconds. */
    tone(f, o) {
      const ctx = this.ctx;
      if (!ctx) return;
      o = o || {};
      try {
        const t0 = ctx.currentTime + (o.delay || 0);
        const dur = o.dur || 0.12;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = o.type || 'sine';
        osc.frequency.setValueAtTime(f, t0);
        if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t0 + dur);
        const v = (o.vol === undefined ? 0.07 : o.vol);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(v, t0 + Math.min(0.012, dur / 3));
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(t0); osc.stop(t0 + dur + 0.02);
        this.played++;
      } catch (e) { /* never let sound break a game */ }
    }
    /** Short filtered noise burst (taps, whooshes, clears). */
    noise(o) {
      const ctx = this.ctx;
      if (!ctx) return;
      o = o || {};
      try {
        const dur = o.dur || 0.08;
        const t0 = ctx.currentTime + (o.delay || 0);
        const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = ctx.createBufferSource(); src.buffer = buf;
        const flt = ctx.createBiquadFilter(); flt.type = o.filter || 'bandpass';
        flt.frequency.value = o.freq || 1800;
        const g = ctx.createGain(); g.gain.value = o.vol === undefined ? 0.05 : o.vol;
        src.connect(flt); flt.connect(g); g.connect(ctx.destination);
        src.start(t0);
        this.played++;
      } catch (e) { /* ignore */ }
    }
    /** Play a list of [freq, delay, dur, type, vol] notes. */
    seq(notes, base) {
      (notes || []).forEach(n => this.tone(n[0], { delay: (base || 0) + n[1], dur: n[2], type: n[3], vol: n[4] }));
    }
  }

  /* ------------------------------ particles ------------------------------ */
  /**
   * A restrained burst of small particles inside `host` (position: relative).
   * x/y are in host pixels. Uses the Web Animations API, cleans up after itself,
   * and does nothing at all under prefers-reduced-motion.
   */
  function burst(host, x, y, opts) {
    if (!host || reducedMotion() || typeof document === 'undefined') return 0;
    opts = opts || {};
    const count = Math.min(opts.count || 12, 28);
    const colors = opts.colors || ['#5ee7ff', '#7c8cff', '#c9a7ff'];
    const spread = opts.spread || 60;
    let made = 0;
    for (let i = 0; i < count; i++) {
      const p = document.createElement('span');
      p.className = 'pk-particle';
      p.setAttribute('aria-hidden', 'true');
      const size = 3 + Math.random() * 4;
      p.style.cssText = 'position:absolute;left:' + x + 'px;top:' + y + 'px;width:' + size + 'px;height:' + size + 'px;border-radius:' + (opts.square ? '2px' : '50%') + ';background:' + colors[i % colors.length] + ';pointer-events:none;z-index:6;will-change:transform,opacity';
      host.appendChild(p);
      const ang = Math.random() * Math.PI * 2, dist = spread * (0.45 + Math.random() * 0.75);
      const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist + (opts.gravity || 0);
      const done = () => { if (p.parentNode) p.parentNode.removeChild(p); };
      if (p.animate) {
        const a = p.animate([
          { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
          { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px)) scale(0.2)', opacity: 0 }
        ], { duration: (opts.duration || 620) + Math.random() * 220, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
        a.onfinish = done; a.oncancel = done;
      } else { done(); }
      made++;
    }
    return made;
  }

  /* ------------------------------ dialogs + live region ------------------------------ */
  /** Show an overlay element and move focus to its first button; remember who had focus. */
  function openDialog(el, focusSel) {
    if (!el) return;
    el.__pkReturn = typeof document !== 'undefined' ? document.activeElement : null;
    el.classList.remove('hidden');
    el.removeAttribute && el.removeAttribute('hidden');
    const target = (focusSel && el.querySelector(focusSel)) || el.querySelector('button');
    if (target && target.focus) { try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); } }
  }
  function closeDialog(el, restoreFocus) {
    if (!el) return;
    el.classList.add('hidden');
    const back = el.__pkReturn;
    el.__pkReturn = null;
    if (restoreFocus !== false && back && back.focus && typeof document !== 'undefined' && document.contains && document.contains(back)) {
      try { back.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }
  /** Polite screen-reader announcement. */
  function announce(el, msg) {
    if (!el) return;
    el.textContent = '';
    // a tick later so the same message twice is announced twice
    if (typeof setTimeout === 'function') setTimeout(() => { el.textContent = msg; }, 30);
    else el.textContent = msg;
  }

  /**
   * Keep the in-game sound button in step with the shared mute setting. The portal's own
   * toolbar button (#gv-btn-sound) owns the toggle logic and its icon, so the in-game button
   * simply clicks it when present, and falls back to SoundManager.toggle() otherwise.
   */
  function toggleSharedSound(sound) {
    if (!sound) return false;
    const portalBtn = typeof document !== 'undefined' ? document.getElementById('gv-btn-sound') : null;
    if (portalBtn) portalBtn.click(); else if (sound.toggle) sound.toggle();
    return !!sound.enabled;
  }
  function paintSoundButton(btn, enabled) {
    if (!btn) return;
    btn.innerHTML = icon(enabled ? 'volume' : 'mute', 18);
    btn.setAttribute('aria-pressed', enabled ? 'false' : 'true');
    btn.setAttribute('aria-label', enabled ? 'Mute sound' : 'Unmute sound');
    btn.setAttribute('title', enabled ? 'Mute sound' : 'Unmute sound');
  }

  /**
   * Keep an in-game sound button in step when the player mutes from the portal toolbar instead.
   * Returns a function that removes the listener (call it from destroy()).
   */
  function watchSound(btn, sound, extra) {
    if (typeof document === 'undefined' || !document.getElementById) return function () {};
    const portalBtn = document.getElementById('gv-btn-sound');
    if (!portalBtn || !portalBtn.addEventListener) return function () {};
    const h = function () { setTimeout(function () { paintSoundButton(btn, !!(sound && sound.enabled)); if (extra) extra(); }, 0); };
    portalBtn.addEventListener('click', h);
    return function () { portalBtn.removeEventListener('click', h); };
  }

  const api = {
    readRaw, writeRaw, readInt, readRecord, writeRecord, clone,
    reducedMotion, fmtTime, fmtNum, escapeHtml, makeRng,
    icon, ICON_PATHS, Sfx, burst, openDialog, closeDialog, announce,
    toggleSharedSound, paintSoundButton, watchSound
  };
  root.PuzzleKit = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
