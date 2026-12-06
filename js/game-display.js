/**
 * GameDisplay: the shared Fit screen + Fullscreen system for every Neo Arcade Vault game.
 *
 * It does not touch any game engine. It wraps the page's #game-viewport in a small shell:
 *
 *   .gd-shell            <- the element that goes fullscreen
 *     .gd-stage          <- the space the game may use
 *       #game-viewport   <- (unchanged) the engine's container; scaled as one unit
 *     .gd-bar            <- Fit screen / Fullscreen buttons (Pause / Sound / Exit while fullscreen)
 *
 * The game's natural size (what its own CSS gives it) is measured and the whole viewport is
 * scaled uniformly with a CSS transform, so the aspect ratio is always preserved and nothing is
 * cropped. Pointer maths in the engines divides by getBoundingClientRect(), which includes the
 * transform, so mouse and touch stay accurate.
 *
 * Modes:
 *   standard    the page layout, untouched (when Fit screen is off and the game already fits)
 *   fit         the game is scaled down only if it would not fit in the visible window
 *   fullscreen  real Fullscreen API on the shell
 *   window      fallback where the API is missing (iPhone Safari): the shell covers the window
 */

const GD_FIT_PREF_KEY = 'arcade_display_fit';
const GD_FLUID_GAMES = { 'fruit-slice': true };   // fills its container by itself; never scaled
const GD_MIN_FIT_SCALE = 0.6;                      // page keeps scrolling, so do not shrink below this
const GD_MAX_FULLSCREEN_SCALE = 3.5;

const GD_ICONS = {
  fit: '<path d="M4 9V6a2 2 0 0 1 2-2h3M20 9V6a2 2 0 0 0-2-2h-3M4 15v3a2 2 0 0 0 2 2h3M20 15v3a2 2 0 0 1-2 2h-3"/><rect x="8.5" y="8.5" width="7" height="7" rx="1"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  exit: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="M7 4.5v15l13-7.5z" fill="currentColor" stroke="none"/>',
  volume: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
  mute: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6M16 9l6 6"/>'
};
function gdIcon(name) {
  return '<svg class="gd-ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (GD_ICONS[name] || '') + '</svg>';
}

/**
 * Pure maths: the uniform scale that makes a natural-size box fit in the available box.
 * Returns 1 when any input is unusable, so a failed measurement never hides the game.
 */
function computeDisplayScale(o) {
  if (!o || !(o.natW > 0) || !(o.natH > 0) || !(o.availW > 0) || !(o.availH > 0)) return 1;
  let s = Math.min(o.availW / o.natW, o.availH / o.natH);
  if (typeof o.max === 'number') s = Math.min(s, o.max);
  if (typeof o.min === 'number') s = Math.max(s, o.min);
  return Math.round(s * 1000) / 1000;
}

class GameDisplay {
  /**
   * @param {object} opts
   *   viewport  the engine container (#game-viewport), required
   *   gameId    the game's id (decides fluid vs scaled)
   *   title     shown in the fullscreen bar
   *   getGame   () => the running game instance (for pause / state), optional
   *   sound     the shared SoundManager (for the fullscreen Sound button), optional
   *   onChange  (info) => void, called when the mode or scale changes, optional
   */
  constructor(opts) {
    this.viewport = opts.viewport;
    this.gameId = opts.gameId || '';
    this.title = opts.title || '';
    this.getGame = opts.getGame || (() => null);
    this.sound = opts.sound || null;
    this.onChange = typeof opts.onChange === 'function' ? opts.onChange : null;
    this.fluid = !!GD_FLUID_GAMES[this.gameId];
    this.storageKey = 'arcade_display_fit';       // Fit screen on/off
    this.fit = this.readFitPref();
    this.mode = 'standard';
    this.scale = 1;
    this.destroyed = false;
    this._raf = 0;
    this._timers = [];
    this._cleanup = [];
    this._wakeLock = null;
    this._laying = false;
  }

  readFitPref() {
    try { return localStorage.getItem(this.storageKey) !== '0'; } catch (e) { return true; }
  }

  static canFullscreen() {
    if (typeof document === 'undefined') return false;
    const el = document.documentElement;
    if (!el) return false;
    if (document.fullscreenEnabled === false || document.webkitFullscreenEnabled === false) return false;
    return !!(el.requestFullscreen || el.webkitRequestFullscreen);
  }

  static fullscreenElement() {
    return (typeof document !== 'undefined' && (document.fullscreenElement || document.webkitFullscreenElement)) || null;
  }

  /* ------------------------------------------------------------------ build */

  mount() {
    const vp = this.viewport;
    if (!vp || !vp.parentNode || typeof document === 'undefined' || !document.createElement) return this;
    this._parent = vp.parentNode;
    this._next = vp.nextSibling;

    const shell = document.createElement('div');
    shell.className = 'gd-shell' + (this.fluid ? ' gd-fluid' : '') + (this.fit ? ' gd-fit-on' : '');
    shell.setAttribute('data-gd-mode', 'standard');
    shell.setAttribute('tabindex', '-1');
    const stage = document.createElement('div');
    stage.className = 'gd-stage';
    const bar = document.createElement('div');
    bar.className = 'gd-bar';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Game display controls');
    bar.innerHTML =
      '<span class="gd-title gd-only-fs"></span>' +
      '<span class="gd-spacer"></span>' +
      '<button type="button" class="gd-btn gd-only-fs" data-gd="pause" aria-label="Pause game">' + gdIcon('pause') + '<span>Pause</span></button>' +
      '<button type="button" class="gd-btn gd-only-fs" data-gd="sound" aria-label="Toggle sound">' + gdIcon('volume') + '</button>' +
      '<button type="button" class="gd-btn gd-only-std" data-gd="fit" aria-pressed="' + (this.fit ? 'true' : 'false') + '" title="Scale the whole game to fit your screen">' + gdIcon('fit') + '<span>Fit screen</span></button>' +
      '<button type="button" class="gd-btn gd-only-std" data-gd="fullscreen" title="Play fullscreen">' + gdIcon('expand') + '<span>Fullscreen</span></button>' +
      '<button type="button" class="gd-btn gd-btn-exit gd-only-fs" data-gd="exit" aria-label="Exit fullscreen">' + gdIcon('exit') + '<span>Exit</span></button>';

    this._parent.insertBefore(shell, vp);
    stage.appendChild(vp);
    shell.appendChild(stage);
    shell.appendChild(bar);
    this.shell = shell; this.stage = stage; this.bar = bar;
    bar.querySelector('.gd-title').textContent = this.title;
    this.btnFit = bar.querySelector('[data-gd="fit"]');
    this.btnFs = bar.querySelector('[data-gd="fullscreen"]');
    this.btnPause = bar.querySelector('[data-gd="pause"]');
    this.btnSound = bar.querySelector('[data-gd="sound"]');
    this.btnExit = bar.querySelector('[data-gd="exit"]');

    // No fullscreen API: keep the same button but label it honestly ("Full window").
    this.hasNativeFs = GameDisplay.canFullscreen();
    if (!this.hasNativeFs) {
      const label = this.btnFs.querySelector('span');
      if (label) label.textContent = 'Full window';
      this.btnFs.title = 'Play with the whole window (this browser has no fullscreen mode)';
    }

    this._on(bar, 'click', (e) => {
      const b = e.target.closest ? e.target.closest('[data-gd]') : null;
      if (!b) return;
      const act = b.getAttribute('data-gd');
      if (act === 'fit') this.setFit(!this.fit, true);
      else if (act === 'fullscreen') this.enter();
      else if (act === 'exit') this.exit();
      else if (act === 'pause') this._togglePause();
      else if (act === 'sound') this._toggleSound();
      // a focused button would swallow Space / Enter that the game needs
      if (b.blur) b.blur();
    });

    const sched = () => this.requestLayout();
    this._on(window, 'resize', sched);
    this._on(window, 'orientationchange', () => { sched(); this._later(sched, 250); this._later(sched, 700); });
    if (window.visualViewport) this._on(window.visualViewport, 'resize', sched);
    this._on(document, 'fullscreenchange', () => this._onFsChange());
    this._on(document, 'webkitfullscreenchange', () => this._onFsChange());
    this._on(document, 'visibilitychange', () => { if (!document.hidden && this.mode !== 'standard') this._acquireWakeLock(); });

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(sched);
      this._ro.observe(stage);
      this._observeRoot();
    }
    if (typeof MutationObserver !== 'undefined') {
      this._mo = new MutationObserver(() => { this._observeRoot(); sched(); });
      this._mo.observe(vp, { childList: true });
    }
    this.requestLayout();
    this._later(sched, 120);   // engines finish building their DOM after mount
    return this;
  }

  _observeRoot() {
    if (!this._ro) return;
    const root = this.viewport.firstElementChild;
    if (root === this._observedRoot) return;
    if (this._observedRoot) { try { this._ro.unobserve(this._observedRoot); } catch (e) { /* ignore */ } }
    this._observedRoot = root || null;
    if (root) this._ro.observe(root);
  }

  _on(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    this._cleanup.push(() => target.removeEventListener(type, fn, opts));
  }
  _later(fn, ms) { this._timers.push(setTimeout(fn, ms)); }

  /* ------------------------------------------------------------------ modes */

  setFit(on, userAction) {
    this.fit = !!on;
    try { localStorage.setItem(this.storageKey, this.fit ? '1' : '0'); } catch (e) { /* storage blocked */ }
    this.shell.classList.toggle('gd-fit-on', this.fit);
    this.btnFit.setAttribute('aria-pressed', this.fit ? 'true' : 'false');
    this.layout();
    if (userAction && this.fit && this.mode === 'standard' && window.scrollTo) {
      try {
        const top = this.stage.getBoundingClientRect().top + (window.pageYOffset || 0);
        window.scrollTo({ top: Math.max(0, top - 16), behavior: 'smooth' });
      } catch (e) { /* old browsers */ }
    }
  }

  /** Enter fullscreen (real API when available, otherwise the full-window fallback). */
  enter() {
    if (this.mode !== 'standard' || this.destroyed) return Promise.resolve(false);
    this._autoPause();
    const shell = this.shell;
    const req = shell.requestFullscreen || shell.webkitRequestFullscreen;
    if (this.hasNativeFs && req) {
      let p;
      try { p = req.call(shell, { navigationUI: 'hide' }); } catch (e) { p = Promise.reject(e); }
      return Promise.resolve(p).then(() => { this._applyMode('fullscreen'); return true; })
        .catch(() => { this._applyMode('window'); return true; });
    }
    this._applyMode('window');
    return Promise.resolve(true);
  }

  exit() {
    if (this.mode === 'standard') return Promise.resolve(false);
    this._autoPause();
    if (this.mode === 'fullscreen' && GameDisplay.fullscreenElement() === this.shell) {
      const ex = document.exitFullscreen || document.webkitExitFullscreen;
      if (ex) {
        let p;
        try { p = ex.call(document); } catch (e) { p = Promise.reject(e); }
        return Promise.resolve(p).catch(() => {}).then(() => { this._applyMode('standard'); return true; });
      }
    }
    this._applyMode('standard');
    return Promise.resolve(true);
  }

  toggleFullscreen() { return this.mode === 'standard' ? this.enter() : this.exit(); }

  _onFsChange() {
    if (this.destroyed) return;
    const el = GameDisplay.fullscreenElement();
    if (el === this.shell) this._applyMode('fullscreen');
    else if (this.mode === 'fullscreen') {
      // the browser left fullscreen (Esc, back gesture, system UI): keep the run safe
      this._autoPause();
      this._applyMode('standard');
    }
  }

  _applyMode(mode) {
    if (this.destroyed || mode === this.mode) { this.requestLayout(); return; }
    this.mode = mode;
    const shell = this.shell, full = mode !== 'standard';
    shell.setAttribute('data-gd-mode', mode);
    shell.classList.toggle('gd-fs', full);
    shell.classList.toggle('gd-pseudo', mode === 'window');
    const root = document.documentElement;
    if (root && root.classList) root.classList.toggle('gd-lock', mode === 'window');
    if (full) {
      this._syncButtons();
      this._startPauseSync();
      try { shell.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      this._acquireWakeLock();
    } else {
      this._releaseWakeLock();
      if (this.btnFs && this.btnFs.focus) { /* leave focus where the browser put it */ }
    }
    this.layout();
    this._later(() => this.requestLayout(), 120);
    this._later(() => this.requestLayout(), 420);
    this._notify();
  }

  _syncButtons() {
    const g = this.getGame();
    if (this.btnPause) this.btnPause.style.display = (g && typeof g.pause === 'function') ? '' : 'none';
    this._syncPauseButton();
    if (this.btnSound) {
      this.btnSound.style.display = this.sound ? '' : 'none';
      if (this.sound) this.btnSound.innerHTML = gdIcon(this.sound.enabled ? 'volume' : 'mute');
    }
  }

  _startPauseSync() {
    if (this._pauseSync) return;
    this._pauseSync = setInterval(() => { if (this.mode !== 'standard') this._syncPauseButton(); }, 400);
  }

  _syncPauseButton() {
    const g = this.getGame();
    if (!this.btnPause || !g) return;
    const paused = g.state === 'PAUSED';
    // nothing to pause on a title / results screen
    this.btnPause.disabled = !(g.state === 'PLAYING' || paused);
    this.btnPause.innerHTML = gdIcon(paused ? 'play' : 'pause') + '<span>' + (paused ? 'Resume' : 'Pause') + '</span>';
    this.btnPause.setAttribute('aria-label', paused ? 'Resume game' : 'Pause game');
  }

  _togglePause() {
    const g = this.getGame();
    if (!g) return;
    if (g.state === 'PLAYING' && typeof g.pause === 'function') g.pause();
    else if (g.state === 'PAUSED' && typeof g.resume === 'function') g.resume();
    this._syncPauseButton();
  }

  _toggleSound() {
    if (!this.sound) return;
    this.sound.toggle();
    this.btnSound.innerHTML = gdIcon(this.sound.enabled ? 'volume' : 'mute');
  }

  /** Leaving or entering a mode changes the layout under the player's hands: pause a live run. */
  _autoPause() {
    const g = this.getGame();
    if (g && g.state === 'PLAYING' && typeof g.pause === 'function') {
      try { g.pause(); } catch (e) { /* a game must never break the display system */ }
    }
  }

  _acquireWakeLock() {
    try {
      if (navigator.wakeLock && navigator.wakeLock.request && !this._wakeLock) {
        navigator.wakeLock.request('screen').then((l) => {
          this._wakeLock = l;
          l.addEventListener('release', () => { this._wakeLock = null; });
        }).catch(() => {});
      }
    } catch (e) { /* optional feature */ }
  }
  _releaseWakeLock() {
    try { if (this._wakeLock) this._wakeLock.release(); } catch (e) { /* ignore */ }
    this._wakeLock = null;
  }

  /* ----------------------------------------------------------------- layout */

  requestLayout() {
    if (this._raf || this.destroyed) return;
    const raf = window.requestAnimationFrame || ((f) => setTimeout(f, 16));
    this._raf = raf(() => { this._raf = 0; this.layout(); });
  }

  _visibleHeight() {
    const vv = window.visualViewport;
    const h = Math.min(window.innerHeight || 0, vv && vv.height ? vv.height : Infinity);
    return isFinite(h) && h > 0 ? h : (document.documentElement.clientHeight || 600);
  }

  /**
   * Where the game starts on the page. On a desktop the game sits right under the site header, so
   * the header height is part of what must fit on first view. On a phone the page header and title
   * come first and the player scrolls to the game, so nothing is reserved there.
   */
  _topReserve() {
    const top = this.stage.getBoundingClientRect().top + (window.pageYOffset || 0);
    return top < 200 ? Math.max(0, top) : 0;
  }

  /** Remove every size/transform this system has applied. */
  _reset() {
    const vp = this.viewport;
    vp.classList.remove('gd-scaled');
    vp.style.width = ''; vp.style.height = '';
    vp.style.removeProperty('--gd-scale');
    this.stage.style.height = '';
    this.stage.style.removeProperty('--gd-fit-h');
  }

  layout() {
    if (this.destroyed || this._laying || !this.shell) return;
    this._laying = true;
    try {
      const vp = this.viewport, stage = this.stage, full = this.mode !== 'standard';
      this._reset();
      let scale = 1;
      const barH = full ? (this.bar.offsetHeight || 0) : (this.bar.offsetHeight || 0);

      if (this.fluid) {
        // Fruit Slice sizes its own canvas from its container. Give the container the room it may use.
        if (full) {
          const g = this.getGame();
          if (g && typeof g.resizeCanvas === 'function') g.resizeCanvas();
        } else if (this.fit) {
          const h = Math.max(360, Math.floor(this._visibleHeight() - barH - 24));
          stage.style.setProperty('--gd-fit-h', h + 'px');
        }
      } else if (full || this.fit) {
        const root = vp.firstElementChild;
        if (root) {
          const pad = full ? 12 : 0;
          const availW = (full ? stage.clientWidth : this.shell.clientWidth) - pad * 2;
          const availH = (full ? stage.clientHeight : this._visibleHeight() - this._topReserve() - barH - 12) - pad * 2;
          if (full) vp.style.width = Math.max(1, availW) + 'px';   // measure at the width the game may really use
          const natW = root.offsetWidth, natH = root.offsetHeight;
          scale = computeDisplayScale({
            natW, natH, availW, availH,
            max: full ? GD_MAX_FULLSCREEN_SCALE : 1,
            min: full ? undefined : GD_MIN_FIT_SCALE
          });
          if (full || scale < 0.999) {
            vp.classList.add('gd-scaled');
            vp.style.width = natW + 'px';
            vp.style.height = natH + 'px';
            vp.style.setProperty('--gd-scale', String(scale));
            if (!full) stage.style.height = Math.ceil(natH * scale) + 'px';
          } else {
            vp.style.width = '';
            scale = 1;
          }
        }
      }
      this.scale = scale;
      this._syncPauseButton();
      this._notify();
    } finally {
      this._laying = false;
    }
  }

  _notify() {
    const info = { mode: this.mode, scale: this.scale, fit: this.fit };
    try {
      if (typeof CustomEvent === 'function') this.viewport.dispatchEvent(new CustomEvent('gd:layout', { detail: info }));
    } catch (e) { /* ignore */ }
    if (this.onChange) { try { this.onChange(info); } catch (e) { /* ignore */ } }
  }

  /* ---------------------------------------------------------------- teardown */

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this._releaseWakeLock();
    if (this._raf && window.cancelAnimationFrame) window.cancelAnimationFrame(this._raf);
    this._timers.forEach(clearTimeout);
    if (this._pauseSync) clearInterval(this._pauseSync);
    this._cleanup.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });
    if (this._ro) this._ro.disconnect();
    if (this._mo) this._mo.disconnect();
    try {
      if (GameDisplay.fullscreenElement() === this.shell) {
        const ex = document.exitFullscreen || document.webkitExitFullscreen;
        if (ex) Promise.resolve(ex.call(document)).catch(() => {});
      }
    } catch (e) { /* ignore */ }
    const root = document.documentElement;
    if (root && root.classList) root.classList.remove('gd-lock');
    // put the viewport back exactly where it was
    try {
      this._reset();
      if (this._parent && this.shell && this.shell.parentNode === this._parent) {
        this._parent.insertBefore(this.viewport, this.shell);
        this._parent.removeChild(this.shell);
      }
    } catch (e) { /* the page is being torn down anyway */ }
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { GameDisplay, computeDisplayScale, GD_FIT_PREF_KEY, GD_FLUID_GAMES };
}
