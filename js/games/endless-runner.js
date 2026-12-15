/**
 * Endless Runner (Cyber Runner): the game engine and its screens.
 *
 * Split across three files, loaded in this order:
 *   runner-core.js   data, balance maths, versioned save layer (pure logic)
 *   runner-art.js    all artwork: runners, obstacles, coins, parallax city, icons
 *   endless-runner.js this file: game loop, physics, spawner, upgrades, menus
 *
 * Public surface kept from the original engine (other code and tests rely on it):
 *   class EndlessRunnerGame(container, sound) with init(), start(), pause(), resume(), restart(),
 *   destroy(), jump(), slide(active), state ('START' | 'PLAYING' | 'PAUSED' | 'GAMEOVER' ...),
 *   score, distance, player.{jumpsLeft,vy,h,baseH,slideH}, highScore.
 * DOM ids kept: #runner-canvas #run-overlay #run-overlay-title #run-overlay-desc #run-overlay-stats
 *   #run-btn-play #run-btn-pause #run-btn-restart #run-dist #run-score #run-best #touch-jump #touch-slide
 */
const RunnerCoreLib = (typeof RunnerCore !== 'undefined') ? RunnerCore : require('./runner-core.js').RunnerCore;
const RunnerArtLib = (typeof RunnerArt !== 'undefined') ? RunnerArt : require('./runner-art.js').RunnerArt;

const RN_W = 800, RN_H = 500, RN_GROUND = 392;
const RN_STEP = 1000 / 60;           // fixed simulation step (ms)

class EndlessRunnerGame {
  constructor(container, sound) {
    this.container = container;
    this.sound = sound;
    this.core = RunnerCoreLib;
    this.art = RunnerArtLib;
    this.storageKey = 'arcade_runner_highscore';       // the original key, unchanged
    this.save = new this.core.RunnerSave();
    this.highScore = this.save.getHighScore();

    this.width = RN_W;
    this.height = RN_H;
    this.groundY = RN_GROUND;
    this.rng = Math.random;                         // tests can swap in a seeded generator

    this.player = {
      x: 130, y: this.groundY - 62, w: 26, h: 62, baseH: 62, slideH: 32,
      vy: 0, gravity: 0.7, jumpStrength: -13.4,
      isGrounded: true, jumpsLeft: 2, isSliding: false, fastFall: false,
      runAnimFrame: 0, invulnerableTimer: 0, landTimer: 0, spin: 0, airState: 'air'
    };

    this.baseSpeed = 6;
    this.speed = this.baseSpeed;
    this.reset();

    this.state = 'START';
    this.screen = 'menu';                           // which menu is showing: menu | select | shop | pause | over
    this.destroyed = false;
    this.animId = 0;
    this.lastTs = 0;
    this.acc = 0;
    this.clock = 0;                                 // animation clock in seconds
    this.overlayShown = true;
    this.reducedMotion = false;
    this.world = null;
    this.previewCanvases = [];
    this.focusKey = null;

    this.keydownHandler = this.handleKeyDown.bind(this);
    this.keyupHandler = this.handleKeyUp.bind(this);
    this.visibilityHandler = this.handleVisibility.bind(this);
    this.pageHideHandler = () => this.bankRun();
    this.loop = this.loop.bind(this);
  }

  /* ================================================================== run state */

  reset() {
    this.speed = this.baseSpeed;
    this.distance = 0;
    this.score = 0;
    this.pickups = 0;              // coins picked up this run (drives the score bonus)
    this.runCoinsFloat = 0;        // coin value earned this run, with the multiplier applied
    this.runCoins = 0;             // whole coins shown on the HUD and banked
    this.runBanked = true;         // nothing to bank until a run is started
    this.scroll = 0;
    this.obstacles = [];
    this.coins = [];
    this.particles = [];
    this.floaters = [];
    this.nextSegIn = 420;
    this.shake = 0;
    this.flash = 0;
    this.comboT = 0;
    this.combo = 0;
    this.dying = 0;
    this.newBest = false;
    this.slowmo = 1;
    this.shield = { active: false, regen: 0 };
    this.biomeSeen = 0;
    this.banner = null;
  }

  get upgrades() {
    const lv = id => this.save.level(id);
    return {
      magnet: lv('magnet'), shield: lv('shield'), doubleJump: lv('doubleJump'), multiplier: lv('multiplier')
    };
  }

  /* ================================================================== sound (uses the shared SoundManager's audio context) */

  tone(freq, dur, type, vol, toFreq, delay) {
    const s = this.sound;
    if (!s || !s.enabled || typeof s.init !== 'function') return;
    try {
      s.init();
      const ctx = s.ctx; if (!ctx) return;
      const t0 = ctx.currentTime + (delay || 0);
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (toFreq) osc.frequency.exponentialRampToValueAtTime(toFreq, t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(vol || 0.1, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    } catch (e) { /* sound must never break the game */ }
  }
  sfxCoin() {
    // a bright two-note "ding" that climbs a pentatonic scale while you keep collecting
    const scale = [880, 988, 1175, 1319, 1480, 1760, 1976, 2349];
    const f = scale[Math.min(scale.length - 1, this.combo)];
    this.tone(f, 0.11, 'triangle', 0.09);
    this.tone(f * 1.5, 0.2, 'sine', 0.06, null, 0.05);
  }
  sfxLand() { this.tone(120, 0.1, 'sine', 0.12, 55); }
  sfxShieldBreak() { this.tone(900, 0.3, 'sawtooth', 0.08, 120); this.tone(300, 0.25, 'square', 0.05, 80); }
  sfxBuy() { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.08, null, i * 0.07)); }
  sfxDeny() { this.tone(180, 0.16, 'square', 0.06, 120); }
  sfxUnlock() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.09, null, i * 0.08)); }
  sfxSlide() { this.tone(260, 0.16, 'sawtooth', 0.035, 90); }
  sfxDouble() { this.tone(440, 0.16, 'triangle', 0.07, 880); }

  /* ================================================================== construction of the DOM */

  init() {
    const A = this.art;
    const icon = (n, s) => A.icon(n, s);
    this.container.innerHTML = `
      <div class="game-wrapper runner-arcade" data-rn-screen="menu">
        <div class="rn-stage" id="run-stage">
          <canvas id="runner-canvas" width="${this.width}" height="${this.height}" aria-label="Endless Runner game area" role="img"></canvas>

          <div class="rn-hud" id="run-hud" aria-hidden="false">
            <div class="rn-hud-left">
              <div class="rn-chip rn-chip-coin" title="Coins this run">${icon('coin', 18)}<span class="rn-chip-val" id="run-coins">0</span></div>
              <div class="rn-chip rn-chip-power hidden" id="run-shield-chip" title="Shield ready">${icon('shield', 18)}<span class="sr-only">Shield ready</span></div>
              <div class="rn-chip rn-chip-power hidden" id="run-magnet-chip" title="Coin Magnet active">${icon('magnet', 18)}<span class="sr-only">Coin Magnet active</span></div>
            </div>
            <div class="rn-hud-mid">
              <div class="rn-dist"><span id="run-dist">0m</span></div>
              <div class="rn-score"><span class="rn-lbl">SCORE</span> <span id="run-score">0</span></div>
            </div>
            <div class="rn-hud-right">
              <div class="rn-chip rn-chip-best" title="Best score">${icon('trophy', 16)}<span class="rn-chip-val" id="run-best">${this.highScore}</span></div>
              <button id="run-btn-pause" class="arcade-hud-btn rn-hud-btn" type="button" title="Pause Game (P)" aria-label="Pause game">${icon('pause', 18)}</button>
              <button id="run-btn-restart" class="arcade-hud-btn rn-hud-btn" type="button" title="Restart Game" aria-label="Restart run">${icon('restart', 18)}</button>
            </div>
          </div>
          <div class="rn-banner" id="run-banner" aria-hidden="true"></div>

          <div id="run-overlay" class="game-overlay rn-overlay">
            <div class="overlay-modal rn-modal" role="dialog" aria-labelledby="run-overlay-title" aria-describedby="run-overlay-desc">
              <p class="rn-kicker" id="run-kicker">Endless Runner</p>
              <h2 id="run-overlay-title" class="neon-title">CYBER RUNNER</h2>
              <p id="run-overlay-desc">Sprint across neon rooftops. Jump spikes and crates, slide under drones and gates, and collect coins to unlock new runners and upgrades.</p>
              <div id="run-overlay-stats" class="modal-stats rn-stats hidden"></div>
              <div class="rn-wallet" id="run-wallet">${icon('coin', 18)}<span class="rn-wallet-val" id="run-wallet-val">0</span><span class="rn-wallet-lbl">coins</span></div>
              <div class="rn-actions">
                <button id="run-btn-play" class="arcade-btn-primary rn-btn-primary" type="button"><span class="rn-btn-ico">${icon('play', 20)}</span><span class="rn-btn-txt">START RUN</span></button>
                <div class="rn-actions-row" id="run-actions-menu">
                  <button id="run-btn-characters" class="rn-btn" type="button">${icon('runner', 18)}<span>Runners</span></button>
                  <button id="run-btn-shop" class="rn-btn" type="button">${icon('bag', 18)}<span>Shop</span></button>
                </div>
                <button id="run-btn-menu" class="rn-btn rn-btn-ghost hidden" type="button"><span>Quit to menu</span></button>
              </div>
              <p class="rn-keys" id="run-keys"><kbd>Space</kbd> / <kbd>W</kbd> jump (twice for a double jump) &nbsp; <kbd>S</kbd> slide &nbsp; <kbd>P</kbd> pause</p>
            </div>
          </div>

          <section id="run-select" class="rn-panel hidden" aria-label="Choose your runner"></section>
          <section id="run-shop" class="rn-panel hidden" aria-label="Upgrade shop"></section>
          <div class="sr-only" id="run-live" role="status" aria-live="polite"></div>
        </div>
        <div class="runner-controls-row" id="run-touch">
          <button class="runner-touch-btn jump" id="touch-jump" type="button" aria-label="Jump. Press again in the air for a double jump">${icon('arrowUp', 20)}<span>JUMP</span></button>
          <button class="runner-touch-btn slide" id="touch-slide" type="button" aria-label="Hold to slide">${icon('arrowDown', 20)}<span>SLIDE</span></button>
        </div>
      </div>
    `;

    const q = s => this.container.querySelector(s);
    this.wrapper = q('.runner-arcade');
    this.stage = q('#run-stage');
    this.canvas = q('#runner-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.hud = q('#run-hud');
    this.distEl = q('#run-dist');
    this.coinsEl = q('#run-coins');
    this.scoreEl = q('#run-score');
    this.bestEl = q('#run-best');
    this.shieldChip = q('#run-shield-chip');
    this.magnetChip = q('#run-magnet-chip');
    this.bannerEl = q('#run-banner');
    this.overlay = q('#run-overlay');
    this.overlayTitle = q('#run-overlay-title');
    this.overlayDesc = q('#run-overlay-desc');
    this.overlayStats = q('#run-overlay-stats');
    this.kicker = q('#run-kicker');
    this.walletVal = q('#run-wallet-val');
    this.btnPlay = q('#run-btn-play');
    this.btnPause = q('#run-btn-pause');
    this.btnRestart = q('#run-btn-restart');
    this.btnChars = q('#run-btn-characters');
    this.btnShop = q('#run-btn-shop');
    this.btnMenu = q('#run-btn-menu');
    this.menuRow = q('#run-actions-menu');
    this.keysEl = q('#run-keys');
    this.selectPanel = q('#run-select');
    this.shopPanel = q('#run-shop');
    this.liveEl = q('#run-live');

    this.setupCanvas();
    this.detectReducedMotion();
    this.world = (typeof this.ctx.createLinearGradient === 'function' && typeof this.ctx.createRadialGradient === 'function')
      ? this.art.createWorld(this.width, this.height, this.groundY, this.renderQuality) : null;

    this.btnPlay.addEventListener('click', () => {
      this.sound?.playClick();
      // While paused this button is labelled RESUME: continue the run instead of restarting it.
      if (this.state === 'PAUSED') this.resume();
      else this.start();
    });
    this.btnPause.addEventListener('click', () => {
      if (this.state === 'PLAYING') this.pause();
      else if (this.state === 'PAUSED') this.resume();
    });
    this.btnRestart.addEventListener('click', () => { this.sound?.playClick(); this.restart(); });
    this.btnChars.addEventListener('click', () => { this.sound?.playClick(); this.openSelect(); });
    this.btnShop.addEventListener('click', () => { this.sound?.playClick(); this.openShop(); });
    this.btnMenu.addEventListener('click', () => { this.sound?.playClick(); this.quitToMenu(); });

    // One delegated handler per panel (the panels are re-rendered as the player buys things).
    const delegate = (panel, fn) => panel.addEventListener('click', e => {
      const t = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
      if (t && !t.disabled && t.getAttribute('aria-disabled') !== 'true') fn(t.getAttribute('data-action'), t.getAttribute('data-id'));
    });
    delegate(this.selectPanel, (a, id) => this.onSelectAction(a, id));
    delegate(this.shopPanel, (a, id) => this.onShopAction(a, id));

    this.bindTouch();

    window.addEventListener('keydown', this.keydownHandler);
    window.addEventListener('keyup', this.keyupHandler);
    if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', this.visibilityHandler);
    window.addEventListener('pagehide', this.pageHideHandler);

    this.updateHUD();
    this.showMenu();
    this.render();
    this.requestFrame();
  }

  setupCanvas() {
    // Draw at up to 1.5x for sharp art on high-density screens without punishing phones.
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    this.renderQuality = Math.min(1.5, Math.max(1, dpr));
    const px = Math.round(this.width * this.renderQuality), py = Math.round(this.height * this.renderQuality);
    this.canvas.width = px; this.canvas.height = py;
    if (this.ctx.setTransform) this.ctx.setTransform(this.renderQuality, 0, 0, this.renderQuality, 0, 0);
  }

  detectReducedMotion() {
    try {
      this.mql = (typeof window !== 'undefined' && window.matchMedia) ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
      this.reducedMotion = !!(this.mql && this.mql.matches);
    } catch (e) { this.reducedMotion = false; }
  }

  bindTouch() {
    const tJump = this.container.querySelector('#touch-jump');
    const tSlide = this.container.querySelector('#touch-slide');
    const stop = e => { if (e && e.preventDefault) e.preventDefault(); };

    // Pointer events cover touch, pen and mouse. Buttons capture the pointer so a held SLIDE never sticks.
    tJump.addEventListener('pointerdown', e => { stop(e); this.jump(); });
    tSlide.addEventListener('pointerdown', e => {
      stop(e);
      try { if (tSlide.setPointerCapture && e.pointerId !== undefined) tSlide.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      this.slide(true);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => tSlide.addEventListener(t, e => { stop(e); this.slide(false); }));

    // Game area: tap = jump, swipe down = slide. Nothing here may scroll the page.
    let sy = null, sid = null, swiped = false;
    this.stage.addEventListener('pointerdown', e => {
      if (this.state !== 'PLAYING') return;
      if (e.target && e.target.closest && e.target.closest('button, .rn-panel, .rn-overlay')) return;
      stop(e);
      sy = e.clientY; sid = e.pointerId; swiped = false;
      this.jump();
    });
    this.stage.addEventListener('pointermove', e => {
      if (sy === null || e.pointerId !== sid || swiped) return;
      if (e.clientY - sy > 34) { swiped = true; this.slide(true); clearTimeout(this.swipeTimer); this.swipeTimer = setTimeout(() => this.slide(false), 520); }
    });
    const end = e => { if (e.pointerId === sid) { sy = null; sid = null; } };
    this.stage.addEventListener('pointerup', end);
    this.stage.addEventListener('pointercancel', end);
    // iOS Safari still scrolls on touchmove unless it is cancelled here.
    this.stage.addEventListener('touchmove', e => { if (this.state === 'PLAYING') stop(e); }, { passive: false });
    this.stage.addEventListener('touchstart', e => { if (this.state === 'PLAYING' && !(e.target && e.target.closest && e.target.closest('button'))) stop(e); }, { passive: false });
  }

  /* ================================================================== input */

  handleKeyDown(e) {
    const k = e.key;
    const isPause = e.key === 'p' || e.key === 'P' || e.key === 'Escape';
    // Holding a pause key sends repeated keydown events; only the first press may toggle pause.
    if (e.repeat && isPause) return;
    if (this.state === 'PLAYING') {
      if (k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W') {
        e.preventDefault();
        if (!e.repeat) { this.jumpHeld = true; this.jump(); }
      } else if (k === 'ArrowDown' || k === 's' || k === 'S') {
        e.preventDefault();
        this.slide(true);
      } else if (isPause) {
        this.pause();
      }
    } else if (this.state === 'PAUSED' && isPause) {
      this.resume();
    } else if (this.state === 'GAMEOVER' && this.screen === 'over' && this.overlayShown && (k === ' ' || k === 'Enter')) {
      // Space / Enter re-run, unless a button inside the dialog currently has the focus (then Enter activates it).
      const active = typeof document !== 'undefined' ? document.activeElement : null;
      if (k === 'Enter' && active && active.tagName === 'BUTTON' && this.container.contains && this.container.contains(active)) return;
      e.preventDefault();
      this.start();
    } else if (this.screen === 'select' || this.screen === 'shop') {
      if (k === 'Escape') { e.preventDefault(); this.backFromPanel(); }
    }
  }

  handleKeyUp(e) {
    const k = e.key;
    if (k === 'ArrowDown' || k === 's' || k === 'S') this.slide(false);
    if (k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W') {
      this.jumpHeld = false;
      // letting go early trims the jump, so a short tap gives a short hop
      if (this.state === 'PLAYING' && this.player.vy < -4.5 && this.player.jumpsLeft === 1) this.player.vy *= 0.55;
    }
  }

  handleVisibility() {
    if (typeof document !== 'undefined' && document.hidden && this.state === 'PLAYING') this.pause();
  }

  jump() {
    if (this.state !== 'PLAYING') return;
    const p = this.player;
    if (p.jumpsLeft > 0) {
      const second = p.jumpsLeft === 1;                       // the 2nd jump of a chain is the double jump
      const factor = second ? this.core.doubleJumpFactor(this.upgrades.doubleJump) : 1;
      const feet = p.y + p.h;
      p.vy = p.jumpStrength * factor;
      p.isGrounded = false;
      p.jumpsLeft--;
      p.fastFall = false;
      p.landTimer = 0;
      p.airState = second ? 'double' : 'air';
      this.slide(false);                                      // cancel slide on jump
      this.jumpBuffer = 0;
      if (second) { p.spin = 0.0001; this.sfxDouble(); }
      this.sound?.playJump();
      if (second) this.burst(p.x + 13, feet, 10, '#9b7bff', 'ring');
      else this.burst(p.x + 8, this.groundY, 6, this.biomeNeon(), 'dust');
    } else {
      this.jumpBuffer = 7;                                    // pressed just before landing: jump as soon as we touch down
    }
  }

  slide(active) {
    if (this.state !== 'PLAYING') return;
    const p = this.player;
    if (active) {
      if (p.isSliding) return;
      p.isSliding = true;
      const bottom = p.y + p.h;
      p.h = p.slideH; p.y = bottom - p.h;                     // keep the feet where they are
      if (p.isGrounded) { this.sfxSlide(); this.burst(p.x + 6, this.groundY, 5, '#ffd9a0', 'dust'); }
      else p.fastFall = true;                                 // sliding in mid-air = drop quickly
    } else {
      if (!p.isSliding) return;
      p.isSliding = false; p.fastFall = false;
      const bottom = p.y + p.h;
      p.h = p.baseH; p.y = bottom - p.h;
    }
  }

  /* ================================================================== run lifecycle */

  start() {
    if (this.destroyed) return;
    this.bankRun();                                // a restart mid-run keeps the coins already collected
    this.reset();
    this.highScore = this.save.getHighScore();
    this.startBest = this.highScore;

    const p = this.player;
    p.h = p.baseH;
    p.y = this.groundY - p.baseH;
    p.vy = 0; p.isGrounded = true; p.jumpsLeft = 2; p.isSliding = false; p.fastFall = false;
    p.invulnerableTimer = 0; p.landTimer = 0; p.spin = 0; p.airState = 'air';
    this.jumpBuffer = 0;
    this.shield = { active: this.upgrades.shield >= 1, regen: 0 };

    this.runBanked = false;
    this.save.countRun();
    this.state = 'PLAYING';
    this.screen = null;
    this.setScreen(null);
    this.overlayShown = false;
    this.updateHUD(true);
    this.startLoop();
    this.setBanner(this.core.BIOMES[0].name);
  }

  pause() {
    if (this.state !== 'PLAYING') return;
    this.state = 'PAUSED';
    this.screen = 'pause';
    this.persistHighScore();
    this.slide(false);
    this.showPause();
  }

  resume() {
    if (this.state !== 'PAUSED') return;
    this.state = 'PLAYING';
    this.screen = null;
    this.setScreen(null);
    this.overlayShown = false;
    this.startLoop();                              // never run two loops after a quick pause/resume
  }

  restart() {
    this.start();
  }

  quitToMenu() {
    this.bankRun();
    this.reset();
    this.state = 'START';
    this.showMenu();
    this.startLoop();
  }

  /** Add the coins collected this run to the saved balance. Safe to call any number of times. */
  bankRun() {
    if (this.runBanked) return 0;
    this.runBanked = true;
    this.runCoins = Math.floor(this.runCoinsFloat + 1e-9);
    const n = this.runCoins;
    if (n > 0) this.save.addCoins(n);
    this.lastBanked = n;
    return n;
  }

  persistHighScore() {
    if (this.score > 0 && this.save.setHighScore(this.score)) this.highScore = this.save.getHighScore();
  }

  gameOver() {
    if (this.state !== 'PLAYING') return;
    this.state = 'GAMEOVER';
    this.screen = 'over';
    this.overlayShown = false;
    this.score = Math.floor(this.distance) + this.pickups * 25;
    this.newBest = this.score > (this.startBest || 0) && (this.startBest || 0) > 0;
    this.slide(false);
    this.persistHighScore();
    if (this.score > this.highScore) this.highScore = this.score;
    this.bankRun();
    this.sound?.playHit();
    this.sound?.playGameOver();

    const p = this.player;
    this.corpse = { x: p.x, y: p.y + p.h, vx: -3.2, vy: -8, rot: 0 };
    this.dying = this.reducedMotion ? 1 : 78;
    this.slowmo = this.reducedMotion ? 1 : 0.4;
    this.addShake(16); this.flash = 1;
    this.burst(p.x + 13, p.y + p.h * 0.5, 22, '#ff4757', 'spark');
    this.burst(p.x + 13, p.y + p.h * 0.5, 10, '#ffffff', 'ring');
    this.updateHUD(true);
  }

  /** Called when the death animation ends (or immediately in reduced-motion mode). */
  finishGameOver() {
    if (this.state !== 'GAMEOVER') return;
    this.dying = 0;
    this.showGameOver();
  }

  /* ================================================================== main loop */

  startLoop() {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.animId);
    this.animId = 0;
    this.lastTs = 0;
    this.acc = 0;
    this.requestFrame();
  }

  requestFrame() {
    if (this.destroyed || this.animId || typeof requestAnimationFrame !== 'function') return;
    this.animId = requestAnimationFrame(this.loop);
  }

  needsFrames() {
    if (this.destroyed || this.state === 'PAUSED') return false;
    if (!this.reducedMotion) return true;
    return this.state === 'PLAYING' || this.dying > 0;
  }

  loop(ts) {
    this.animId = 0;
    if (this.destroyed) return;
    if (!this.lastTs) this.lastTs = ts;
    const dt = Math.min(64, Math.max(0, ts - this.lastTs));
    this.lastTs = ts;
    this.acc += dt;
    let steps = 0;
    while (this.acc >= RN_STEP && steps < 4) { this.tickOnce(); this.acc -= RN_STEP; steps++; }
    if (steps === 4) this.acc = 0;
    this.clock += dt / 1000;
    this.render();
    if (this.needsFrames()) this.requestFrame();
  }

  tickOnce() {
    if (this.state === 'PLAYING') this.update();
    else if (this.state === 'GAMEOVER' && this.dying > 0) this.stepDying();
    else this.stepAttract();
  }

  /* ================================================================== simulation */

  update() {
    if (this.state !== 'PLAYING') return;
    const p = this.player;

    // difficulty: speed eases up with distance
    this.speed = this.core.speedForDistance(this.distance);
    this.distance += this.speed * 0.4;
    this.scroll += this.speed;
    this.score = Math.floor(this.distance) + this.pickups * 25;

    // --- physics
    const wasGrounded = p.isGrounded;
    const grav = p.fastFall && !p.isGrounded ? p.gravity * 2.8 : p.gravity;
    p.vy = Math.min(p.vy + grav, 18);
    const impact = p.vy;
    p.y += p.vy;
    const floorY = this.groundY - p.h;
    if (p.y >= floorY) {
      p.y = floorY; p.vy = 0; p.isGrounded = true; p.jumpsLeft = 2; p.fastFall = false;
      if (!wasGrounded) this.land(impact);
    } else {
      p.isGrounded = false;
    }
    if (p.spin > 0) { p.spin += 0.25; if (p.spin >= Math.PI * 2) p.spin = 0; }
    if (p.landTimer > 0) p.landTimer = Math.max(0, p.landTimer - 0.09);
    if (this.jumpBuffer > 0) { this.jumpBuffer--; if (p.isGrounded) this.jump(); }
    if (p.invulnerableTimer > 0) p.invulnerableTimer--;
    p.runAnimFrame += 0.18 + this.speed * 0.014;

    // shield rebuild (levels 2 and 3)
    if (!this.shield.active && this.shield.regen > 0 && --this.shield.regen === 0) {
      this.shield.active = true; this.addFloater(p.x + 13, p.y - 8, 'SHIELD UP', '#5ad1ff');
    }

    // --- biome announcement
    const bi = this.core.biomeIndexForDistance(this.distance);
    if (bi !== this.biomeSeen) { this.biomeSeen = bi; this.setBanner(this.core.BIOMES[bi].name); }
    if (this.bannerT > 0 && --this.bannerT === 0) this.clearBanner();

    // --- spawn
    this.nextSegIn -= this.speed;
    if (this.nextSegIn <= 0) this.spawnSegment(this.nextSegIn);

    // --- obstacles
    const box = this.playerBox();
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const ob = this.obstacles[i];
      ob.x -= this.speed + (ob.type === 'saw' ? 1.8 : 0);
      if (ob.type === 'drone') ob.bob = Math.sin(this.clock * 3 + ob.phase) * 5;
      if (ob.x + ob.w < -60) { this.obstacles.splice(i, 1); continue; }
      if (this.boxesOverlap(box, this.obstacleBox(ob)) && p.invulnerableTimer <= 0) {
        if (this.shield.active) { this.breakShield(ob); this.obstacles.splice(i, 1); }
        else { this.gameOver(); return; }
      }
    }

    // --- coins
    const magnetR = this.core.magnetRadius(this.upgrades.magnet);
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.x -= this.speed;
      if (magnetR > 0) {
        const dx = cx - c.x, dy = cy - c.y, d = Math.hypot(dx, dy);
        if (d < magnetR && d > 1) {
          c.pulled = true;
          const pull = 4 + (1 - d / magnetR) * 13;
          c.x += (dx / d) * pull; c.y += (dy / d) * pull;
        }
      }
      if (this.coinTouches(c, box)) { this.collectCoin(c); this.coins.splice(i, 1); continue; }
      if (c.x < -30) this.coins.splice(i, 1);
    }
    if (this.comboT > 0 && --this.comboT === 0) this.combo = 0;
    this.score = Math.floor(this.distance) + this.pickups * 25;      // include any coin picked up this step

    this.stepEffects(1);

    if (this.score > this.highScore) {
      this.highScore = this.score;
      if ((this.frameCount = (this.frameCount || 0) + 1) % 45 === 0) this.persistHighScore();
    }
    this.updateHUD();
  }

  land(impact) {
    const p = this.player;
    p.spin = 0; p.airState = 'air';
    p.landTimer = Math.min(1, Math.max(0.35, impact / 15));
    this.burst(p.x + 10, this.groundY, impact > 12 ? 9 : 5, '#d9d2ff', 'dust');
    if (impact > 8) this.sfxLand();
    if (impact > 14) this.addShake(3);
  }

  breakShield(ob) {
    const p = this.player;
    this.shield.active = false;
    this.shield.regen = this.core.shieldRegenFrames(this.upgrades.shield);
    p.invulnerableTimer = 90;
    this.addShake(9); this.flash = 0.45;
    this.sfxShieldBreak();
    this.burst(p.x + 13, p.y + p.h / 2, 16, '#5ad1ff', 'spark');
    this.burst(p.x + 13, p.y + p.h / 2, 8, '#ffffff', 'ring');
    this.burst(ob.x + ob.w / 2, this.groundY - 24, 10, '#ff8a3d', 'spark');
    this.addFloater(p.x + 13, p.y - 8, 'SHIELD BROKEN', '#5ad1ff');
  }

  collectCoin(c) {
    const mult = this.core.coinMultiplier(this.upgrades.multiplier);
    this.pickups++;
    this.runCoinsFloat += mult;
    this.runCoins = Math.floor(this.runCoinsFloat + 1e-9);
    this.combo = Math.min(7, this.combo + 1);
    this.comboT = 40;
    this.sfxCoin();
    this.burst(c.x, c.y, 7, '#ffd23d', 'spark');
    this.burst(c.x, c.y, 1, '#fff2b0', 'ring');
    this.addFloater(c.x, c.y - 10, mult > 1 ? `+${mult.toFixed(1)}` : '+1', '#ffe27a');
    this.coinPulse = 8;
  }

  /* ----- hit boxes ----- */
  playerBox() {
    const p = this.player;
    return { x: p.x + 5, y: p.y + 4, w: p.w - 10, h: p.h - 6 };
  }
  obstacleBox(ob) {
    const G = this.groundY, OB = this.art.OB;
    switch (ob.type) {
      case 'spike': return { x: ob.x + 4, y: G - OB.spike.h + 12, w: ob.w - 8, h: OB.spike.h - 12 };
      case 'crate': return { x: ob.x + 3, y: G - OB.crate.h + 2, w: ob.w - 6, h: OB.crate.h - 2 };
      case 'drone': { const b = ob.bob || 0; return { x: ob.x + 6, y: G - OB.drone.top + 6 + b, w: ob.w - 12, h: OB.drone.top - OB.drone.bottom - 6 }; }
      case 'gate': return { x: ob.x + 6, y: -20, w: ob.w - 12, h: G - OB.gate.bottom + 20 };
      case 'saw': return { x: ob.x + 5, y: G - OB.saw.h + 5, w: ob.w - 10, h: OB.saw.h - 7 };
      default: return { x: ob.x, y: G - ob.h, w: ob.w, h: ob.h };
    }
  }
  boxesOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }
  coinTouches(c, box) {
    return c.x > box.x - 10 && c.x < box.x + box.w + 10 && c.y > box.y - 10 && c.y < box.y + box.h + 10;
  }

  /* ----- spawner ----- */
  minGap(speed) { return Math.max(250, speed * 44); }

  tierForDistance(d) { return d < 500 ? 0 : d < 1800 ? 1 : d < 4200 ? 2 : 3; }

  spawnSegment(overshoot) {
    const tier = this.tierForDistance(this.distance);
    const seg = this.buildSegment(tier, this.speed);
    const x0 = this.width + 60 + (overshoot || 0);
    seg.obstacles.forEach(o => { o.x = x0 + o.dx; this.obstacles.push(o); });
    seg.coins.forEach((c, i) => this.coins.push({ x: x0 + c.dx, y: c.y, seed: i + this.pickups, pulled: false }));
    // the gap after a segment always leaves time to land and react; it only tightens a little with tier
    const gap = this.minGap(this.speed) + this.rng() * (190 - tier * 40);
    this.nextSegIn = seg.len + gap;
    this.lastKind = seg.kind;
  }

  buildSegment(tier, speed) {
    const R = () => this.rng();
    const G = this.groundY, OB = this.art.OB;
    const inner = this.minGap(speed) + 20;          // room between two linked obstacles
    const table = [
      [['spike1', 3], ['spike2', 2], ['crate', 3], ['coins', 2]],
      [['spike1', 2], ['spike2', 2], ['spike3', 1], ['crate', 2], ['drone', 3], ['gate', 2], ['coins', 1]],
      [['spike2', 2], ['spike3', 1], ['crate', 1], ['drone', 2], ['gate', 2], ['saw', 2], ['spikeDrone', 2], ['crateGate', 1], ['sky', 1]],
      [['spike3', 1], ['drone', 2], ['gate', 2], ['saw', 2], ['spikeDrone', 2], ['crateGate', 2], ['sawSpike', 2], ['gateSpike', 2], ['sky', 1]]
    ][Math.min(3, tier)];
    let total = 0; table.forEach(e => { total += e[1]; });
    let r = R() * total, kind = table[0][0];
    for (const e of table) { if ((r -= e[1]) < 0) { kind = e[0]; break; } }
    if (kind === this.lastKind && kind !== 'coins' && R() < 0.5) kind = table[Math.floor(R() * table.length)][0];   // avoid long repeats

    const obstacles = [], coins = [];
    const add = (type, dx, extra) => {
      const base = { type, dx, x: 0, w: 0, h: 0 };
      if (type === 'spike') { base.n = extra && extra.n || 1; base.w = OB.spike.w * base.n; base.h = OB.spike.h; }
      else if (type === 'crate') { base.w = OB.crate.w; base.h = OB.crate.h; }
      else if (type === 'drone') { base.w = OB.drone.w; base.h = OB.drone.top - OB.drone.bottom; base.phase = R() * 6; base.bob = 0; }
      else if (type === 'gate') { base.w = OB.gate.w; base.h = G - OB.gate.bottom; }
      else if (type === 'saw') { base.w = OB.saw.w; base.h = OB.saw.h; }
      obstacles.push(base);
      return base;
    };
    const arc = (cx, n, peak, span) => {
      for (let i = 0; i < n; i++) {
        const u = n === 1 ? 0.5 : i / (n - 1);
        coins.push({ dx: cx - span / 2 + u * span, y: G - 28 - Math.sin(u * Math.PI) * (peak - 28) });
      }
    };
    const row = (x, n, y, step) => { for (let i = 0; i < n; i++) coins.push({ dx: x + i * (step || 28), y }); };
    const low = G - 26;

    switch (kind) {
      case 'spike1': case 'spike2': case 'spike3': {
        const n = Number(kind.slice(5)); const o = add('spike', 0, { n });
        arc(o.w / 2, 5 + n, 92, o.w + 90); break;
      }
      case 'crate': { const o = add('crate', 0); arc(o.w / 2, 6, 96, o.w + 90); break; }
      case 'drone': { const o = add('drone', 0); row(o.w + 24, 5, low); break; }
      case 'gate': { const o = add('gate', 0); row(-10, 4, low); row(o.w + 24, 3, low); break; }
      case 'saw': { const o = add('saw', 0); arc(o.w / 2, 6, 92, o.w + 100); break; }
      case 'spikeDrone': {
        const a = add('spike', 0, { n: 1 }); const d = add('drone', a.w + inner);
        arc(a.w / 2, 5, 90, a.w + 90); row(d.dx + d.w + 24, 4, low); break;
      }
      case 'crateGate': {
        const a = add('crate', 0); const g = add('gate', a.w + inner);
        arc(a.w / 2, 5, 94, a.w + 90); row(g.dx + g.w + 22, 4, low); break;
      }
      case 'sawSpike': {
        const a = add('saw', 0); const s = add('spike', a.w + inner, { n: 2 });
        arc(a.w / 2, 5, 90, a.w + 90); arc(s.dx + s.w / 2, 6, 92, s.w + 90); break;
      }
      case 'gateSpike': {
        const g = add('gate', 0); const s = add('spike', g.w + inner, { n: 2 });
        row(-10, 3, low); arc(s.dx + s.w / 2, 6, 92, s.w + 90); break;
      }
      case 'sky': {
        const o = add('crate', 0);
        row(-30, 8, G - 170, 30);                  // a high trail that rewards a well-timed double jump
        row(o.w + 40, 4, low); break;
      }
      default: {                                   // 'coins': a free-running coin pattern, no obstacle
        const pick = Math.floor(R() * 3);
        if (pick === 0) row(0, 9, low);
        else if (pick === 1) for (let i = 0; i < 10; i++) coins.push({ dx: i * 28, y: G - 78 + Math.sin(i * 0.75) * 38 });
        else for (let i = 0; i < 7; i++) coins.push({ dx: i * 26, y: G - 26 - i * 14 });
      }
    }
    let len = 0;
    obstacles.forEach(o => { len = Math.max(len, o.dx + o.w); });
    coins.forEach(c => { len = Math.max(len, c.dx + 10); });
    return { kind, obstacles, coins, len };
  }

  /* ----- death animation / menu animation ----- */
  stepDying() {
    const c = this.corpse, k = this.slowmo;
    this.dying--;
    this.slowmo = Math.min(1, this.slowmo + 0.006);
    if (c) {
      c.vy = Math.min(c.vy + 0.55 * k, 14);
      c.x += c.vx * k; c.y += c.vy * k; c.rot += 0.16 * k;
      if (c.y > this.groundY) { c.y = this.groundY; c.vy *= -0.3; c.vx *= 0.7; }
    }
    this.scroll += this.speed * 0.25 * k * (this.dying / 78);
    this.stepEffects(k);
    if (this.dying <= 0) this.finishGameOver();
  }

  stepAttract() {
    this.attractScroll = (this.attractScroll || 0) + 1.7;
    this.player.runAnimFrame += 0.2;
    this.stepEffects(1);
  }

  /* ----- particles, floaters, shake ----- */
  addShake(n) { if (!this.reducedMotion) this.shake = Math.max(this.shake, n); }

  burst(x, y, n, color, kind) {
    if (this.reducedMotion && kind !== 'ring') n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const a = this.rng() * Math.PI * 2;
      let sp = 1 + this.rng() * 2.5, life = 26 + this.rng() * 14, size = 2 + this.rng() * 2.2, grav = 0.06, vx, vy;
      if (kind === 'dust') { vx = -this.speed * 0.45 + (this.rng() - 0.5) * 2.2; vy = -0.4 - this.rng() * 1.6; size = 2.2 + this.rng() * 2.6; life = 22 + this.rng() * 12; }
      else if (kind === 'spark') { sp = 2 + this.rng() * 5.5; vx = Math.cos(a) * sp; vy = Math.sin(a) * sp - 1; grav = 0.16; life = 24 + this.rng() * 18; }
      else if (kind === 'ring') { vx = 0; vy = 0; life = 20; size = 4; grav = 0; }
      else { vx = Math.cos(a) * sp; vy = Math.sin(a) * sp; }
      this.particles.push({ x, y, vx, vy, life, max: life, size, color, kind, grav });
    }
    if (this.particles.length > 280) this.particles.splice(0, this.particles.length - 280);
  }

  addFloater(x, y, text, color) {
    if (this.floaters.length > 7) this.floaters.shift();
    this.floaters.push({ x, y, text, color, life: 34, max: 34 });
  }

  stepEffects(k) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const q = this.particles[i];
      q.x += q.vx * k; q.y += q.vy * k; q.vy += q.grav * k; q.life -= k;
      if (q.kind !== 'ring' && q.kind !== 'spark') q.vx *= 0.985;
      if (q.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i]; f.y -= 0.8 * k; f.x -= (this.state === 'PLAYING' ? this.speed : 0) * 0.4 * k; f.life -= k;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - 0.9 * k);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - 0.06 * k);
    if (this.coinPulse > 0) this.coinPulse--;
  }

  biomeNeon() {
    const m = this.art.biomeMix(this.distance || 0);
    return this.core.BIOMES[m.t > 0.5 ? m.b : m.a].neon;
  }

  setBanner(text) {
    if (!this.bannerEl) return;
    this.bannerEl.textContent = text;
    this.bannerEl.classList.remove('show');
    void (this.bannerEl.offsetWidth);              // restart the CSS animation
    this.bannerEl.classList.add('show');
    this.bannerT = 150;
  }
  clearBanner() { if (this.bannerEl) this.bannerEl.classList.remove('show'); }

  /* ================================================================== rendering */

  render() {
    const ctx = this.ctx;
    // a stand-in context without gradients (headless tests) cannot draw the scene
    if (!ctx || !this.world || typeof ctx.createLinearGradient !== 'function' || typeof ctx.createRadialGradient !== 'function') return;
    const A = this.art, W = this.width, H = this.height, G = this.groundY;
    const playing = this.state === 'PLAYING' || this.state === 'PAUSED' || this.state === 'GAMEOVER';
    const st = {
      distance: this.distance, scroll: playing ? this.scroll : (this.attractScroll || 0),
      t: this.clock, speed: playing ? this.speed : 6, reduced: this.reducedMotion
    };
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (this.shake > 0 && !this.reducedMotion) ctx.translate((this.rng() - 0.5) * this.shake, (this.rng() - 0.5) * this.shake);

    const m = A.drawWorldBack(ctx, this.world, st);
    A.drawAmbient(ctx, this.world, st, m);

    const t = this.clock;
    this.obstacles.forEach(ob => { if (ob.x < W + 80) A.drawObstacle(ctx, ob, G, t); });
    this.coins.forEach(c => { if (c.x < W + 30) A.drawCoin(ctx, c.x, c.y, t, c.seed, c.pulled); });
    this.drawPlayer(ctx, t);

    this.particles.forEach(q => {
      const a = Math.max(0, q.life / q.max);
      ctx.globalAlpha = a;
      if (q.kind === 'ring') {
        ctx.strokeStyle = q.color; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(q.x, q.y, q.size + (1 - a) * 26, 0, Math.PI * 2); ctx.stroke();
      } else if (q.kind === 'spark') {
        ctx.strokeStyle = q.color; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 2.2, q.y - q.vy * 2.2); ctx.stroke();
      } else {
        ctx.fillStyle = q.color; ctx.beginPath(); ctx.arc(q.x, q.y, q.size * (q.kind === 'dust' ? (1.3 - a * 0.4) : a), 0, Math.PI * 2); ctx.fill();
      }
    });
    ctx.globalAlpha = 1;
    ctx.font = '700 15px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    this.floaters.forEach(f => {
      ctx.globalAlpha = Math.min(1, f.life / (f.max * 0.6));
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,4,20,0.8)'; ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
    });
    ctx.globalAlpha = 1;

    A.drawWorldFront(ctx, this.world, st);
    if (this.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${(this.flash * 0.45).toFixed(3)})`; ctx.fillRect(0, 0, W, H); }
    ctx.restore();

    if (this.screen === 'select') this.drawPreviews();
  }

  drawPlayer(ctx, t) {
    const p = this.player, A = this.art, G = this.groundY;
    const id = this.save.selected;
    const dead = this.state === 'GAMEOVER' && this.corpse;
    const playing = this.state === 'PLAYING' || this.state === 'PAUSED';
    let o;
    if (dead) {
      const c = this.corpse;
      o = { x: c.x + 13, y: c.y, scale: 1.2, state: 'hit', t, vy: 0, tumble: c.rot, flash: this.flash, speed: 6 };
    } else {
      let state = 'run';
      if (!p.isGrounded) state = p.spin > 0 ? 'double' : 'air';
      else if (p.isSliding) state = 'slide';
      const blink = p.invulnerableTimer > 0 && Math.floor(p.invulnerableTimer / 5) % 2 === 0;
      o = {
        x: p.x + 13, y: p.y + p.h, scale: 1.2, state, phase: p.runAnimFrame, t, vy: p.vy, landT: p.landTimer,
        spin: p.spin, speed: playing ? this.speed : 6, alpha: blink ? 0.45 : 1
      };
      // soft shadow on the roof, shrinking as the runner rises
      const lift = Math.max(0, G - (p.y + p.h));
      ctx.fillStyle = `rgba(0,0,10,${Math.max(0.08, 0.38 - lift / 420).toFixed(3)})`;
      ctx.beginPath(); ctx.ellipse(p.x + 13, G + 2, Math.max(8, 22 - lift / 12), 4, 0, 0, Math.PI * 2); ctx.fill();
      // double-jump afterimages
      if (p.spin > 0 && !this.reducedMotion) A.glow(ctx, p.x + 13, p.y + p.h / 2, 38, '#9b7bff', 0.35);
    }
    A.drawCharacter(ctx, id, o);

    if (!dead && playing) {
      const cx = p.x + 13, cy = p.y + p.h / 2;
      const mr = this.core.magnetRadius(this.upgrades.magnet);
      if (mr > 0 && this.state === 'PLAYING') {
        ctx.save(); ctx.strokeStyle = 'rgba(255,201,61,0.22)'; ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 10]); ctx.lineDashOffset = -t * 30;
        ctx.beginPath(); ctx.arc(cx, cy, mr, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
      if (this.shield.active) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 5);
        const g = ctx.createRadialGradient(cx, cy, 14, cx, cy, 50);
        g.addColorStop(0, 'rgba(90,209,255,0)'); g.addColorStop(0.75, `rgba(90,209,255,${(0.1 + pulse * 0.08).toFixed(3)})`); g.addColorStop(1, 'rgba(160,230,255,0.55)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, 34, 50, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(190,240,255,0.7)'; ctx.lineWidth = 1.4; ctx.stroke();
      }
    }
  }

  /** Large live previews on the runner cards. */
  drawPreviews() {
    if (!this.previewCanvases || !this.previewCanvases.length) return;
    const A = this.art, t = this.clock;
    this.previewCanvases.forEach(cv => {
      const id = cv.getAttribute('data-char');
      const meta = this.core.characterById(id);
      if (!meta || !cv.getContext) return;
      const g = cv.getContext('2d'), w = cv.width, h = cv.height;
      const locked = !this.save.isUnlocked(id);
      g.clearRect(0, 0, w, h);
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#120b2e'); bg.addColorStop(1, '#2a1650');
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      A.glow(g, w / 2, h * 0.55, w * 0.62, meta.accent, locked ? 0.25 : 0.5);
      // floor
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, h * 0.86, w, 2);
      g.fillStyle = meta.accent; g.globalAlpha = 0.6; g.fillRect(w * 0.18, h * 0.86, w * 0.64, 2); g.globalAlpha = 1;
      const sel = this.save.selected === id;
      const sc = Math.min(w / 70, h / 92);
      const draw = c2 => A.drawCharacter(c2, id, {
        x: w / 2, y: h * 0.86, scale: sc, state: this.reducedMotion || !sel && locked ? 'idle' : (sel ? 'run' : 'idle'),
        phase: t * 7.5, t, speed: 9
      });
      if (locked) {
        // dim the runner so a locked card reads as "not yet yours"
        const tmp = typeof document !== 'undefined' && document.createElement ? document.createElement('canvas') : null;
        if (tmp) {
          tmp.width = w; tmp.height = h;
          const tg = tmp.getContext('2d'); draw(tg);
          tg.globalCompositeOperation = 'source-atop'; tg.fillStyle = 'rgba(14,8,34,0.58)'; tg.fillRect(0, 0, w, h);
          g.drawImage(tmp, 0, 0);
        } else draw(g);
      } else draw(g);
    });
  }

  /* ================================================================== HUD */

  updateHUD(force) {
    const d = `${Math.floor(this.distance)}m`;
    const set = (key, el, val) => { if (el && (force || this._hud[key] !== val)) { el.textContent = val; this._hud[key] = val; } };
    this._hud = this._hud || {};
    set('d', this.distEl, d);
    set('c', this.coinsEl, String(this.runCoins));
    set('s', this.scoreEl, String(this.score));
    set('b', this.bestEl, String(Math.max(this.highScore, this.score)));
    if (this.shieldChip) this.cls(this.shieldChip, 'hidden', !this.shield.active);
    if (this.magnetChip) this.cls(this.magnetChip, 'hidden', !(this.upgrades.magnet > 0 && this.state === 'PLAYING'));
    if (this.coinsEl && this.coinsEl.parentNode && this.coinsEl.parentNode.classList) this.cls(this.coinsEl.parentNode, 'pulse', this.coinPulse > 0);
  }

  /* ================================================================== screens */

  setScreen(name) {
    const root = this.wrapper;
    if (root && root.setAttribute) root.setAttribute('data-rn-screen', name || 'play');
    const showOverlay = name === 'menu' || name === 'pause' || name === 'over';
    this.cls(this.overlay, 'hidden', !showOverlay);
    this.cls(this.selectPanel, 'hidden', name !== 'select');
    this.cls(this.shopPanel, 'hidden', name !== 'shop');
    if (this.hud && this.hud.classList) this.cls(this.hud, 'rn-hud-off', name === 'menu' || name === 'select' || name === 'shop');
    if (this.walletVal) this.walletVal.textContent = String(this.save.coins);
    this.updateHUD(true);
  }

  setPlayButton(iconName, text) {
    this.btnPlay.innerHTML = `<span class="rn-btn-ico">${this.art.icon(iconName, 20)}</span><span class="rn-btn-txt">${text}</span>`;
  }

  /** classList.toggle with a force flag, built on add/remove so even minimal DOM stand-ins work. */
  cls(el, name, on) { if (el && el.classList) el.classList[on ? 'add' : 'remove'](name); }

  focusSoon(el) { if (el && el.focus) { try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } }

  showMenu() {
    this.screen = 'menu'; this.returnScreen = 'menu';
    this.overlayShown = true;
    const c = this.core.characterById(this.save.selected);
    this.kicker.textContent = 'Endless Runner';
    this.overlayTitle.textContent = 'CYBER RUNNER';
    this.overlayDesc.textContent = `Sprint across neon rooftops as ${c.name}. Jump spikes and crates, slide under drones and gates, and collect coins to unlock runners and upgrades.`;
    this.overlayStats.classList.add('hidden');
    this.overlayStats.innerHTML = '';
    this.setPlayButton('play', 'START RUN');
    this.menuRow.classList.remove('hidden');
    this.btnMenu.classList.add('hidden');
    this.keysEl.classList.remove('hidden');
    this.setScreen('menu');
    this.focusSoon(this.btnPlay);
  }

  showPause() {
    this.screen = 'pause';
    this.overlayShown = true;
    this.kicker.textContent = 'Run in progress';
    this.overlayTitle.textContent = 'PAUSED';
    this.overlayDesc.textContent = 'Runner halted. Press RESUME or P to pick up the pace.';
    this.overlayStats.innerHTML = this.statBoxes([
      ['DISTANCE', `${Math.floor(this.distance)}m`], ['COINS', `+${this.runCoins}`], ['SCORE', String(this.score)]
    ]);
    this.overlayStats.classList.remove('hidden');
    this.setPlayButton('play', 'RESUME');
    this.menuRow.classList.add('hidden');
    this.btnMenu.classList.remove('hidden');
    this.keysEl.classList.add('hidden');
    this.setScreen('pause');
    this.focusSoon(this.btnPlay);
  }

  showGameOver() {
    this.screen = 'over'; this.returnScreen = 'over';
    this.overlayShown = true;
    const earned = this.lastBanked || 0;
    this.kicker.textContent = this.newBest ? 'New best score' : 'Run over';
    this.overlayTitle.textContent = 'RUN TERMINATED';
    this.overlayDesc.textContent = earned > 0
      ? `${earned} coin${earned === 1 ? '' : 's'} banked. Spend them in the shop or on a new runner.`
      : 'You collided with a cyber hazard. Jump back in and set a new distance record!';
    this.overlayStats.innerHTML = this.statBoxes([
      ['DISTANCE', `${Math.floor(this.distance)}m`], ['COINS', `+${earned}`], ['SCORE', String(this.score)],
      ['BEST', String(this.highScore)]
    ], this.newBest);
    this.overlayStats.classList.remove('hidden');
    this.setPlayButton('restart', 'RUN AGAIN');
    this.menuRow.classList.remove('hidden');
    this.btnMenu.classList.add('hidden');
    this.keysEl.classList.add('hidden');
    this.setScreen('over');
    this.focusSoon(this.btnPlay);
  }

  statBoxes(rows, newBest) {
    return rows.map(r => `<div class="stat-box${r[0] === 'BEST' && newBest ? ' rn-new' : ''}"><span class="lbl">${r[0]}${r[0] === 'BEST' && newBest ? ' · NEW' : ''}</span><span class="num">${r[1]}</span></div>`).join('');
  }

  say(msg) { if (this.liveEl) this.liveEl.textContent = msg; }

  backFromPanel() {
    if (this.state === 'GAMEOVER' && this.returnScreen === 'over') this.showGameOver();
    else this.showMenu();
  }

  /* ----- character select ----- */
  openSelect() {
    if (this.state === 'PLAYING' || this.state === 'PAUSED') return;
    this.screen = 'select';
    this.overlayShown = false;
    this.renderSelect();
    this.setScreen('select');
    if (this.reducedMotion || !this.animId) { this.requestFrame(); }
  }

  renderSelect(focus) {
    const A = this.art, save = this.save, coins = save.coins;
    const cards = this.core.CHARACTERS.map(c => {
      const owned = save.isUnlocked(c.id), sel = save.selected === c.id;
      let btn;
      if (sel) btn = `<button type="button" class="rn-btn rn-btn-sel" disabled data-focus="s-${c.id}">${A.icon('check', 18)}<span>Selected</span></button>`;
      else if (owned) btn = `<button type="button" class="rn-btn rn-btn-go" data-action="select" data-id="${c.id}" data-focus="s-${c.id}">${A.icon('runner', 18)}<span>Select</span></button>`;
      else if (coins >= c.price) btn = `<button type="button" class="rn-btn rn-btn-go" data-action="unlock" data-id="${c.id}" data-focus="s-${c.id}">${A.icon('coin', 18)}<span>Unlock for ${c.price}</span></button>`;
      else btn = `<button type="button" class="rn-btn" aria-disabled="true" data-action="unlock" data-id="${c.id}" data-focus="s-${c.id}">${A.icon('lock', 18)}<span>Need ${c.price - coins} more</span></button>`;
      const status = sel ? '<span class="rn-tag rn-tag-sel">Selected</span>' : owned ? '<span class="rn-tag rn-tag-own">Unlocked</span>' : `<span class="rn-tag rn-tag-lock">${A.icon('lock', 13)} Locked</span>`;
      const price = owned ? '<span class="rn-price rn-price-free">Owned</span>' : `<span class="rn-price">${A.icon('coin', 16)}${c.price}</span>`;
      return `<article class="rn-card${sel ? ' is-selected' : ''}${owned ? '' : ' is-locked'}" style="--accent:${c.accent};--accent2:${c.accent2}" data-char-card="${c.id}" aria-label="${c.name}, ${owned ? 'unlocked' : 'locked, ' + c.price + ' coins'}">
        <canvas class="rn-preview" data-char="${c.id}" width="240" height="190" aria-hidden="true"></canvas>
        <div class="rn-card-body">
          <div class="rn-card-top"><h3>${c.name}</h3>${status}</div>
          <p class="rn-role">${c.role}</p>
          <p class="rn-desc">${c.desc}</p>
          <div class="rn-card-foot">${price}${btn}</div>
        </div></article>`;
    }).join('');
    const sc = this.core.characterById(save.selected);
    this.selectPanel.innerHTML = `
      <div class="rn-panel-head">
        <button type="button" class="rn-btn rn-btn-ghost" data-action="back" data-focus="back">${A.icon('back', 18)}<span>Back</span></button>
        <div class="rn-panel-title"><p class="rn-kicker">Roster</p><h2>CHOOSE YOUR RUNNER</h2></div>
        <div class="rn-wallet" id="select-wallet">${A.icon('coin', 18)}<span class="rn-wallet-val">${coins}</span><span class="rn-wallet-lbl">coins</span></div>
      </div>
      <div class="rn-cards">${cards}</div>
      <div class="rn-panel-foot"><p>All runners play exactly the same. Pick the one you like; only upgrades change the gameplay.</p>
        <button type="button" class="arcade-btn-primary rn-btn-primary" data-action="play" data-focus="play"><span class="rn-btn-ico">${A.icon('play', 20)}</span><span class="rn-btn-txt">PLAY AS ${sc.name}</span></button></div>`;
    this.previewCanvases = this.collectPreviews();
    this.refocus(focus);
    this.drawPreviews();
  }

  collectPreviews() {
    const list = this.selectPanel.querySelectorAll ? this.selectPanel.querySelectorAll('canvas.rn-preview') : [];
    return Array.prototype.slice.call(list || []);
  }

  refocus(key) {
    if (!key) return;
    const el = (this.selectPanel.classList.contains('hidden') ? this.shopPanel : this.selectPanel).querySelector(`[data-focus="${key}"]`);
    this.focusSoon(el);
  }

  onSelectAction(action, id) {
    if (action === 'back') return this.backFromPanel();
    if (action === 'play') { this.sound?.playClick(); return this.start(); }
    if (action === 'select') {
      const r = this.save.selectCharacter(id);
      if (r.ok) { this.sound?.playClick(); this.say(`${this.core.characterById(id).name} selected`); }
      return this.renderSelect(`s-${id}`);
    }
    if (action === 'unlock') {
      const r = this.save.unlockCharacter(id);
      const c = this.core.characterById(id);
      if (r.ok) {
        this.save.selectCharacter(id);
        this.sfxUnlock(); this.say(`${c.name} unlocked and selected`);
      } else {
        this.sfxDeny(); this.say(r.reason === 'coins' ? `Not enough coins. Need ${r.missing} more.` : 'Cannot unlock');
        this.pulseWallet();
      }
      return this.renderSelect(`s-${id}`);
    }
    return undefined;
  }

  pulseWallet() {
    const w = this.container.querySelector ? this.container.querySelector('.rn-panel:not(.hidden) .rn-wallet') : null;
    if (w && w.classList) { w.classList.remove('rn-deny'); void (w.offsetWidth); w.classList.add('rn-deny'); }
  }

  /* ----- upgrade shop ----- */
  openShop() {
    if (this.state === 'PLAYING' || this.state === 'PAUSED') return;   // the shop never interrupts a run
    this.screen = 'shop';
    this.overlayShown = false;
    this.renderShop();
    this.setScreen('shop');
  }

  renderShop(focus) {
    const A = this.art, save = this.save;
    const cards = this.core.UPGRADES.map(u => {
      const lv = save.level(u.id), max = u.prices.length, price = save.nextPrice(u.id), maxed = price === null;
      const pips = Array.from({ length: max }, (_, i) => `<span class="rn-pip${i < lv ? ' on' : ''}"></span>`).join('');
      const status = maxed ? '<span class="rn-tag rn-tag-sel">Maxed</span>' : lv > 0 ? '<span class="rn-tag rn-tag-own">Active</span>' : `<span class="rn-tag rn-tag-lock">${A.icon('lock', 13)} Locked</span>`;
      const now = this.core.describeLevel(u.id, lv);
      const next = maxed ? 'Highest level reached' : `Next: ${this.core.describeLevel(u.id, lv + 1)}`;
      let btn;
      if (maxed) btn = `<button type="button" class="rn-btn rn-btn-sel" disabled data-focus="u-${u.id}">${A.icon('check', 18)}<span>Max level</span></button>`;
      else if (save.coins >= price) btn = `<button type="button" class="rn-btn rn-btn-go" data-action="buy" data-id="${u.id}" data-focus="u-${u.id}">${A.icon('coin', 18)}<span>${lv === 0 ? 'Buy' : 'Upgrade'} · ${price}</span></button>`;
      else btn = `<button type="button" class="rn-btn" aria-disabled="true" data-action="buy" data-id="${u.id}" data-focus="u-${u.id}">${A.icon('lock', 18)}<span>Need ${price - save.coins} more</span></button>`;
      return `<article class="rn-up${maxed ? ' is-max' : ''}" aria-label="${u.name}, level ${lv} of ${max}">
        <div class="rn-up-ico">${A.icon(u.icon, 26)}</div>
        <div class="rn-up-main">
          <div class="rn-up-top"><h3>${u.name}</h3>${status}</div>
          <p class="rn-desc">${u.desc}</p>
          <p class="rn-effect"><strong>${now}</strong><span>${next}</span></p>
          <div class="rn-up-foot"><div class="rn-pips" role="img" aria-label="Level ${lv} of ${max}">${pips}<span class="rn-lv">Lv ${lv}/${max}</span></div>${btn}</div>
        </div></article>`;
    }).join('');
    this.shopPanel.innerHTML = `
      <div class="rn-panel-head">
        <button type="button" class="rn-btn rn-btn-ghost" data-action="back" data-focus="back">${A.icon('back', 18)}<span>Back</span></button>
        <div class="rn-panel-title"><p class="rn-kicker">Upgrades</p><h2>UPGRADE SHOP</h2></div>
        <div class="rn-wallet" id="shop-wallet">${A.icon('coin', 18)}<span class="rn-wallet-val">${save.coins}</span><span class="rn-wallet-lbl">coins</span></div>
      </div>
      <div class="rn-ups">${cards}</div>
      <p class="rn-panel-note">Upgrades are saved on this device and apply to every runner.</p>`;
    this.refocus(focus);
  }

  onShopAction(action, id) {
    if (action === 'back') return this.backFromPanel();
    if (action === 'buy') {
      const r = this.save.buyUpgrade(id);
      const u = this.core.upgradeById(id);
      if (r.ok) { this.sfxBuy(); this.say(`${u.name} upgraded to level ${r.level}`); }
      else { this.sfxDeny(); this.say(r.reason === 'coins' ? `Not enough coins. Need ${r.missing} more.` : `${u.name} is at max level`); this.pulseWallet(); }
      this.renderShop(`u-${id}`);
    }
    return undefined;
  }

  /* ================================================================== teardown */

  destroy() {
    this.bankRun();
    this.persistHighScore();
    this.destroyed = true;
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.animId);
    clearTimeout(this.swipeTimer);
    window.removeEventListener('keydown', this.keydownHandler);
    window.removeEventListener('keyup', this.keyupHandler);
    window.removeEventListener('pagehide', this.pageHideHandler);
    if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', this.visibilityHandler);
    this.state = 'PAUSED';
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { EndlessRunnerGame };
}
