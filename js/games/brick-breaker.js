/**
 * Brick Breaker - premium arcade edition.
 *
 * 12 hand-built sectors, six brick types (normal, armored, explosive, bonus, chain, wall),
 * six capsules (multi-ball, wide paddle, slow motion, x2 score, laser paddle, extra life),
 * a timed combo multiplier, 3D-styled bricks pre-rendered to sprites, glowing balls with trails
 * and a layered parallax backdrop.
 *
 * Engineering notes
 *  - One requestAnimationFrame loop at a time (scheduleLoop() always cancels the previous id).
 *  - All timers (capsules, combo, serve) run on the GAME clock, so pausing freezes them.
 *  - Physics is sub-stepped, so a fast ball can never tunnel through a brick.
 *  - Public contract kept from the old engine: ids #bricks-*, width 520, paddleX / paddleWidth,
 *    states START | PLAYING | PAUSED | GAMEOVER | VICTORY (+ STAGECLEAR), localStorage key
 *    'arcade_bricks_highscore', start() / pause() / resume() / restart() / destroy().
 */

const BB_W = 520;
const BB_H = 480;
const BB_COLS = 10;
const BB_BRICK_W = 44;
const BB_BRICK_H = 20;
const BB_GAP = 4;
const BB_OX = (BB_W - (BB_COLS * BB_BRICK_W + (BB_COLS - 1) * BB_GAP)) / 2;
const BB_OY = 54;
const BB_PADDLE_Y = BB_H - 30;
const BB_PADDLE_H = 14;
const BB_PADDLE_BASE = 92;
const BB_PADDLE_WIDE = 142;
const BB_BALL_R = 6.5;
const BB_MAX_BALLS = 6;
const BB_MAX_LIVES = 5;
const BB_START_LIVES = 3;
const BB_COMBO_WINDOW = 140;           // game-clock units (60 per second) a combo survives without a hit
const BB_COMBO_STEP = 6;               // hits per multiplier tier
const BB_COMBO_MAX_MULT = 5;
const BB_SERVE_FRAMES = 78;            // automatic launch delay at the start of a stage / after a lost ball
const BB_FX_FRAMES = { wide: 720, slow: 480, boost: 720, laser: 480 };   // 12s, 8s, 12s, 8s
const BB_SLOW_FACTOR = 0.65;

/**
 * Sector maps, 10 columns wide.  n normal | a armored (2 hits) | A armored (3 hits)
 * x explosive | b bonus | s chain (lightning) | # unbreakable wall | . empty
 */
const BB_LEVELS = [
  { name: 'Boot Sequence', speed: 4.6, map: [
    '..........',
    'nnnnnnnnnn',
    'nnnbnnbnnn',
    'nnnnnnnnnn',
    '..nnnnnn..'] },
  { name: 'Chevron', speed: 4.8, map: [
    'n........n',
    'nn......nn',
    'nnn....nnn',
    'nnnb..bnnn',
    'nnnnnnnnnn',
    '.nnnnnnnn.'] },
  { name: 'Plated Core', speed: 5.0, map: [
    'nnnnnnnnnn',
    'nnaaaaaann',
    'nnaAAAAann',
    'nnaaaaaann',
    'nnnnbbnnnn',
    '..nnnnnn..'] },
  { name: 'Powder Keg', speed: 5.2, map: [
    'nnnnnnnnnn',
    'nannxxnann',
    'nnnnnnnnnn',
    'nxnnaannxn',
    'nnnnnnnnnn',
    'bnnnnnnnnb'] },
  { name: 'Checker Storm', speed: 5.4, map: [
    'nanananana',
    'ansnnnnsna',
    'nanananana',
    'ananbbanan',
    'nanananana',
    'ansnnnnsna'] },
  { name: 'The Fortress', speed: 5.6, map: [
    '#.nnnnnn.#',
    '#.naaaan.#',
    '#.nAxxAn.#',
    '#.naaaan.#',
    '#.nnbbnn.#',
    '##......##'] },
  { name: 'Diamond Vault', speed: 5.8, map: [
    '....nn....',
    '...naan...',
    '..naAAan..',
    '.naAxxAan.',
    '..naAAan..',
    '...nbbn...',
    '....nn....'] },
  { name: 'Twin Towers', speed: 6.0, map: [
    'AA..ss..AA',
    'aa..nn..aa',
    'nn..xx..nn',
    'aa.#bb#.aa',
    'nn..nn..nn',
    'AA..aa..AA',
    'xx......xx'] },
  { name: 'Storm Front', speed: 6.2, map: [
    'ssnnssnnss',
    'nnaannaann',
    'snnxxxxnns',
    'nAnnbbnnAn',
    'snnaaaanns',
    'nnssnnssnn'] },
  { name: 'Labyrinth', speed: 6.4, map: [
    'aaaaaaaa.a',
    'a#######.a',
    'a.xnnsn#.a',
    'a.#####n.a',
    'a.nbnAn#.a',
    'a#######.a',
    'aaaaaaaa.a'] },
  { name: 'Reactor', speed: 6.7, map: [
    'AAAAAAAAAA',
    'AsxnnnnxsA',
    'AxAaaaaAxA',
    'AnabbbbanA',
    'AxAaaaaAxA',
    'AsxnnnnxsA',
    'AAAAAAAAAA'] },
  { name: 'Vault Core', speed: 7.0, map: [
    'A#A.ss.A#A',
    'xAAaaaaAAx',
    'nAbAxxAbAn',
    'sAaAAAAaAs',
    'nAxAbbAxAn',
    'xAAaaaaAAx',
    'A#A.ss.A#A',
    '..xA..Ax..'] }
];

/** Colour themes (two stages each). rows: normal-brick colours by row. bg: backdrop tints. */
const BB_THEMES = [
  { name: 'ember',   rows: ['#ff5c39', '#ff8a4c', '#ffb347', '#ffd36b', '#ff7a59'], bg: ['#1b0f0a', '#2a140c'], glow: '#ff7a3d' },
  { name: 'volt',    rows: ['#d6ff3d', '#8ef05a', '#2fe0a2', '#27c5d9', '#5a9bff'], bg: ['#0c1409', '#0f1d12'], glow: '#d6ff3d' },
  { name: 'violet',  rows: ['#b48cff', '#8f6bff', '#ff6bd6', '#ff8ab3', '#6b8bff'], bg: ['#120d1c', '#1b1030'], glow: '#b48cff' },
  { name: 'glacier', rows: ['#7fe9ff', '#4fc3ff', '#8fa8ff', '#b8f0ff', '#5ad1c8'], bg: ['#08141b', '#0b2230'], glow: '#4fc3ff' },
  { name: 'gilded',  rows: ['#ffd36b', '#ffb347', '#ffe6a3', '#f2a43a', '#ffc861'], bg: ['#1a1408', '#2a2010'], glow: '#ffc83d' },
  { name: 'crimson', rows: ['#ff4d6d', '#ff7a90', '#ff2f5a', '#ff9bb0', '#d6355a'], bg: ['#1c0a10', '#2c0d18'], glow: '#ff4d6d' }
];

const BB_BRICK_INFO = {
  normal:    { hits: 1, kill: 50,  drop: 0.10 },
  armor:     { hits: 2, kill: 80,  drop: 0.16 },
  explosive: { hits: 1, kill: 120, drop: 0.0 },
  bonus:     { hits: 1, kill: 300, drop: 1.0 },
  chain:     { hits: 1, kill: 150, drop: 0.22 },
  wall:      { hits: Infinity, kill: 0, drop: 0 }
};
const BB_HIT_SCORE = 10;

const BB_POWERUPS = {
  multi: { label: 'x3', name: 'MULTI-BALL',    color: '#27e0ff', weight: 22 },
  wide:  { label: '<>', name: 'WIDE PADDLE',   color: '#7dff7a', weight: 20 },
  slow:  { label: 'SL', name: 'SLOW MOTION',   color: '#b48cff', weight: 14 },
  boost: { label: 'x2', name: 'SCORE x2',      color: '#ffc83d', weight: 16 },
  laser: { label: 'LZ', name: 'LASER PADDLE',  color: '#ff5c7a', weight: 14 },
  life:  { label: '+1', name: 'EXTRA LIFE',    color: '#ff8ad8', weight: 4 }
};

/* ---------- tiny colour helpers ---------- */
function bbHexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function bbMix(hex, target, amt) {
  const [r, g, b] = bbHexToRgb(hex);
  const t = target === 'white' ? 255 : 0;
  const f = (v) => Math.round(v + (t - v) * amt);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function bbRgba(hex, a) {
  const [r, g, b] = bbHexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
function bbClamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function bbRoundRect(ctx, x, y, w, h, r) {
  if (typeof ctx.roundRect === 'function') { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); return; }
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Plain-data description of a stage, used by the engine and by the tests. */
function bbDescribeLevel(index) {
  const lvl = BB_LEVELS[index];
  let breakable = 0, hitPoints = 0;
  lvl.map.forEach(row => row.split('').forEach(ch => {
    if (ch === '.' || ch === '#') return;
    breakable++;
    hitPoints += ch === 'a' ? 2 : (ch === 'A' ? 3 : 1);
  }));
  return { name: lvl.name, speed: lvl.speed, breakable, hitPoints };
}

class BrickBreakerGame {
  constructor(container, sound) {
    this.container = container;
    this.sound = sound;
    this.storageKey = 'arcade_bricks_highscore';
    this.highScore = this.readHighScore();

    this.width = BB_W;
    this.height = BB_H;
    this.rng = Math.random;            // replaceable in tests

    this.basePaddleWidth = BB_PADDLE_BASE;
    this.paddleWidth = BB_PADDLE_BASE;
    this.paddleHeight = BB_PADDLE_H;
    this.paddleX = (BB_W - BB_PADDLE_BASE) / 2;
    this.paddleSpeed = 8;

    this.balls = [];
    this.bricks = [];
    this.particles = [];
    this.powerups = [];
    this.lasers = [];
    this.arcs = [];
    this.texts = [];

    this.score = 0;
    this.lives = BB_START_LIVES;
    this.level = 1;
    this.maxLevels = BB_LEVELS.length;
    this.state = 'START';              // START | PLAYING | PAUSED | STAGECLEAR | GAMEOVER | VICTORY
    this.animId = null;
    this.lastTs = 0;
    this.clock = 0;

    this.combo = 0;
    this.bestCombo = 0;
    this.comboTimer = 0;
    this.fx = { wide: 0, slow: 0, boost: 0, laser: 0 };
    this.laserCooldown = 0;
    this.serving = false;
    this.serveTimer = 0;
    this.stageLost = false;            // a life was lost on this stage (no flawless bonus)
    this.stageBonus = 0;
    this.shake = 0;
    this.flash = 0;
    this.dpr = 1;
    this.sprites = new Map();
    this.keys = { left: false, right: false };
    this.stats = { bricks: 0, caps: 0 };

    this.keydownHandler = this.handleKeyDown.bind(this);
    this.keyupHandler = this.handleKeyUp.bind(this);
    this.pointerMoveHandler = this.handlePointerMove.bind(this);
    this.visibilityHandler = this.handleVisibility.bind(this);
    this.loop = this.loop.bind(this);
    this.theme = BB_THEMES[0];
  }

  /* ------------------------------------------------------------------ setup */

  readHighScore() {
    try { return parseInt(localStorage.getItem(this.storageKey) || '0', 10) || 0; } catch (e) { return 0; }
  }

  isSmallScreen() { return typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth < 640; }
  prefersReducedMotion() {
    try { return !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (e) { return false; }
  }

  init() {
    this.container.innerHTML = `
      <div class="game-wrapper bricks-arcade">
        <div class="game-hud bb-hud">
          <div class="hud-stat"><span class="icon"></span><span class="lbl">SCORE</span><span id="bricks-score" class="val">0</span></div>
          <div class="hud-stat"><span class="icon"></span><span class="lbl">BEST</span><span id="bricks-high-score" class="val">${this.highScore}</span></div>
          <div class="hud-stat"><span class="icon"></span><span class="lbl">LIVES</span><span id="bricks-lives" class="val bb-lives"></span></div>
          <div class="hud-stat"><span class="icon"></span><span class="lbl">STAGE</span><span id="bricks-level" class="val">1</span></div>
          <div class="hud-stat bb-combo"><span class="icon"></span><span class="lbl">COMBO</span><span id="bricks-combo" class="val">x1</span><i class="bb-combo-bar"><b id="bricks-combo-bar"></b></i></div>
          <div class="hud-controls-bar">
            <button id="bricks-btn-pause" class="arcade-hud-btn" title="Pause Game (P)" aria-label="Pause game"></button>
            <button id="bricks-btn-restart" class="arcade-hud-btn" title="Restart Game" aria-label="Restart game"></button>
          </div>
        </div>
        <div class="canvas-container">
          <canvas id="bricks-canvas" width="${this.width}" height="${this.height}" aria-label="Brick Breaker game board"></canvas>
          <div id="bricks-overlay" class="game-overlay">
            <div class="overlay-modal bb-modal">
              <span id="bricks-overlay-kicker" class="bb-kicker">12 SECTORS</span>
              <h2 id="bricks-overlay-title" class="neon-title">BRICK BREAKER</h2>
              <p id="bricks-overlay-desc">Smash through 12 sectors of armored, explosive and bonus bricks. Chain hits to build a score multiplier and catch the falling capsules.</p>
              <div id="bricks-overlay-stats" class="modal-stats hidden"></div>
              <ul id="bricks-overlay-legend" class="bb-legend" aria-label="Brick types">
                <li><i class="bb-chip armor"></i>Armored</li><li><i class="bb-chip explosive"></i>Explosive</li>
                <li><i class="bb-chip bonus"></i>Bonus</li><li><i class="bb-chip chain"></i>Chain</li>
              </ul>
              <button id="bricks-btn-play" class="arcade-btn-primary">LAUNCH BALL</button>
            </div>
          </div>
        </div>
        <div class="touch-paddle-controls">
          <button class="touch-paddle-btn left" id="touch-left">&#9664; MOVE LEFT</button>
          <button class="touch-paddle-btn right" id="touch-right">MOVE RIGHT &#9654;</button>
        </div>
      </div>
    `;

    const q = (s) => this.container.querySelector(s);
    this.canvas = q('#bricks-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.scoreEl = q('#bricks-score');
    this.highScoreEl = q('#bricks-high-score');
    this.livesEl = q('#bricks-lives');
    this.levelEl = q('#bricks-level');
    this.comboEl = q('#bricks-combo');
    this.comboBarEl = q('#bricks-combo-bar');
    this.overlay = q('#bricks-overlay');
    this.overlayKicker = q('#bricks-overlay-kicker');
    this.overlayTitle = q('#bricks-overlay-title');
    this.overlayDesc = q('#bricks-overlay-desc');
    this.overlayStats = q('#bricks-overlay-stats');
    this.overlayLegend = q('#bricks-overlay-legend');
    this.btnPlay = q('#bricks-btn-play');
    this.btnPause = q('#bricks-btn-pause');
    this.btnRestart = q('#bricks-btn-restart');

    // Sharp on retina screens: the backing store is larger, the logical board stays 520 x 480.
    this.dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
    if (this.dpr > 1) {
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
    }
    this.canvas.style.width = this.width + 'px';
    this.canvas.style.aspectRatio = this.width + ' / ' + this.height;
    this.reduceMotion = this.prefersReducedMotion();
    this.maxParticles = this.reduceMotion ? 60 : (this.isSmallScreen() ? 140 : 260);

    this.btnPlay.addEventListener('click', () => {
      this.sound?.playClick?.();
      if (this.state === 'PAUSED') this.resume();
      else if (this.state === 'STAGECLEAR') this.nextStage();
      else this.start();
    });
    this.btnPause.addEventListener('click', () => {
      if (this.state === 'PLAYING') this.pause();
      else if (this.state === 'PAUSED') this.resume();
    });
    this.btnRestart.addEventListener('click', () => { this.sound?.playClick?.(); this.restart(); });

    // Touch buttons (kept from the old engine) + mouse equivalents
    const hold = (el, key) => {
      const down = (e) => { if (e.preventDefault) e.preventDefault(); this.keys[key] = true; this.requestLaunch(); };
      const up = (e) => { if (e && e.preventDefault) e.preventDefault(); this.keys[key] = false; };
      el.addEventListener('touchstart', down, { passive: false });
      el.addEventListener('touchend', up, { passive: false });
      el.addEventListener('touchcancel', up, { passive: false });
      el.addEventListener('mousedown', down);
      el.addEventListener('mouseup', up);
      el.addEventListener('mouseleave', up);
    };
    hold(q('#touch-left'), 'left');
    hold(q('#touch-right'), 'right');

    // Board pointer: mouse follows without clicking, touch drags the paddle
    this.canvas.addEventListener('mousemove', this.pointerMoveHandler);
    this.canvas.addEventListener('mousedown', () => this.requestLaunch());
    this.canvas.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length > 0) { if (e.preventDefault) e.preventDefault(); this.pointerMoveHandler(e.touches[0], true); this.requestLaunch(); }
    }, { passive: false });
    this.canvas.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches.length > 0) { if (e.preventDefault) e.preventDefault(); this.pointerMoveHandler(e.touches[0]); }
    }, { passive: false });

    window.addEventListener('keydown', this.keydownHandler);
    window.addEventListener('keyup', this.keyupHandler);
    if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', this.visibilityHandler);

    this.buildLevel(1);
    this.resetPaddleAndBall();
    this.updateHUD();
    this.render();
  }

  /* ------------------------------------------------------------------ input */

  handlePointerMove(e, force) {
    if (this.state !== 'PLAYING') return;
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.width / (rect.width || this.width);
    const clientX = e.clientX !== undefined ? e.clientX : e.pageX;
    const mouseX = (clientX - rect.left) * scaleX;
    this.paddleX = bbClamp(mouseX - this.paddleWidth / 2, 0, this.width - this.paddleWidth);
  }

  handleKeyDown(e) {
    if (e.repeat && (e.key === 'p' || e.key === 'P' || e.key === 'Escape')) return;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      this.keys.left = true;
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      this.keys.right = true;
    } else if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
      if (this.state === 'PLAYING') this.pause();
      else if (this.state === 'PAUSED') this.resume();
    } else if (e.key === ' ' || e.key === 'Enter') {
      if (this.state === 'GAMEOVER' || this.state === 'VICTORY') this.start();
      else if (this.state === 'STAGECLEAR') this.nextStage();
      else if (this.state === 'PLAYING' && this.serving && e.key === ' ') { if (e.preventDefault) e.preventDefault(); this.requestLaunch(); }
    }
  }

  handleKeyUp(e) {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = false;
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = false;
  }

  handleVisibility() {
    if (typeof document !== 'undefined' && document.hidden && this.state === 'PLAYING') this.pause();
  }

  requestLaunch() {
    if (this.state === 'PLAYING' && this.serving) this.launchBall();
  }

  /* ------------------------------------------------------------------ stages */

  buildLevel(lvl) {
    const def = BB_LEVELS[bbClamp(lvl, 1, BB_LEVELS.length) - 1];
    this.theme = BB_THEMES[Math.min(BB_THEMES.length - 1, Math.floor((lvl - 1) / 2))];
    this.bricks = [];
    const pitchX = BB_BRICK_W + BB_GAP, pitchY = BB_BRICK_H + BB_GAP;
    def.map.forEach((row, r) => {
      for (let c = 0; c < BB_COLS; c++) {
        const ch = row[c] || '.';
        if (ch === '.') continue;
        let type = 'normal', hp = 1, color = this.theme.rows[r % this.theme.rows.length];
        if (ch === 'a') { type = 'armor'; hp = 2; color = '#9aa7bd'; }
        else if (ch === 'A') { type = 'armor'; hp = 3; color = '#c9a24a'; }
        else if (ch === 'x') { type = 'explosive'; color = '#ff3b30'; }
        else if (ch === 'b') { type = 'bonus'; color = '#ffc83d'; }
        else if (ch === 's') { type = 'chain'; color = '#2ee6ff'; }
        else if (ch === '#') { type = 'wall'; hp = Infinity; color = '#4b5160'; }
        this.bricks.push({
          x: BB_OX + c * pitchX, y: BB_OY + r * pitchY, w: BB_BRICK_W, h: BB_BRICK_H,
          col: c, row: r, type, hp, maxHp: hp, color, alive: true,
          flash: 0, pop: 0, enter: r * 3 + c * 1.5, age: 0, phase: this.rng() * 6.28
        });
      }
    });
    this.buildBackground();
  }

  breakableLeft() { return this.bricks.reduce((n, b) => n + (b.alive && b.type !== 'wall' ? 1 : 0), 0); }

  levelSpeed() { return BB_LEVELS[this.level - 1].speed; }

  resetPaddleAndBall() {
    this.paddleWidth = this.basePaddleWidth;
    this.paddleX = (this.width - this.paddleWidth) / 2;
    this.fx.wide = 0; this.fx.laser = 0;
    this.lasers = [];
    this.balls = [this.makeBall(this.paddleX + this.paddleWidth / 2, BB_PADDLE_Y - BB_BALL_R - 1, 0, 0)];
    this.balls[0].attached = true;
    this.serving = true;
    this.serveTimer = BB_SERVE_FRAMES;
    this.resetCombo();
  }

  makeBall(x, y, vx, vy) {
    return { x, y, vx, vy, radius: BB_BALL_R, speed: this.levelSpeed(), attached: false, trail: [] };
  }

  launchBall() {
    if (!this.serving) return;
    this.serving = false;
    this.serveTimer = 0;
    const sign = this.rng() > 0.5 ? 1 : -1;
    const ang = (0.18 + this.rng() * 0.3) * sign;
    this.balls.forEach(b => {
      if (!b.attached) return;
      b.attached = false;
      b.vx = Math.sin(ang) * b.speed;
      b.vy = -Math.cos(ang) * b.speed;
    });
    this.sfx('playHit', 520);
  }

  /* ------------------------------------------------------------------ lifecycle */

  start() {
    this.commitScore();
    this.score = 0;
    this.lives = BB_START_LIVES;
    this.level = 1;
    this.stageLost = false;
    this.stageBonus = 0;
    this.stats = { bricks: 0, caps: 0 };
    this.bestCombo = 0;
    this.fx = { wide: 0, slow: 0, boost: 0, laser: 0 };
    this.powerups = []; this.particles = []; this.lasers = []; this.arcs = []; this.texts = [];
    this.shake = 0; this.flash = 0; this.clock = 0;
    this.buildLevel(1);
    this.resetPaddleAndBall();
    this.updateHUD();
    this.state = 'PLAYING';
    if (this.overlay) this.overlay.classList.add('hidden');
    this.scheduleLoop();
  }

  pause() {
    if (this.state !== 'PLAYING') return;
    this.state = 'PAUSED';
    this.keys.left = this.keys.right = false;
    this.showOverlay({
      kicker: 'PAUSED', title: 'PAUSED',
      desc: 'Take a breath. Press RESUME or P to carry on exactly where you stopped.',
      button: 'RESUME', stats: [['SCORE', this.score], ['STAGE', this.level + '/' + this.maxLevels], ['LIVES', this.lives]], legend: false
    });
    if (this.animId != null) { cancelAnimationFrame(this.animId); this.animId = null; }
  }

  resume() {
    if (this.state !== 'PAUSED') return;
    this.state = 'PLAYING';
    this.overlay.classList.add('hidden');
    this.scheduleLoop();
  }

  restart() { this.start(); }

  scheduleLoop() {
    if (this.animId != null) cancelAnimationFrame(this.animId);   // never two loops
    this.lastTs = 0;
    this.animId = requestAnimationFrame(this.loop);
  }

  loop(ts) {
    this.animId = null;
    if (this.state !== 'PLAYING' && this.state !== 'STAGECLEAR' && this.state !== 'VICTORY') return;
    const t = typeof ts === 'number' ? ts : (typeof performance !== 'undefined' ? performance.now() : 0);
    const dt = this.lastTs ? bbClamp((t - this.lastTs) / 16.667, 0.2, 2.5) : 1;
    this.lastTs = t;
    if (this.state === 'PLAYING') this.update(dt);
    else this.updateEffects(dt);
    this.render();
    if (this.state === 'PLAYING' || this.state === 'STAGECLEAR' || this.state === 'VICTORY') this.animId = requestAnimationFrame(this.loop);
  }

  destroy() {
    if (this.animId != null) cancelAnimationFrame(this.animId);
    this.animId = null;
    window.removeEventListener('keydown', this.keydownHandler);
    window.removeEventListener('keyup', this.keyupHandler);
    if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', this.visibilityHandler);
    if (this.canvas && this.canvas.removeEventListener) this.canvas.removeEventListener('mousemove', this.pointerMoveHandler);
    this.state = 'PAUSED';
    this.sprites.clear();
  }

  sfx(name, ...args) {
    const fn = this.sound && this.sound[name];
    if (typeof fn === 'function') { try { fn.apply(this.sound, args); } catch (e) { /* audio must never break play */ } }
  }

  commitScore() {
    if (this.score > this.highScore) {
      this.highScore = this.score;
      try { localStorage.setItem(this.storageKey, String(this.highScore)); } catch (e) { /* storage may be blocked */ }
      if (this.highScoreEl) this.highScoreEl.textContent = this.highScore;
      return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------ game update */

  update(dt = 1) {
    this.clock += dt;
    // paddle
    if (this.keys.left) this.paddleX -= this.paddleSpeed * dt;
    if (this.keys.right) this.paddleX += this.paddleSpeed * dt;
    this.paddleX = bbClamp(this.paddleX, 0, this.width - this.paddleWidth);

    this.updateTimers(dt);
    this.updatePaddleWidth(dt);

    if (this.serving) {
      this.serveTimer -= dt;
      const b = this.balls[0];
      if (b && b.attached) { b.x = this.paddleX + this.paddleWidth / 2; b.y = BB_PADDLE_Y - b.radius - 1; }
      if (this.serveTimer <= 0) this.launchBall();
    } else {
      this.updateBalls(dt);
    }
    this.updateLasers(dt);
    this.updatePowerups(dt);
    this.updateEffects(dt);

    // life lost
    if (!this.serving && this.balls.length === 0) this.loseLife();
    // stage cleared (wait for chain reactions to finish: they resolve instantly inside damageBrick)
    if (this.state === 'PLAYING' && this.breakableLeft() === 0 && this.bricks.length > 0) this.completeStage();
  }

  updateTimers(dt) {
    for (const k of Object.keys(this.fx)) if (this.fx[k] > 0) this.fx[k] = Math.max(0, this.fx[k] - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0 && this.combo > 0) { this.resetCombo(); this.updateHUD(); }
    }
    if (this.fx.laser > 0) {
      this.laserCooldown -= dt;
      if (this.laserCooldown <= 0 && !this.serving) { this.fireLasers(); this.laserCooldown = 24; }
    }
  }

  updatePaddleWidth(dt) {
    const target = this.fx.wide > 0 ? BB_PADDLE_WIDE : this.basePaddleWidth;
    if (this.paddleWidth === target) return;
    const centre = this.paddleX + this.paddleWidth / 2;
    const step = 5 * dt;
    this.paddleWidth = this.paddleWidth < target ? Math.min(target, this.paddleWidth + step) : Math.max(target, this.paddleWidth - step);
    this.paddleX = bbClamp(centre - this.paddleWidth / 2, 0, this.width - this.paddleWidth);
  }

  timeScale() { return this.fx.slow > 0 ? BB_SLOW_FACTOR : 1; }

  updateBalls(dt) {
    const scale = this.timeScale();
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      const travel = Math.hypot(b.vx, b.vy) * dt * scale;
      const steps = Math.max(1, Math.ceil(travel / (b.radius * 0.8)));
      const sx = b.vx * dt * scale / steps, sy = b.vy * dt * scale / steps;
      for (let s = 0; s < steps; s++) {
        b.x += sx; b.y += sy;
        this.collideWalls(b);
        if (this.collidePaddle(b)) break;
        if (this.collideBricks(b)) break;
      }
      // keep the speed honest and avoid near-horizontal stalls
      this.normaliseBall(b);
      if (!this.reduceMotion || b.trail.length < 5) { b.trail.push({ x: b.x, y: b.y }); }
      if (b.trail.length > (this.reduceMotion ? 5 : 13)) b.trail.shift();
      if (b.y - b.radius > this.height) this.balls.splice(i, 1);
    }
  }

  normaliseBall(b) {
    const sp = Math.hypot(b.vx, b.vy) || b.speed;
    const k = b.speed / sp;
    b.vx *= k; b.vy *= k;
    const minV = b.speed * 0.22;
    if (Math.abs(b.vy) < minV) b.vy = (b.vy < 0 ? -1 : 1) * minV;
  }

  collideWalls(b) {
    const r = b.radius;
    if (b.x - r <= 0) { b.x = r; b.vx = Math.abs(b.vx); this.sfx('playHit', 300); }
    else if (b.x + r >= this.width) { b.x = this.width - r; b.vx = -Math.abs(b.vx); this.sfx('playHit', 300); }
    if (b.y - r <= 0) { b.y = r; b.vy = Math.abs(b.vy); this.sfx('playHit', 320); }
  }

  collidePaddle(b) {
    const r = b.radius, px = this.paddleX, pw = this.paddleWidth;
    if (b.vy <= 0) return false;
    if (b.y + r >= BB_PADDLE_Y && b.y <= BB_PADDLE_Y + BB_PADDLE_H * 0.6 && b.x >= px - r * 0.6 && b.x <= px + pw + r * 0.6) {
      const off = bbClamp((b.x - (px + pw / 2)) / (pw / 2), -1, 1);
      const ang = off * (66 * Math.PI / 180);
      const cap = this.levelSpeed() * 1.22;
      b.speed = Math.min(cap, b.speed * 1.012);
      b.vx = b.speed * Math.sin(ang);
      b.vy = -b.speed * Math.cos(ang);
      b.y = BB_PADDLE_Y - r;
      this.paddleKick = 1;
      this.sfx('playHit', 480);
      return true;
    }
    return false;
  }

  /** Circle-vs-rectangle against the closest brick. Returns true when a brick was struck. */
  collideBricks(b) {
    const r = b.radius;
    let hit = null, hitD2 = Infinity, hx = 0, hy = 0;
    for (let i = 0; i < this.bricks.length; i++) {
      const br = this.bricks[i];
      if (!br.alive) continue;
      const cx = bbClamp(b.x, br.x, br.x + br.w), cy = bbClamp(b.y, br.y, br.y + br.h);
      const dx = b.x - cx, dy = b.y - cy, d2 = dx * dx + dy * dy;
      if (d2 <= r * r && d2 < hitD2) { hit = br; hitD2 = d2; hx = dx; hy = dy; }
    }
    if (!hit) return false;
    const br = hit;
    let flipX;
    if (hitD2 > 0) flipX = Math.abs(hx) > Math.abs(hy);
    else {   // centre inside the brick: decide from where the ball came from
      const px = b.x - b.vx, py = b.y - b.vy;
      flipX = (px + r <= br.x || px - r >= br.x + br.w) && !(py + r <= br.y || py - r >= br.y + br.h);
      hx = b.x < br.x + br.w / 2 ? -1 : 1; hy = b.y < br.y + br.h / 2 ? -1 : 1;
    }
    if (flipX) {
      if ((hx > 0 && b.vx < 0) || (hx < 0 && b.vx > 0)) b.vx = -b.vx;
      b.x = hx > 0 ? br.x + br.w + r : br.x - r;
    } else {
      if ((hy > 0 && b.vy < 0) || (hy < 0 && b.vy > 0)) b.vy = -b.vy;
      b.y = hy > 0 ? br.y + br.h + r : br.y - r;
    }
    this.hitBrick(br, 1, 'ball');
    return true;
  }

  /* ------------------------------------------------------------------ bricks & scoring */

  multiplier() { return Math.min(BB_COMBO_MAX_MULT, 1 + Math.floor(this.combo / BB_COMBO_STEP)) * (this.fx.boost > 0 ? 2 : 1); }

  resetCombo() { this.combo = 0; this.comboTimer = 0; }

  bumpCombo() {
    const before = this.multiplier();
    this.combo++;
    this.comboTimer = BB_COMBO_WINDOW;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    if (this.multiplier() > before && this.combo > 1) {
      this.sfx('playCombo', Math.min(6, this.combo / BB_COMBO_STEP + 1));
      this.addText(this.width / 2, 250, 'COMBO x' + Math.min(BB_COMBO_MAX_MULT, 1 + Math.floor(this.combo / BB_COMBO_STEP)), '#d6ff3d', 22);
    }
  }

  addScore(base, x, y, color) {
    const pts = Math.round(base * this.multiplier());
    this.score += pts;
    if (x !== undefined) this.addText(x, y, '+' + pts, color || '#ffffff', pts >= 200 ? 17 : 13);
    return pts;
  }

  /** Damage one brick. source: 'ball' | 'laser' | 'blast' | 'chain'. Returns true if it broke. */
  hitBrick(br, dmg, source) {
    if (!br.alive) return false;
    if (br.type === 'wall') { br.flash = 1; this.sfx('playHit', 220); return false; }
    this.bumpCombo();
    br.hp -= dmg;
    br.flash = 1; br.pop = 1;
    if (br.hp > 0) {
      this.addScore(BB_HIT_SCORE, br.x + br.w / 2, br.y, '#ffffff');
      this.sfx('playHit', 560 + this.combo * 6);
      this.spawnSparks(br.x + br.w / 2, br.y + br.h / 2, br.color, 5);
      this.updateHUD();
      return false;
    }
    this.destroyBrick(br, source);
    this.updateHUD();
    return true;
  }

  destroyBrick(br, source) {
    br.alive = false;
    br.hp = 0;
    this.stats.bricks++;
    const info = BB_BRICK_INFO[br.type];
    const cx = br.x + br.w / 2, cy = br.y + br.h / 2;
    const kill = info.kill + (br.maxHp > 1 ? (br.maxHp - 2) * 30 : 0);
    this.addScore(kill, cx, cy, br.type === 'bonus' ? '#ffc83d' : '#ffffff');
    this.sfx('playHit', 620 + Math.min(300, this.combo * 10));
    this.spawnShards(cx, cy, br.color, br.type === 'explosive' ? 16 : 10);
    this.spawnRing(cx, cy, br.color, 26, 0.9);
    if (source === 'ball') this.shake = Math.max(this.shake, 1.2);
    // capsule drop
    if (info.drop > 0 && this.rng() < info.drop) this.spawnPowerup(cx, cy, br.type === 'bonus');
    if (br.type === 'explosive') this.explode(br);
    else if (br.type === 'chain') this.zap(br);
  }

  explode(br) {
    const cx = br.x + br.w / 2, cy = br.y + br.h / 2;
    this.sfx('playBombExplosion');
    this.shake = Math.max(this.shake, 6);
    this.flash = Math.max(this.flash, 0.35);
    this.spawnRing(cx, cy, '#ff9a3d', 80, 2.4);
    this.spawnSparks(cx, cy, '#ffcf6b', 22);
    const victims = this.bricks.filter(o => o.alive && o !== br && o.type !== 'wall' && Math.abs(o.col - br.col) <= 1 && Math.abs(o.row - br.row) <= 1);
    victims.forEach(v => this.hitBrick(v, 2, 'blast'));
  }

  zap(br) {
    const cx = br.x + br.w / 2, cy = br.y + br.h / 2;
    this.sfx('playLaser');
    const targets = this.bricks
      .filter(o => o.alive && o.type !== 'wall' && o !== br)
      .map(o => ({ o, d: Math.hypot(o.x + o.w / 2 - cx, o.y + o.h / 2 - cy) }))
      .filter(t => t.d <= 130).sort((a, b) => a.d - b.d).slice(0, 3);
    targets.forEach(t => {
      this.arcs.push({ x1: cx, y1: cy, x2: t.o.x + t.o.w / 2, y2: t.o.y + t.o.h / 2, life: 16, max: 16, seed: this.rng() * 100 });
    });
    targets.forEach(t => this.hitBrick(t.o, 1, 'chain'));
  }

  /* ------------------------------------------------------------------ capsules */

  pickPowerupType() {
    const keys = Object.keys(BB_POWERUPS).filter(k => k !== 'life' || this.lives < BB_MAX_LIVES);
    const total = keys.reduce((s, k) => s + BB_POWERUPS[k].weight, 0);
    let roll = this.rng() * total;
    for (const k of keys) { roll -= BB_POWERUPS[k].weight; if (roll <= 0) return k; }
    return keys[0];
  }

  spawnPowerup(x, y, forced, type) {
    const id = type || this.pickPowerupType();
    const def = BB_POWERUPS[id];
    this.powerups.push({ x, y, vy: 1.9, w: 30, h: 18, type: id, label: def.label, color: def.color, wobble: this.rng() * 6 });
  }

  updatePowerups(dt) {
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const p = this.powerups[i];
      p.y += p.vy * dt;
      if (p.y + p.h >= BB_PADDLE_Y && p.y <= BB_PADDLE_Y + BB_PADDLE_H &&
          p.x + p.w / 2 >= this.paddleX && p.x - p.w / 2 <= this.paddleX + this.paddleWidth) {
        this.powerups.splice(i, 1);
        this.applyPowerup(p);
      } else if (p.y > this.height) {
        this.powerups.splice(i, 1);
      }
    }
  }

  /** Accepts a capsule object or a type string. */
  applyPowerup(p) {
    const type = typeof p === 'string' ? p : p.type;
    const def = BB_POWERUPS[type];
    if (!def) return;
    this.stats.caps++;
    this.sfx('playPowerup');
    if (type === 'multi') {
      const src = this.balls.find(b => !b.attached) || this.balls[0];
      if (src && !src.attached) {
        const base = Math.atan2(src.vx, -src.vy);
        [-0.5, 0.5].forEach(d => {
          if (this.balls.length >= BB_MAX_BALLS) return;
          const nb = this.makeBall(src.x, src.y, 0, 0);
          nb.speed = src.speed;
          nb.vx = Math.sin(base + d) * nb.speed; nb.vy = -Math.cos(base + d) * nb.speed;
          this.balls.push(nb);
        });
      }
    } else if (type === 'wide') this.fx.wide = BB_FX_FRAMES.wide;
    else if (type === 'slow') this.fx.slow = BB_FX_FRAMES.slow;
    else if (type === 'boost') this.fx.boost = BB_FX_FRAMES.boost;
    else if (type === 'laser') { this.fx.laser = BB_FX_FRAMES.laser; this.laserCooldown = 0; }
    else if (type === 'life') this.lives = Math.min(BB_MAX_LIVES, this.lives + 1);
    // feedback: banner, burst ring, paddle flash
    this.addText(this.paddleX + this.paddleWidth / 2, BB_PADDLE_Y - 26, def.name, def.color, 15, 52);
    this.spawnRing(this.paddleX + this.paddleWidth / 2, BB_PADDLE_Y + 6, def.color, 60, 2);
    this.spawnSparks(this.paddleX + this.paddleWidth / 2, BB_PADDLE_Y, def.color, 14);
    this.paddleFlash = 1; this.paddleFlashColor = def.color;
    this.updateHUD();
  }

  fireLasers() {
    const y = BB_PADDLE_Y - 4;
    this.lasers.push({ x: this.paddleX + 8, y, vy: -9 }, { x: this.paddleX + this.paddleWidth - 8, y, vy: -9 });
    this.sfx('playLaser');
  }

  updateLasers(dt) {
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.y += l.vy * dt;
      let gone = l.y < -12;
      if (!gone) {
        for (const br of this.bricks) {
          if (!br.alive) continue;
          if (l.x >= br.x && l.x <= br.x + br.w && l.y <= br.y + br.h && l.y >= br.y - 6) {
            if (br.type === 'wall') { br.flash = 1; this.spawnSparks(l.x, l.y, '#ff5c7a', 4); } else this.hitBrick(br, 1, 'laser');
            gone = true; break;
          }
        }
      }
      if (gone) this.lasers.splice(i, 1);
    }
  }

  /* ------------------------------------------------------------------ stage flow */

  loseLife() {
    this.lives--;
    this.stageLost = true;
    this.resetCombo();
    this.fx.slow = 0; this.fx.boost = 0;
    this.shake = 7;
    this.sfx('playLose');
    this.updateHUD();
    if (this.lives <= 0) this.gameOver(false);
    else { this.powerups = []; this.resetPaddleAndBall(); }
  }

  completeStage() {
    const flawless = !this.stageLost;
    this.stageBonus = 300 + this.level * 100 + this.lives * 150 + (flawless ? 500 : 0);
    this.score += this.stageBonus;
    this.balls = []; this.powerups = []; this.lasers = [];
    this.fx.laser = 0;
    this.flash = 0.5;
    this.commitScore();
    this.updateHUD();
    if (this.level >= this.maxLevels) { this.gameOver(true); return; }
    this.state = 'STAGECLEAR';
    this.sfx('playPowerup'); this.sfx('playCombo', 4);
    this.burstCelebration();
    this.showOverlay({
      kicker: 'SECTOR ' + String(this.level).padStart(2, '0') + ' CLEARED',
      title: 'SECTOR CLEAR',
      desc: flawless ? 'Flawless sector: no lives lost. Next up: ' + BB_LEVELS[this.level].name + '.' : 'Next up: ' + BB_LEVELS[this.level].name + '. Keep your combo alive.',
      button: 'NEXT SECTOR', legend: false,
      stats: [['SCORE', this.score], ['BONUS', '+' + this.stageBonus], ['BEST COMBO', 'x' + this.bestComboMult()]]
    });
    if (this.animId == null) this.scheduleLoop();
  }

  bestComboMult() { return Math.min(BB_COMBO_MAX_MULT, 1 + Math.floor(this.bestCombo / BB_COMBO_STEP)); }

  nextStage() {
    if (this.state !== 'STAGECLEAR') return;
    this.level++;
    this.stageLost = false;
    this.stageBonus = 0;
    this.buildLevel(this.level);
    this.resetPaddleAndBall();
    this.updateHUD();
    this.state = 'PLAYING';
    this.overlay.classList.add('hidden');
    this.scheduleLoop();
  }

  gameOver(isVictory) {
    this.state = isVictory ? 'VICTORY' : 'GAMEOVER';
    this.keys.left = this.keys.right = false;
    if (isVictory) { this.sfx('playWin'); this.burstCelebration(); } else this.sfx('playLose');
    const isBest = this.score > this.highScore;
    this.commitScore();
    this.updateHUD();
    this.showOverlay({
      kicker: isVictory ? 'ALL 12 SECTORS CLEARED' : (isBest ? 'NEW BEST SCORE' : 'RUN OVER'),
      title: isVictory ? 'VAULT CRACKED' : 'GAME OVER',
      desc: isVictory ? 'Every sector is clear. The Vault Core is yours. Can you beat your own score?'
        : 'All balls lost in sector ' + this.level + ' (' + BB_LEVELS[this.level - 1].name + '). Re-arm the paddle and go again.',
      button: 'PLAY AGAIN', legend: false,
      stats: [['SCORE', this.score], ['STAGE', this.level + '/' + this.maxLevels], ['BEST', this.highScore]]
    });
    if (isVictory) this.scheduleLoop();      // keep the celebration particles alive behind the overlay
    else { if (this.animId != null) { cancelAnimationFrame(this.animId); this.animId = null; } this.render(); }
  }

  showOverlay(o) {
    if (!this.overlay) return;
    this.overlayKicker.textContent = o.kicker || '';
    this.overlayTitle.textContent = o.title;
    this.overlayDesc.textContent = o.desc;
    this.overlayStats.innerHTML = (o.stats || []).map(s => `<div class="stat-box"><span class="lbl">${s[0]}</span><span class="num">${s[1]}</span></div>`).join('');
    if (o.stats && o.stats.length) this.overlayStats.classList.remove('hidden'); else this.overlayStats.classList.add('hidden');
    if (this.overlayLegend) this.overlayLegend.classList[o.legend === false ? 'add' : 'remove']('hidden');
    this.btnPlay.textContent = o.button;
    this.overlay.classList.remove('hidden');
  }

  updateHUD() {
    if (this.scoreEl) this.scoreEl.textContent = this.score;
    if (this.highScoreEl) this.highScoreEl.textContent = Math.max(this.highScore, 0);
    if (this.levelEl) this.levelEl.textContent = this.level + '/' + this.maxLevels;
    if (this.livesEl) {
      let pips = '';
      for (let i = 0; i < Math.max(BB_START_LIVES, this.lives); i++) pips += '<i class="bb-pip' + (i < this.lives ? ' on' : '') + '"></i>';
      this.livesEl.innerHTML = pips;
      this.livesEl.setAttribute && this.livesEl.setAttribute('aria-label', this.lives + ' lives');
    }
    if (this.comboEl) this.comboEl.textContent = 'x' + this.multiplier();
    if (this.comboBarEl && this.comboBarEl.style) this.comboBarEl.style.width = Math.round(100 * (this.combo > 0 ? this.comboTimer / BB_COMBO_WINDOW : 0)) + '%';
  }

  /* ------------------------------------------------------------------ effects */

  addText(x, y, text, color, size, life) {
    if (this.texts.length > 14) this.texts.shift();
    this.texts.push({ x, y, text, color, size: size || 14, life: life || 40, max: life || 40 });
  }

  pushParticle(p) {
    if (this.particles.length >= this.maxParticles) this.particles.shift();
    this.particles.push(p);
  }

  spawnShards(x, y, color, n) {
    const count = this.reduceMotion ? Math.ceil(n / 3) : n;
    for (let i = 0; i < count; i++) {
      const a = this.rng() * Math.PI * 2, sp = 1.2 + this.rng() * 3.4;
      this.pushParticle({ kind: 'shard', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1, rot: this.rng() * 6, vr: (this.rng() - 0.5) * 0.4,
        w: 3 + this.rng() * 5, h: 2 + this.rng() * 3, color, life: 34 + this.rng() * 18, max: 52 });
    }
  }

  spawnSparks(x, y, color, n) {
    const count = this.reduceMotion ? Math.ceil(n / 3) : n;
    for (let i = 0; i < count; i++) {
      const a = this.rng() * Math.PI * 2, sp = 2 + this.rng() * 4;
      this.pushParticle({ kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, color, life: 16 + this.rng() * 10, max: 26 });
    }
  }

  spawnRing(x, y, color, radius, width) {
    this.pushParticle({ kind: 'ring', x, y, r: 4, maxR: radius, color, lw: width || 1.5, life: 22, max: 22 });
  }

  burstCelebration() {
    const cols = this.theme.rows.concat(['#ffffff']);
    for (let i = 0; i < (this.reduceMotion ? 10 : 36); i++) {
      this.spawnShards(60 + this.rng() * (this.width - 120), 90 + this.rng() * 120, cols[i % cols.length], 1);
      this.spawnSparks(60 + this.rng() * (this.width - 120), 90 + this.rng() * 140, cols[(i + 2) % cols.length], 1);
    }
  }

  /** Everything that animates but never affects the rules (also runs behind overlays). */
  updateEffects(dt) {
    if (!this.serving || this.state !== 'PLAYING') this.stageTitleT = (this.stageTitleT || 0);
    for (const br of this.bricks) {
      if (br.enter > 0) br.enter -= dt; else br.age += dt;
      if (br.flash > 0) br.flash = Math.max(0, br.flash - 0.12 * dt);
      if (br.pop > 0) br.pop = Math.max(0, br.pop - 0.1 * dt);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      if (p.kind === 'ring') { p.r += (p.maxR - p.r) * 0.16 * dt; continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 'shard') { p.vy += 0.11 * dt; p.rot += p.vr * dt; p.vx *= 0.99; }
      else { p.vx *= 0.94; p.vy *= 0.94; }
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i]; t.life -= dt; t.y -= 0.45 * dt;
      if (t.life <= 0) this.texts.splice(i, 1);
    }
    for (let i = this.arcs.length - 1; i >= 0; i--) { this.arcs[i].life -= dt; if (this.arcs[i].life <= 0) this.arcs.splice(i, 1); }
    this.shake *= Math.pow(0.88, dt);
    if (this.shake < 0.05) this.shake = 0;
    if (this.flash > 0) this.flash = Math.max(0, this.flash - 0.03 * dt);
    if (this.paddleKick > 0) this.paddleKick = Math.max(0, this.paddleKick - 0.1 * dt);
    if (this.paddleFlash > 0) this.paddleFlash = Math.max(0, this.paddleFlash - 0.04 * dt);
    if (this.comboBarEl && this.comboBarEl.style) {
      const pct = this.combo > 0 ? Math.round(100 * Math.max(0, this.comboTimer) / BB_COMBO_WINDOW) : 0;
      if (pct !== this._barPct) { this._barPct = pct; this.comboBarEl.style.width = pct + '%'; }
    }
  }

  /* ------------------------------------------------------------------ rendering */

  makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * this.dpr); c.height = Math.round(h * this.dpr);
    const cx = c.getContext('2d');
    if (cx && cx.setTransform) cx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    return { c, cx };
  }

  /** Static, theme-tinted backdrop (rendered once per stage): gradient, nebula glows, perspective floor, vignette. */
  buildBackground() {
    if (!this.ctx || typeof document === 'undefined') return;
    const pad = 20, W = this.width + pad * 2, H = this.height;
    const { c, cx } = this.makeCanvas(W, H);
    const th = this.theme;
    const g = cx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, th.bg[1]); g.addColorStop(1, '#070504');
    cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    const blob = (x, y, r, col, a) => {
      const rg = cx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, bbRgba(col, a)); rg.addColorStop(1, bbRgba(col, 0));
      cx.fillStyle = rg; cx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    blob(W * 0.25, H * 0.3, 240, th.glow, 0.16);
    blob(W * 0.8, H * 0.55, 200, th.rows[2], 0.1);
    blob(W * 0.5, H * 0.95, 260, th.glow, 0.12);
    // perspective floor grid
    cx.save();
    cx.strokeStyle = bbRgba(th.glow, 0.13); cx.lineWidth = 1;
    const horizon = H * 0.62;
    for (let i = -10; i <= 10; i++) {
      cx.beginPath(); cx.moveTo(W / 2 + i * 14, horizon); cx.lineTo(W / 2 + i * 70, H); cx.stroke();
    }
    for (let j = 0; j < 9; j++) {
      const y = horizon + Math.pow(j / 8, 2.1) * (H - horizon);
      cx.globalAlpha = 0.25 + j * 0.07; cx.beginPath(); cx.moveTo(0, y); cx.lineTo(W, y); cx.stroke();
    }
    cx.restore();
    this.bg = { c, pad };
    // stars (3 depth layers) and vignette
    this.stars = [];
    const n = this.isSmallScreen() ? 26 : 46;
    for (let i = 0; i < n; i++) this.stars.push({ x: this.rng() * this.width, y: this.rng() * this.height, z: 0.3 + this.rng() * 0.7, s: 0.6 + this.rng() * 1.3 });
    const v = this.makeCanvas(this.width, this.height);
    const vg = v.cx.createRadialGradient(this.width / 2, this.height / 2, this.height * 0.35, this.width / 2, this.height / 2, this.height * 0.85);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    v.cx.fillStyle = vg; v.cx.fillRect(0, 0, this.width, this.height);
    this.vignette = v.c;
  }

  /** 3D-styled brick sprite, cached by look. Origin of the brick face inside the sprite is (4, 2). */
  getBrickSprite(br) {
    const key = br.type + '|' + br.color + '|' + (br.hp === Infinity ? 'x' : br.hp);
    let sp = this.sprites.get(key);
    if (sp) return sp;
    const w = BB_BRICK_W, h = BB_BRICK_H;
    const { c, cx } = this.makeCanvas(w + 8, h + 10);
    this.paintBrick(cx, br, 4, 2, w, h);
    sp = c; this.sprites.set(key, sp);
    return sp;
  }

  paintBrick(cx, br, x, y, w, h) {
    const col = br.type === 'armor' ? (br.maxHp >= 3 ? (br.hp >= 3 ? '#d4a84a' : br.hp === 2 ? '#b3925a' : '#8d7b66') : (br.hp >= 2 ? '#a8b4c9' : '#7c879b')) : br.color;
    const r = 4;
    // cast shadow
    cx.fillStyle = 'rgba(0,0,0,0.42)'; bbRoundRect(cx, x + 1, y + 5, w, h, r); cx.fill();
    // body
    const body = cx.createLinearGradient(0, y, 0, y + h);
    body.addColorStop(0, bbMix(col, 'white', 0.38)); body.addColorStop(0.45, col); body.addColorStop(1, bbMix(col, 'black', 0.38));
    cx.fillStyle = body; bbRoundRect(cx, x, y, w, h, r); cx.fill();
    // bevels
    cx.save(); bbRoundRect(cx, x, y, w, h, r); cx.clip();
    cx.fillStyle = 'rgba(255,255,255,0.40)'; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + w, y); cx.lineTo(x + w - 4, y + 4); cx.lineTo(x + 4, y + 4); cx.closePath(); cx.fill();
    cx.fillStyle = 'rgba(255,255,255,0.18)'; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + 4, y + 4); cx.lineTo(x + 4, y + h - 4); cx.lineTo(x, y + h); cx.closePath(); cx.fill();
    cx.fillStyle = 'rgba(0,0,0,0.30)'; cx.beginPath(); cx.moveTo(x, y + h); cx.lineTo(x + w, y + h); cx.lineTo(x + w - 4, y + h - 4); cx.lineTo(x + 4, y + h - 4); cx.closePath(); cx.fill();
    cx.fillStyle = 'rgba(0,0,0,0.20)'; cx.beginPath(); cx.moveTo(x + w, y); cx.lineTo(x + w, y + h); cx.lineTo(x + w - 4, y + h - 4); cx.lineTo(x + w - 4, y + 4); cx.closePath(); cx.fill();
    // glossy diagonal reflection
    const gl = cx.createLinearGradient(x, y, x + w, y + h);
    gl.addColorStop(0, 'rgba(255,255,255,0.42)'); gl.addColorStop(0.5, 'rgba(255,255,255,0.08)'); gl.addColorStop(0.51, 'rgba(255,255,255,0)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = gl; cx.fillRect(x + 4, y + 4, w - 8, h - 8);
    this.paintBrickDetail(cx, br, x, y, w, h, col);
    cx.restore();
    // specular dot + outline
    cx.fillStyle = 'rgba(255,255,255,0.85)'; cx.beginPath(); cx.arc(x + 8, y + 5.5, 1.4, 0, Math.PI * 2); cx.fill();
    cx.strokeStyle = bbMix(col, 'black', 0.55); cx.lineWidth = 1; bbRoundRect(cx, x + 0.5, y + 0.5, w - 1, h - 1, r); cx.stroke();
  }

  paintBrickDetail(cx, br, x, y, w, h) {
    const mx = x + w / 2, my = y + h / 2;
    if (br.type === 'armor') {
      cx.strokeStyle = 'rgba(255,255,255,0.14)'; cx.lineWidth = 1;
      for (let i = 0; i < 3; i++) { cx.beginPath(); cx.moveTo(x + 8, y + 6 + i * 4); cx.lineTo(x + w - 8, y + 6 + i * 4); cx.stroke(); }
      [[x + 6, y + 6], [x + w - 6, y + 6], [x + 6, y + h - 6], [x + w - 6, y + h - 6]].forEach(p => {
        cx.fillStyle = 'rgba(0,0,0,0.45)'; cx.beginPath(); cx.arc(p[0], p[1] + 0.6, 1.7, 0, Math.PI * 2); cx.fill();
        cx.fillStyle = 'rgba(255,255,255,0.7)'; cx.beginPath(); cx.arc(p[0], p[1], 1.2, 0, Math.PI * 2); cx.fill();
      });
      if (br.hp < br.maxHp) {   // cracks
        cx.strokeStyle = 'rgba(20,12,8,0.75)'; cx.lineWidth = 1.2; cx.beginPath();
        cx.moveTo(mx - 6, y + 3); cx.lineTo(mx - 2, my - 1); cx.lineTo(mx - 7, my + 3); cx.lineTo(mx - 4, y + h - 3);
        if (br.hp === 1 && br.maxHp === 3) { cx.moveTo(mx + 8, y + 3); cx.lineTo(mx + 4, my); cx.lineTo(mx + 9, y + h - 3); }
        cx.stroke();
      }
    } else if (br.type === 'explosive') {
      cx.fillStyle = 'rgba(255,214,64,0.9)'; cx.beginPath(); cx.moveTo(mx, my - 7); cx.lineTo(mx + 8, my + 6); cx.lineTo(mx - 8, my + 6); cx.closePath(); cx.fill();
      cx.fillStyle = '#2a0a06'; cx.fillRect(mx - 0.9, my - 3, 1.8, 5); cx.fillRect(mx - 0.9, my + 3, 1.8, 1.8);
    } else if (br.type === 'bonus') {
      cx.fillStyle = 'rgba(255,255,255,0.95)'; cx.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 3.6 : 8; cx.lineTo(mx + Math.cos(a) * rr, my + Math.sin(a) * rr + 0.5); }
      cx.closePath(); cx.fill();
    } else if (br.type === 'chain') {
      cx.fillStyle = 'rgba(255,255,255,0.95)'; cx.beginPath();
      cx.moveTo(mx + 2, y + 2); cx.lineTo(mx - 5, my + 1); cx.lineTo(mx - 0.5, my + 1); cx.lineTo(mx - 3, y + h - 2); cx.lineTo(mx + 5, my - 1.5); cx.lineTo(mx + 0.5, my - 1.5); cx.closePath(); cx.fill();
    } else if (br.type === 'wall') {
      cx.strokeStyle = 'rgba(255,255,255,0.12)'; cx.lineWidth = 2;
      for (let i = -h; i < w; i += 8) { cx.beginPath(); cx.moveTo(x + i, y + h); cx.lineTo(x + i + h, y); cx.stroke(); }
      [[x + 5, my], [x + w - 5, my]].forEach(p => { cx.fillStyle = 'rgba(0,0,0,0.5)'; cx.beginPath(); cx.arc(p[0], p[1], 2, 0, Math.PI * 2); cx.fill(); });
    }
  }

  render() {
    const ctx = this.ctx;
    if (!ctx) return;
    const W = this.width, H = this.height, d = this.dpr;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (this.shake > 0 && !this.reduceMotion) ctx.translate((this.rng() - 0.5) * this.shake, (this.rng() - 0.5) * this.shake);

    // backdrop with parallax
    const tilt = (this.paddleX + this.paddleWidth / 2 - W / 2) / W;
    if (this.bg) ctx.drawImage(this.bg.c, -this.bg.pad - tilt * 14, 0, W + this.bg.pad * 2, H);
    else { ctx.fillStyle = '#0a0806'; ctx.fillRect(0, 0, W, H); }
    this.drawStars(ctx, tilt);

    this.drawBricks(ctx);
    this.drawBallLight(ctx);
    this.drawPowerups(ctx);
    this.drawLasers(ctx);
    this.drawArcs(ctx);
    this.drawParticles(ctx);
    this.drawPaddle(ctx);
    this.drawBalls(ctx);
    this.drawTexts(ctx);
    ctx.restore();
    if (this.vignette) ctx.drawImage(this.vignette, 0, 0, W, H);
    this.drawStatusChips(ctx);
    this.drawStageBanner(ctx);
    if (this.flash > 0) { ctx.globalAlpha = this.flash * 0.5; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  }

  drawStars(ctx, tilt) {
    if (!this.stars) return;
    const t = this.clock;
    ctx.fillStyle = '#fff';
    for (const s of this.stars) {
      const y = (s.y + t * 0.15 * s.z) % this.height;
      ctx.globalAlpha = 0.18 + 0.3 * s.z;
      ctx.fillRect(((s.x - tilt * 30 * s.z) % this.width + this.width) % this.width, y, s.s, s.s);
    }
    ctx.globalAlpha = 1;
  }

  drawBricks(ctx) {
    const t = this.clock;
    for (const br of this.bricks) {
      if (!br.alive) continue;
      let ox = 0, oy = 0, alpha = 1;
      if (br.enter > 0) { const k = Math.max(0, br.enter) / 30; oy = -36 * Math.min(1, k); alpha = 1 - Math.min(1, k); if (alpha <= 0.02) continue; }
      const sprite = this.getBrickSprite(br);
      ctx.globalAlpha = alpha;
      const sc = 1 + br.pop * 0.12;
      if (sc !== 1) {
        ctx.save(); ctx.translate(br.x + br.w / 2, br.y + br.h / 2 + oy); ctx.scale(sc, sc);
        ctx.drawImage(sprite, -br.w / 2 - 4, -br.h / 2 - 2, br.w + 8, br.h + 10); ctx.restore();
      } else ctx.drawImage(sprite, br.x - 4 + ox, br.y - 2 + oy, br.w + 8, br.h + 10);
      ctx.globalAlpha = 1;
      if (br.enter > 0) continue;
      const pulse = 0.5 + 0.5 * Math.sin(t * 0.09 + br.phase);
      if (br.type === 'explosive') {
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,70,40,' + (0.10 + pulse * 0.18) + ')';
        bbRoundRect(ctx, br.x - 1, br.y - 1, br.w + 2, br.h + 2, 5); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
      } else if (br.type === 'chain') {
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(46,230,255,' + (0.06 + pulse * 0.14) + ')';
        bbRoundRect(ctx, br.x - 1, br.y - 1, br.w + 2, br.h + 2, 5); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
      } else if (br.type === 'bonus') {
        const sweep = ((t * 0.9 + br.phase * 40) % 150) / 150;
        ctx.save(); bbRoundRect(ctx, br.x, br.y, br.w, br.h, 4); ctx.clip();
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(br.x - 20 + sweep * (br.w + 40), br.y, 8, br.h); ctx.restore(); ctx.globalCompositeOperation = 'source-over';
      }
      if (br.flash > 0) {
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,255,255,' + (br.flash * 0.55) + ')';
        bbRoundRect(ctx, br.x, br.y, br.w, br.h, 4); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
      }
    }
  }

  drawBallLight(ctx) {
    if (!this.balls.length) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.balls) {
      const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 78);
      g.addColorStop(0, 'rgba(214,255,61,0.20)'); g.addColorStop(1, 'rgba(214,255,61,0)');
      ctx.fillStyle = g; ctx.fillRect(b.x - 78, b.y - 78, 156, 156);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  drawBalls(ctx) {
    for (const b of this.balls) {
      ctx.globalCompositeOperation = 'lighter';
      const n = b.trail.length;
      for (let i = 0; i < n; i++) {
        const k = (i + 1) / n;
        ctx.fillStyle = 'rgba(214,255,61,' + (k * 0.32) + ')';
        ctx.beginPath(); ctx.arc(b.trail[i].x, b.trail[i].y, b.radius * (0.35 + 0.6 * k), 0, Math.PI * 2); ctx.fill();
      }
      const halo = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.radius * 3.2);
      halo.addColorStop(0, 'rgba(214,255,61,0.55)'); halo.addColorStop(1, 'rgba(214,255,61,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius * 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      const core = ctx.createRadialGradient(b.x - 2, b.y - 2, 0.5, b.x, b.y, b.radius);
      core.addColorStop(0, '#ffffff'); core.addColorStop(0.55, '#f1ffb0'); core.addColorStop(1, '#a8d92a');
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawPaddle(ctx) {
    const x = this.paddleX, y = BB_PADDLE_Y + (this.paddleKick || 0) * 2, w = this.paddleWidth, h = BB_PADDLE_H;
    const flashCol = this.paddleFlash > 0 ? this.paddleFlashColor : null;
    // thruster glow
    ctx.globalCompositeOperation = 'lighter';
    const tg = ctx.createRadialGradient(x + w / 2, y + h + 2, 0, x + w / 2, y + h + 2, w * 0.7);
    tg.addColorStop(0, flashCol ? bbRgba(flashCol, 0.4) : 'rgba(214,255,61,0.28)'); tg.addColorStop(1, 'rgba(214,255,61,0)');
    ctx.fillStyle = tg; ctx.fillRect(x - w * 0.3, y - 6, w * 1.6, h + 36);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; bbRoundRect(ctx, x + 2, y + 5, w, h, 7); ctx.fill();
    const body = ctx.createLinearGradient(0, y, 0, y + h);
    body.addColorStop(0, '#6c7384'); body.addColorStop(0.35, '#2d323d'); body.addColorStop(1, '#12151b');
    ctx.fillStyle = body; bbRoundRect(ctx, x, y, w, h, 7); ctx.fill();
    // neon strip
    const accent = flashCol || '#d6ff3d';
    const strip = ctx.createLinearGradient(x, 0, x + w, 0);
    strip.addColorStop(0, bbRgba(accent, 0.25)); strip.addColorStop(0.5, accent); strip.addColorStop(1, bbRgba(accent, 0.25));
    ctx.fillStyle = strip; bbRoundRect(ctx, x + 8, y + 2.5, w - 16, 3, 1.5); ctx.fill();
    // gloss + end caps
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; bbRoundRect(ctx, x + 6, y + 1, w - 12, 3, 1.5); ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(x + 6, y + h / 2, 2.6, 0, Math.PI * 2); ctx.arc(x + w - 6, y + h / 2, 2.6, 0, Math.PI * 2); ctx.fill();
    if (this.fx.laser > 0) {
      ctx.fillStyle = '#ff5c7a';
      ctx.fillRect(x + 6, y - 5, 4, 6); ctx.fillRect(x + w - 10, y - 5, 4, 6);
    }
  }

  drawPowerups(ctx) {
    for (const p of this.powerups) {
      const x = p.x - p.w / 2, y = p.y;
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(p.x, y + p.h / 2, 0, p.x, y + p.h / 2, 28);
      g.addColorStop(0, bbRgba(p.color, 0.4)); g.addColorStop(1, bbRgba(p.color, 0));
      ctx.fillStyle = g; ctx.fillRect(p.x - 28, y - 14, 56, 56);
      ctx.globalCompositeOperation = 'source-over';
      const body = ctx.createLinearGradient(0, y, 0, y + p.h);
      body.addColorStop(0, bbMix(p.color, 'white', 0.45)); body.addColorStop(1, bbMix(p.color, 'black', 0.3));
      ctx.fillStyle = body; bbRoundRect(ctx, x, y, p.w, p.h, 9); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1; bbRoundRect(ctx, x + 0.5, y + 0.5, p.w - 1, p.h - 1, 9); ctx.stroke();
      ctx.fillStyle = '#0b0d12'; ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(p.label, p.x, y + p.h / 2 + 0.5);
    }
  }

  drawLasers(ctx) {
    if (!this.lasers.length) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const l of this.lasers) {
      ctx.fillStyle = 'rgba(255,92,122,0.35)'; ctx.fillRect(l.x - 3, l.y - 4, 6, 20);
      ctx.fillStyle = '#ffd0da'; ctx.fillRect(l.x - 1, l.y, 2, 14);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  drawArcs(ctx) {
    if (!this.arcs.length) return;
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (const a of this.arcs) {
      const k = a.life / a.max, segs = 6;
      ctx.beginPath(); ctx.moveTo(a.x1, a.y1);
      for (let i = 1; i < segs; i++) {
        const f = i / segs, jx = Math.sin(a.seed + i * 12.9 + this.clock * 0.7) * 9, jy = Math.cos(a.seed + i * 7.3 + this.clock * 0.6) * 9;
        ctx.lineTo(a.x1 + (a.x2 - a.x1) * f + jx, a.y1 + (a.y2 - a.y1) * f + jy);
      }
      ctx.lineTo(a.x2, a.y2);
      ctx.strokeStyle = 'rgba(46,230,255,' + (0.35 * k) + ')'; ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = 'rgba(220,250,255,' + k + ')'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  drawParticles(ctx) {
    for (const p of this.particles) {
      const k = Math.max(0, p.life / p.max);
      if (p.kind === 'shard') {
        ctx.save(); ctx.globalAlpha = Math.min(1, k * 1.6); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, 1); ctx.restore();
      } else if (p.kind === 'spark') {
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = p.color; ctx.globalAlpha = k; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 2.2, p.y - p.vy * 2.2); ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      } else {
        ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = p.color; ctx.globalAlpha = k * 0.8; ctx.lineWidth = p.lw * k + 0.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.stroke(); ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.globalAlpha = 1;
  }

  drawTexts(ctx) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const k = t.life / t.max;
      ctx.globalAlpha = Math.min(1, k * 2.2);
      ctx.font = '700 ' + t.size + 'px "JetBrains Mono", ui-monospace, monospace';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.65)'; ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  /** Active capsule timers, top-left of the board. */
  drawStatusChips(ctx) {
    let x = 10;
    const list = [['wide', 'WIDE', '#7dff7a'], ['slow', 'SLOW', '#b48cff'], ['boost', 'x2', '#ffc83d'], ['laser', 'LASER', '#ff5c7a']];
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    for (const [k, label, col] of list) {
      const left = this.fx[k];
      if (left <= 0) continue;
      const w = 22 + label.length * 7;
      ctx.fillStyle = 'rgba(10,8,6,0.72)'; bbRoundRect(ctx, x, 10, w, 18, 9); ctx.fill();
      ctx.fillStyle = bbRgba(col, left < 120 && Math.floor(this.clock / 6) % 2 ? 0.3 : 0.9);
      bbRoundRect(ctx, x + 3, 24, (w - 6) * (left / BB_FX_FRAMES[k]), 2, 1); ctx.fill();
      ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace'; ctx.fillStyle = col; ctx.fillText(label, x + 9, 18.5);
      x += w + 6;
    }
  }

  drawStageBanner(ctx) {
    if (this.state !== 'PLAYING' || !this.serving) return;
    const k = this.serveTimer / BB_SERVE_FRAMES;
    const a = Math.min(1, (1 - k) * 5, k * 2.2 + 0.25);
    ctx.globalAlpha = Math.max(0, a);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 12px "JetBrains Mono", ui-monospace, monospace'; ctx.fillStyle = '#d6ff3d';
    ctx.fillText('SECTOR ' + String(this.level).padStart(2, '0'), this.width / 2, 322);
    ctx.font = '700 40px "Big Shoulders Display", "Arial Narrow", Impact, sans-serif'; ctx.fillStyle = '#f4eee3';
    ctx.fillText(BB_LEVELS[this.level - 1].name.toUpperCase(), this.width / 2, 352);
    ctx.globalAlpha = 1;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { BrickBreakerGame, BB_LEVELS, BB_THEMES, BB_POWERUPS, BB_BRICK_INFO, bbDescribeLevel };
}
