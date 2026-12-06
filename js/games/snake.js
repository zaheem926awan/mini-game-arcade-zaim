/**
 * SNAKE: NEON FRONTIER  (the Neon Snake game on Neo Arcade Vault)
 *
 * One self-contained engine. Public surface kept from the original game so the portal, the
 * toolbar and the tests keep working: class NeonSnakeGame(container, sound) with init(), start(),
 * restart(), pause(), resume(), tick(), destroy(), and the fields state / score / snake / food /
 * direction / nextDirection / highScore.
 *
 * Sections: data -> storage -> audio -> effects -> engine -> rendering -> interface.
 */

/* ============================================================================
   DATA
   ============================================================================ */
const NF_GRID = 22;
const NF_KEY = 'arcade_snake_v2';                 // new progress (rank, bests, achievements...)
const NF_LEGACY_BEST_KEY = 'arcade_snake_highscore'; // the original best score: still read and still written
const NF_COMBO_MS = 3500;
const NF_SHIFT_MIN = 30;       // energy needed to start a shift
const NF_SHIFT_DRAIN = 22;     // energy per second while shifted
const NF_SHIFT_COOLDOWN = 1200;
const NF_STAR_MS = 6000, NF_ORB_MS = 9000, NF_POWER_MS = 8000;
const NF_WAVE_MS = 25000, NF_WAVE_WIN = 12;
const NF_TA_START_MS = 90000, NF_TA_GOALS = 8;

const NF_MODES = {
  classic:    { id: 'classic',    name: 'Classic',     blurb: 'Traditional snake, refined. Chain apples, hunt golden stars. No time limit.' },
  survival:   { id: 'survival',   name: 'Survival',    blurb: 'The frontier fights back: a new wave every 25 seconds. Survive to wave 12.' },
  timeattack: { id: 'timeattack', name: 'Time Attack', blurb: '90 seconds. Finish eight objectives; each one buys time. Clear them all to win.' },
  challenge:  { id: 'challenge',  name: 'Challenge',   blurb: 'Six hand-built levels with fixed layouts and special goals. Up to three stars each.' }
};

const NF_ARENAS = {
  grid:     { id: 'grid',     name: 'Neon Grid',        rank: 1, blurb: 'Clean and fast. No hazards.',                              palette: { bg0: '#070a1c', bg1: '#11143f', line: 'rgba(90,120,255,0.30)', glow: '#35f2ff', accent: '#ff3df0', wall: '#3a4cff' } },
  garden:   { id: 'garden',   name: 'Cyber Garden',     rank: 2, blurb: 'Overgrown hedges block the lanes.',                        palette: { bg0: '#04120f', bg1: '#0b2c1f', line: 'rgba(80,255,170,0.10)', glow: '#3dffa8', accent: '#d6ff3d', wall: '#0f5a3c' } },
  crystal:  { id: 'crystal',  name: 'Crystal Cavern',   rank: 4, blurb: 'Crystals grow in the dark. Watch them flicker.',           palette: { bg0: '#070b1a', bg1: '#141c42', line: 'rgba(150,190,255,0.10)', glow: '#9fd8ff', accent: '#c6a8ff', wall: '#6d8cff' } },
  volcanic: { id: 'volcanic', name: 'Volcanic Circuit', rank: 6, blurb: 'Lava vents erupt on a rhythm; sentries patrol.',           palette: { bg0: '#120604', bg1: '#2c0f07', line: 'rgba(255,110,40,0.13)',  glow: '#ff7a1f', accent: '#ffcf4a', wall: '#7a2a12' } }
};

const NF_DIFFICULTY = {
  easy:   { id: 'easy',   name: 'Easy',   base: 140, step: 3, floor: 85, score: 0.8,  energy: 1.25, hazard: 0.7 },
  normal: { id: 'normal', name: 'Normal', base: 120, step: 4, floor: 65, score: 1,    energy: 1,    hazard: 1 },
  hard:   { id: 'hard',   name: 'Hard',   base: 100, step: 5, floor: 55, score: 1.25, energy: 0.85, hazard: 1.4 }
};

const NF_SKINS = {
  pulse:  { id: 'pulse',  name: 'Pulse',  a: '#d6ff3d', b: '#19e6b4', unlock: { rank: 1 },        how: 'Default' },
  aurora: { id: 'aurora', name: 'Aurora', a: '#5df2ff', b: '#9a6bff', unlock: { rank: 3 },        how: 'Reach rank 3' },
  ember:  { id: 'ember',  name: 'Ember',  a: '#ffd04a', b: '#ff4a2a', unlock: { ach: 'survivor' }, how: 'Earn Frontier Survivor' },
  prism:  { id: 'prism',  name: 'Prism',  a: '#ff6ad5', b: '#5da8ff', unlock: { rank: 8 },        how: 'Reach rank 8' }
};

const NF_ACHIEVEMENTS = [
  { id: 'hungry',        name: 'Hungry',            desc: 'Eat 100 apples in total.',                    xp: 40, prog: (s) => [s.apples, 100] },
  { id: 'phase_runner',  name: 'Phase Runner',      desc: 'Phase through a hazard with Energy Shift.',   xp: 40 },
  { id: 'chain',         name: 'Chain Reaction',    desc: 'Reach a x4 combo multiplier.',                xp: 50 },
  { id: 'long_haul',     name: 'Long Haul',         desc: 'Grow to length 30.',                          xp: 50 },
  { id: 'time_lord',     name: 'Mission Complete',  desc: 'Win a Time Attack run.',                      xp: 60 },
  { id: 'survivor',      name: 'Frontier Survivor', desc: 'Reach wave 6 in Survival. Unlocks Ember.',    xp: 60 },
  { id: 'cartographer',  name: 'Cartographer',      desc: 'Play a run in all four arenas.',              xp: 40, prog: (s) => [Object.keys(s.arenasPlayed || {}).length, 4] },
  { id: 'star_collector',name: 'Star Collector',    desc: 'Eat 15 golden stars.',                        xp: 40, prog: (s) => [s.stars, 15] },
  { id: 'challenger',    name: 'Challenger',        desc: 'Clear 3 Challenge levels.',                   xp: 60 },
  { id: 'overcharged',   name: 'Overcharged',       desc: 'Fill the energy meter to 100.',               xp: 30 },
  { id: 'perfect',       name: 'Perfect Run',       desc: 'Earn 3 stars on a Challenge level.',          xp: 60 }
];

/* Challenge levels. Walls are [x0, y0, x1, y1] rectangles (inclusive). */
const NF_CHALLENGES = [
  { id: 1, name: 'First Light',  arena: 'grid',     speed: 125, par: 45, goal: { apples: 10 },
    hint: 'Eat 10 apples. Grab a blue orb and press Space to try Energy Shift.', walls: [], vents: [], drones: [], energy: 40, orbs: true },
  { id: 2, name: 'Hedge Maze',   arena: 'garden',   speed: 120, par: 75, goal: { apples: 12 },
    hint: 'Eat 12 apples. Plan your turns around the hedges.',
    walls: [[5, 5, 5, 9], [5, 12, 5, 16], [16, 5, 16, 9], [16, 12, 16, 16], [8, 4, 13, 4], [8, 17, 13, 17], [9, 9, 12, 9], [9, 12, 12, 12]], vents: [], drones: [], energy: 30, orbs: true },
  { id: 3, name: 'Shard Run',    arena: 'crystal',  speed: 115, par: 85, goal: { apples: 8, orbs: 2 },
    hint: 'Eat 8 apples and collect 2 energy orbs. Crystals grow when they stop flickering.',
    walls: [[10, 6, 11, 7], [10, 14, 11, 15], [4, 10, 5, 11], [16, 10, 17, 11]], vents: [], drones: [], energy: 20, orbs: true, growing: true },
  { id: 4, name: 'Phase Gate',   arena: 'grid',     speed: 120, par: 60, goal: { relays: 3 },
    hint: 'Collect 3 relays beyond the gate. Energy Shift lets you slip through the barrier.',
    walls: [], start: { x: 3, y: 11 }, barrier: [[10, 0, 11, 21]], relays: [[17, 5], [18, 11], [17, 16]], vents: [], drones: [], energy: 70, orbs: true, noRight: true },
  { id: 5, name: 'Lava Run',     arena: 'volcanic', speed: 115, par: 100, goal: { apples: 10 },
    hint: 'Eat 10 apples. Vents glow before they erupt; sentries patrol on a fixed beat.',
    walls: [], vents: [[6, 6], [15, 6], [6, 15], [15, 15], [10, 10]], drones: [{ axis: 'x', fixed: 3, lo: 3, hi: 18 }, { axis: 'y', fixed: 18, lo: 3, hi: 18 }], energy: 30, orbs: true },
  { id: 6, name: 'Frontier',     arena: 'volcanic', speed: 110, par: 120, goal: { apples: 14 },
    hint: 'Eat 14 apples while the frontier closes in.',
    walls: [], vents: [[5, 11], [16, 11], [11, 5]], drones: [{ axis: 'x', fixed: 8, lo: 4, hi: 17 }], energy: 30, orbs: true, closing: true }
];

const NF_XP_FOR = (rank) => 50 * (rank - 1) * rank;
function nfRankForXp(xp) {
  const r = Math.floor((1 + Math.sqrt(1 + (4 * Math.max(0, xp)) / 50)) / 2);
  return Math.max(1, Math.min(12, r));
}
function nfKey(x, y) { return y * NF_GRID + x; }
/** DOM touches go through these so a minimal or missing element can never break the game logic. */
function nfAttr(el, k, v) { if (el && typeof el.setAttribute === 'function') el.setAttribute(k, v); }
function nfCls(el, c, on) { if (el && el.classList) { if (on) el.classList.add(c); else el.classList.remove(c); } }
function nfLerp(a, b, t) { return a + (b - a) * t; }

/* ============================================================================
   STORAGE: new progress lives under its own key; the original best-score key is never lowered
   ============================================================================ */
class NFStore {
  constructor(storage) {
    this.storage = storage || null;
    this.storageKey = 'arcade_snake_v2';                              // rank, bests, achievements, settings
    this.backupStorageKey = 'arcade_snake_v2_damaged_backup';          // copy of an unreadable save, never discarded
    this.data = this.defaults();
    this.damaged = false;
    this.load();
  }
  defaults() {
    return {
      v: 2, xp: 0,
      settings: { mode: 'classic', arena: 'grid', difficulty: 'normal', skin: 'pulse', music: false, level: 1 },
      bests: {}, ach: {}, challenge: {},
      stats: { runs: 0, apples: 0, stars: 0, orbs: 0, seconds: 0, arenasPlayed: {} }
    };
  }
  load() {
    if (!this.storage) return;
    let raw = null;
    try { raw = this.storage.getItem(this.storageKey); } catch (e) { return; }
    if (!raw) return;
    try {
      const p = JSON.parse(raw);
      if (!p || typeof p !== 'object') throw new Error('shape');
      const d = this.defaults();
      this.data = {
        v: 2, xp: Number.isFinite(p.xp) ? Math.max(0, p.xp) : 0,
        settings: Object.assign(d.settings, p.settings || {}),
        bests: (p.bests && typeof p.bests === 'object') ? p.bests : {},
        ach: (p.ach && typeof p.ach === 'object') ? p.ach : {},
        challenge: (p.challenge && typeof p.challenge === 'object') ? p.challenge : {},
        stats: Object.assign(d.stats, p.stats || {})
      };
      if (!this.data.stats.arenasPlayed || typeof this.data.stats.arenasPlayed !== 'object') this.data.stats.arenasPlayed = {};
    } catch (e) {
      // unreadable save: play with defaults, but keep the original text so nothing is destroyed
      this.damaged = true; this.data = this.defaults();
      try { this.storage.setItem(this.backupStorageKey, raw); } catch (err) { /* ignore */ }
    }
  }
  save() { try { if (this.storage) this.storage.setItem(this.storageKey, JSON.stringify(this.data)); } catch (e) { /* blocked storage: play on */ } }
  get rank() { return nfRankForXp(this.data.xp); }
  skinUnlocked(id) {
    const s = NF_SKINS[id]; if (!s) return false;
    if (s.unlock.rank) return this.rank >= s.unlock.rank;
    if (s.unlock.ach) return !!this.data.ach[s.unlock.ach];
    return false;
  }
  arenaUnlocked(id) { return !!NF_ARENAS[id] && this.rank >= NF_ARENAS[id].rank; }
  levelUnlocked(n) { return n <= 1 || !!(this.data.challenge[n - 1] && this.data.challenge[n - 1].stars > 0); }
}

/* ============================================================================
   AUDIO: every sound is synthesised (no files). Respects the site-wide sound switch.
   ============================================================================ */
class NFAudio {
  constructor(sound) {
    this.sound = sound || null;
    this.musicOn = false; this.timer = null; this.step = 0; this.nextAt = 0; this.arena = 'grid'; this.bus = null;
  }
  ctx() {
    if (!this.sound || !this.sound.enabled) return null;
    try { this.sound.init(); } catch (e) { return null; }
    return this.sound.ctx || null;
  }
  tone(freq, dur, type, vol, delay, slideTo, dest) {
    const c = this.ctx(); if (!c) return;
    try {
      const t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.08), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest || c.destination); o.start(t); o.stop(t + dur + 0.03);
    } catch (e) { /* audio is optional */ }
  }
  noise(dur, vol, lp, delay) {
    const c = this.ctx(); if (!c) return;
    try {
      const n = Math.max(1, Math.floor(c.sampleRate * dur)), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + (delay || 0);
      s.buffer = buf; f.type = 'lowpass'; f.frequency.value = lp || 1800; g.gain.value = vol || 0.08;
      s.connect(f); f.connect(g); g.connect(c.destination); s.start(t);
    } catch (e) { /* optional */ }
  }
  eat(chain)  { const k = Math.min(chain || 1, 9); this.tone(392 * Math.pow(2, k / 12), 0.11, 'triangle', 0.09); this.tone(588 * Math.pow(2, k / 12), 0.09, 'sine', 0.05, 0.05); }
  orb()       { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.16, 'sine', 0.07, i * 0.05)); }
  star()      { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.07, i * 0.06)); }
  power()     { this.tone(300, 0.28, 'sawtooth', 0.05, 0, 900); this.tone(900, 0.2, 'sine', 0.06, 0.1); }
  shiftOn()   { this.tone(180, 0.38, 'sawtooth', 0.06, 0, 1100); this.noise(0.25, 0.05, 3000); }
  shiftOff()  { this.tone(900, 0.3, 'sawtooth', 0.05, 0, 160); }
  ready()     { this.tone(1046, 0.09, 'sine', 0.05); this.tone(1568, 0.12, 'sine', 0.05, 0.07); }
  denied()    { this.tone(140, 0.12, 'square', 0.04); }
  wave()      { this.tone(220, 0.35, 'sawtooth', 0.06); this.tone(330, 0.35, 'sawtooth', 0.05, 0.12); this.tone(440, 0.5, 'sawtooth', 0.05, 0.24); }
  goal()      { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.08, i * 0.07)); }
  warn()      { this.tone(520, 0.08, 'square', 0.03); }
  crash()     { this.noise(0.45, 0.14, 1400); this.tone(200, 0.5, 'sawtooth', 0.08, 0, 45); }
  victory()   { [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.08, i * 0.1)); }
  click()     { try { if (this.sound && this.sound.playClick) this.sound.playClick(); } catch (e) { /* optional */ } }

  /* optional, opt-in music: a tiny generative loop per arena */
  static patterns() {
    return {
      grid:     { bpm: 112, root: 55,    scale: [0, 3, 5, 7, 10], bass: [0, -1, 0, -1, 2, -1, 0, -1], arp: [0, 2, 4, 2, 1, 3, 4, 3] },
      garden:   { bpm: 96,  root: 51.9,  scale: [0, 2, 4, 7, 9],  bass: [0, -1, -1, 0, 3, -1, -1, 2], arp: [4, 3, 2, 3, 1, 2, 0, 2] },
      crystal:  { bpm: 88,  root: 58.3,  scale: [0, 2, 3, 7, 8],  bass: [0, -1, -1, -1, 2, -1, -1, -1], arp: [0, 4, 2, 4, 1, 3, 2, 4] },
      volcanic: { bpm: 128, root: 49,    scale: [0, 1, 5, 7, 8],  bass: [0, 0, -1, 0, 1, 0, -1, 0], arp: [0, 2, 1, 3, 0, 4, 1, 3] }
    };
  }
  startMusic(arena) {
    this.arena = arena || this.arena; this.stopMusic();
    const c = this.ctx(); if (!c || !this.musicOn) return;
    try {
      this.bus = c.createGain(); this.bus.gain.value = 0.5; this.bus.connect(c.destination);
      this.step = 0; this.nextAt = c.currentTime + 0.05;
      this.timer = setInterval(() => this.pump(), 60);
    } catch (e) { this.stopMusic(); }
  }
  pump() {
    const c = this.sound && this.sound.ctx; if (!c || !this.bus || !this.sound.enabled) return;
    const p = NFAudio.patterns()[this.arena] || NFAudio.patterns().grid, dur = 60 / p.bpm / 2;
    while (this.nextAt < c.currentTime + 0.2) {
      const i = this.step % 8, ratio = (n) => Math.pow(2, p.scale[((n % 5) + 5) % 5] / 12) * (n >= 5 ? 2 : 1);
      const delay = Math.max(0, this.nextAt - c.currentTime);
      if (p.bass[i] >= 0) this.tone(p.root * ratio(p.bass[i]), dur * 1.8, 'triangle', 0.05, delay, null, this.bus);
      this.tone(p.root * 4 * ratio(p.arp[(this.step * 3) % 8]), dur * 0.9, 'square', 0.012, delay, null, this.bus);
      this.step++; this.nextAt += dur;
    }
  }
  stopMusic() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.bus) { try { this.bus.disconnect(); } catch (e) { /* ignore */ } this.bus = null; }
  }
}

/* ============================================================================
   EFFECTS: small pooled particle system (positions are in grid cells, not pixels)
   ============================================================================ */
class NFEffects {
  constructor() {
    this.p = []; this.rings = []; this.floaters = []; this.shake = 0; this.flash = 0; this.flashColor = '#ffffff';
    this.max = 140; this.reduced = false;
  }
  setQuality(reduced, low) { this.reduced = !!reduced; this.max = reduced ? 24 : (low ? 70 : 140); }
  burst(x, y, n, color, speed, life) {
    const count = this.reduced ? Math.min(n, 6) : n;
    for (let i = 0; i < count && this.p.length < this.max; i++) {
      const a = Math.random() * Math.PI * 2, s = (speed || 4) * (0.35 + Math.random() * 0.65);
      this.p.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: (life || 0.6) * (0.6 + Math.random() * 0.6), color, size: 0.08 + Math.random() * 0.1 });
    }
  }
  ring(x, y, color, size) { if (this.rings.length < 8) this.rings.push({ x, y, color, t: 0, max: 0.55, size: size || 2.2 }); }
  float(x, y, text, color) { if (this.floaters.length < 8) this.floaters.push({ x, y, text, color, t: 0, max: 0.9 }); }
  kick(amount) { if (!this.reduced) this.shake = Math.max(this.shake, amount); }
  pulse(color, amount) { if (!this.reduced) { this.flash = amount || 0.35; this.flashColor = color; } }
  update(dt) {
    const s = dt / 1000;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const q = this.p[i]; q.life += s;
      if (q.life >= q.max) { this.p.splice(i, 1); continue; }
      q.x += q.vx * s; q.y += q.vy * s; q.vx *= 0.94; q.vy *= 0.94;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) { this.rings[i].t += s; if (this.rings[i].t >= this.rings[i].max) this.rings.splice(i, 1); }
    for (let i = this.floaters.length - 1; i >= 0; i--) { const f = this.floaters[i]; f.t += s; f.y -= s * 1.6; if (f.t >= f.max) this.floaters.splice(i, 1); }
    this.shake = Math.max(0, this.shake - s * 14);
    this.flash = Math.max(0, this.flash - s * 1.6);
  }
  get busy() { return this.p.length > 0 || this.rings.length > 0 || this.floaters.length > 0 || this.shake > 0 || this.flash > 0; }
  clear() { this.p.length = 0; this.rings.length = 0; this.floaters.length = 0; this.shake = 0; this.flash = 0; }
}

/* ============================================================================
   ENGINE
   ============================================================================ */
class NeonSnakeGame {
  constructor(container, sound) {
    this.container = container;
    this.sound = sound;
    this.storageKey = 'arcade_snake_highscore';   // the original best score, still kept in step
    this.store = new NFStore(typeof localStorage !== 'undefined' ? localStorage : null);
    let legacy = '0';
    try { legacy = (typeof localStorage !== 'undefined' && localStorage.getItem(this.storageKey)) || '0'; } catch (e) { legacy = '0'; }
    this.highScore = parseInt(legacy, 10) || 0;

    this.gridSize = NF_GRID;
    this.tileSize = 20;                       // logical size of a cell in the rendering space
    this.width = NF_GRID * this.tileSize;
    this.height = NF_GRID * this.tileSize;
    this.dpr = 1;

    const st = this.store.data.settings;
    this.mode = NF_MODES[st.mode] ? st.mode : 'classic';
    this.arenaId = NF_ARENAS[st.arena] && this.store.arenaUnlocked(st.arena) ? st.arena : 'grid';
    this.difficulty = NF_DIFFICULTY[st.difficulty] ? st.difficulty : 'normal';
    this.skinId = this.store.skinUnlocked(st.skin) ? st.skin : 'pulse';
    this.levelNo = Math.max(1, Math.min(NF_CHALLENGES.length, parseInt(st.level, 10) || 1));
    if (!this.store.levelUnlocked(this.levelNo)) this.levelNo = 1;

    this.audio = new NFAudio(sound);
    this.audio.musicOn = !!st.music;
    this.fx = new NFEffects();
    this.state = 'START';          // 'START' | 'PLAYING' | 'PAUSED' | 'GAMEOVER'
    this.panel = 'home';
    this.result = null;
    this.animId = null;
    this.lastFrame = 0;
    this.keyHandler = this.handleKey.bind(this);
    this.loop = this.loop.bind(this);
    this.touchStartPos = null;
    this.committed = true;
    this.resetState();
  }

  /* ---------------------------------------------------------------- setup */

  diff() { return NF_DIFFICULTY[this.difficulty] || NF_DIFFICULTY.normal; }
  level() { return this.mode === 'challenge' ? NF_CHALLENGES[this.levelNo - 1] : null; }
  get arena() { return NF_ARENAS[this.activeArena] || NF_ARENAS.grid; }

  resetState() {
    const d = this.diff(), lv = this.level();
    this.activeArena = lv ? lv.arena : this.arenaId;
    const sx = lv && lv.start ? lv.start.x : 10, sy = lv && lv.start ? lv.start.y : 11;
    this.snake = [{ x: sx, y: sy }, { x: sx - 1, y: sy }, { x: sx - 2, y: sy }];
    this.prevSnake = this.snake.map((s) => ({ x: s.x, y: s.y }));
    this.direction = { x: 1, y: 0 };
    this.nextDirection = { x: 1, y: 0 };
    this.queue = [];
    this.score = 0; this.applesEaten = 0; this.ticks = 0;
    this.chain = 0; this.comboLeft = 0; this.maxMult = 1; this.maxChain = 0;
    this.baseSpeed = lv ? lv.speed : (this.mode === 'timeattack' ? d.base - 10 : d.base);
    this.speed = this.baseSpeed;
    this.acc = 0; this.clock = 0;
    this.energy = lv ? lv.energy : 20;
    this.shift = { active: false, cd: 0, ms: 0, crossings: 0, used: 0 };
    this.buffs = { chrono: 0, surge: 0 };
    this.items = [];
    this.grid = new Uint8Array(NF_GRID * NF_GRID);
    this.kind = new Uint8Array(NF_GRID * NF_GRID);   // 1 hedge, 2 crystal, 3 frontier edge, 4 block, 5 barrier
    this.vents = []; this.drones = []; this.crystals = [];
    this.crystalCfg = null; this.crystalTimer = 0;
    this.closing = null; this.ringsClosed = 0;
    this.wave = 1; this.waveLeft = NF_WAVE_MS;
    this.run = { apples: 0, orbs: 0, stars: 0, relays: 0, maxEnergy: this.energy, goalsDone: 0 };
    this.bd = { apples: 0, stars: 0, orbs: 0, phase: 0, objectives: 0, multiplier: 0 };
    this.timeLeft = NF_TA_START_MS;
    this.goalIdx = 0; this.goalProg = 0; this.goalBase = 0; this.goals = this.makeGoals();
    this.orbIdle = 0; this.readyPinged = this.energy >= NF_SHIFT_MIN;
    this.result = null; this.committed = false;
    this.food = { x: 15, y: 11 };
    this.fx.clear();
    this.buildArena(lv);
    this.spawnFood();
    if (lv && lv.relays) lv.relays.forEach((r) => this.items.push({ type: 'relay', x: r[0], y: r[1], ttl: Infinity, max: Infinity }));
    this.beginGoal();
    this.updateHUD();
  }

  rect(r, kindId) {
    for (let y = r[1]; y <= r[3]; y++) for (let x = r[0]; x <= r[2]; x++) {
      if (x < 0 || y < 0 || x >= NF_GRID || y >= NF_GRID) continue;
      this.grid[nfKey(x, y)] = 1; this.kind[nfKey(x, y)] = kindId;
    }
  }
  wallKind() { return this.activeArena === 'garden' ? 1 : (this.activeArena === 'crystal' ? 2 : 4); }

  buildArena(lv) {
    const d = this.diff(), h = d.hazard, id = this.activeArena;
    if (lv) {
      lv.walls.forEach((r) => this.rect(r, this.wallKind()));
      (lv.barrier || []).forEach((r) => this.rect(r, 5));
      lv.vents.forEach((v, i) => this.addVent(v[0], v[1], 1200 + i * 900));
      lv.drones.forEach((dr) => this.addDrone(dr));
      if (lv.growing) this.crystalCfg = { max: 3, every: 6500, life: 16000 };
      if (lv.closing) this.closing = { ring: 0, state: 'wait', t: 14000 };
      return;
    }
    if (id === 'garden') {
      [[4, 4, 6, 5], [15, 4, 17, 5], [4, 16, 6, 17], [15, 16, 17, 17], [10, 7, 11, 8], [10, 14, 11, 15]].forEach((r) => this.rect(r, 1));
    } else if (id === 'crystal') {
      this.crystalCfg = { max: Math.round(4 * h), every: Math.round(7000 / h), life: 18000 };
      this.crystalTimer = 4000;
    } else if (id === 'volcanic') {
      const spots = [[5, 5], [16, 5], [5, 16], [16, 16]], n = h < 1 ? 3 : 4;
      spots.slice(0, n).forEach((v, i) => this.addVent(v[0], v[1], 1500 + i * 1100));
      if (h > 1) this.addDrone({ axis: 'x', fixed: 8, lo: 3, hi: 18 });
    }
  }

  addVent(x, y, delay) { this.vents.push({ x, y, state: 'dormant', t: delay === undefined ? 2000 : delay }); }
  addDrone(o) {
    const d = { axis: o.axis, fixed: o.fixed, lo: o.lo, hi: o.hi, dir: 1, every: this.difficulty === 'easy' ? 3 : 2, n: 0 };
    d.pos = o.lo; d.x = o.axis === 'x' ? d.pos : o.fixed; d.y = o.axis === 'x' ? o.fixed : d.pos; d.px = d.x; d.py = d.y;
    this.drones.push(d);
  }

  /* ------------------------------------------------------------ objectives */

  makeGoals() {
    if (this.mode !== 'timeattack') return [];
    return [
      { type: 'apples', n: 5, bonus: 8, text: 'Eat 5 apples' },
      { type: 'orbs', n: 2, bonus: 8, text: 'Collect 2 energy orbs' },
      { type: 'chain', n: 4, bonus: 8, text: 'Chain 4 pickups in a row' },
      { type: 'star', n: 1, bonus: 8, text: 'Grab a golden star' },
      { type: 'apples', n: 8, bonus: 10, text: 'Eat 8 apples' },
      { type: 'shift', n: 1, bonus: 6, text: 'Use Energy Shift' },
      { type: 'length', n: 5, bonus: 10, text: 'Grow 5 longer' },
      { type: 'apples', n: 10, bonus: 0, text: 'Eat 10 apples' }
    ];
  }
  beginGoal() {
    this.goalProg = 0; this.goalBase = this.snake ? this.snake.length : 3;
    const g = this.goals[this.goalIdx];
    if (g && g.type === 'orbs') { for (let i = 0; i < g.n; i++) this.spawnItem('orb', NF_ORB_MS * 2); }
    if (g && g.type === 'star') this.spawnItem('star', NF_STAR_MS * 2);
    if (g && g.type === 'shift' && this.energy < NF_SHIFT_MIN + 5) this.spawnItem('orb', NF_ORB_MS * 2);
  }
  goalHit(type, amount) {
    if (this.mode === 'timeattack') {
      const g = this.goals[this.goalIdx]; if (!g || g.type !== type) return;
      this.goalProg += amount || 1;
      if (type === 'chain') this.goalProg = Math.max(this.goalProg, 0);
      this.checkGoal();
    } else if (this.mode === 'challenge') this.checkChallengeGoal();
  }
  checkGoal() {
    const g = this.goals[this.goalIdx]; if (!g) return;
    let done = false;
    if (g.type === 'chain') done = this.chain >= g.n;
    else if (g.type === 'length') done = this.snake.length - this.goalBase >= g.n;
    else done = this.goalProg >= g.n;
    if (!done) return;
    this.run.goalsDone++; this.goalIdx++;
    this.timeLeft += g.bonus * 1000;
    this.award('objectives', 100 * this.goalIdx, false);
    this.audio.goal(); this.fx.float(this.snake[0].x, this.snake[0].y - 0.6, g.bonus ? '+' + g.bonus + 's' : 'DONE', '#d6ff3d');
    this.fx.pulse('#d6ff3d', 0.25);
    if (this.goalIdx >= NF_TA_GOALS) { this.finish('victory', 'All objectives complete!'); return; }
    this.beginGoal();
  }
  checkChallengeGoal() {
    const lv = this.level(); if (!lv) return;
    const g = lv.goal, ok = (!g.apples || this.run.apples >= g.apples) && (!g.orbs || this.run.orbs >= g.orbs) && (!g.relays || this.run.relays >= g.relays);
    if (ok && this.state === 'PLAYING') this.finish('victory', 'Level cleared!');
  }

  objectiveText() {
    if (this.mode === 'timeattack') {
      const g = this.goals[this.goalIdx]; if (!g) return 'Complete';
      let p = this.goalProg; if (g.type === 'chain') p = Math.min(this.chain, g.n); if (g.type === 'length') p = Math.max(0, Math.min(g.n, this.snake.length - this.goalBase));
      return g.text + (g.n > 1 ? ' ' + p + '/' + g.n : '') + (g.bonus ? ' (+' + g.bonus + 's)' : '');
    }
    if (this.mode === 'survival') return 'Wave ' + this.wave + ' / ' + NF_WAVE_WIN;
    if (this.mode === 'challenge') {
      const g = this.level().goal, parts = [];
      if (g.apples) parts.push('Apples ' + Math.min(this.run.apples, g.apples) + '/' + g.apples);
      if (g.orbs) parts.push('Orbs ' + Math.min(this.run.orbs, g.orbs) + '/' + g.orbs);
      if (g.relays) parts.push('Relays ' + Math.min(this.run.relays, g.relays) + '/' + g.relays);
      return parts.join('  ');
    }
    return this.arena.name;
  }

  /* ------------------------------------------------------------ spawning */

  /** Cells the head could actually reach (so nothing ever spawns sealed off behind walls). */
  reachable() {
    const N = NF_GRID, seen = new Uint8Array(N * N), lv = this.level();
    const h = this.snake[0], stack = [[h.x, h.y]];
    seen[nfKey(h.x, h.y)] = 1;
    while (stack.length) {
      const c = stack.pop();
      for (const dd of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = c[0] + dd[0], y = c[1] + dd[1];
        if (x < 0 || y < 0 || x >= N || y >= N) continue;
        const k = nfKey(x, y);
        if (seen[k] || this.grid[k]) continue;
        if (lv && lv.noRight && x >= 10) continue;
        seen[k] = 1; stack.push([x, y]);
      }
    }
    return seen;
  }

  pickCell(filter) {
    const N = NF_GRID, reach = this.reachable(), occ = new Uint8Array(N * N), out = [];
    this.snake.forEach((s) => { occ[nfKey(s.x, s.y)] = 1; });
    this.items.forEach((i) => { occ[nfKey(i.x, i.y)] = 1; });
    if (this.food) occ[nfKey(this.food.x, this.food.y)] = 1;
    this.vents.forEach((v) => { occ[nfKey(v.x, v.y)] = 1; });
    this.crystals.forEach((c) => { occ[nfKey(c.x, c.y)] = 1; });
    const head = this.snake[0];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = nfKey(x, y);
      if (!reach[k] || occ[k]) continue;
      if (this.closing && this.closing.state === 'warn' && this.ringOf(x, y) === this.closing.ring) continue;
      if (Math.abs(x - head.x) + Math.abs(y - head.y) < 3) continue;      // never right under the nose
      if (filter && !filter(x, y)) continue;
      out.push({ x, y });
    }
    return out.length ? out[Math.floor(Math.random() * out.length)] : null;
  }

  spawnFood() {
    const c = this.pickCell();
    if (c) { this.food = { x: c.x, y: c.y }; return true; }
    // a rare full board: relax the "not near the head" rule before giving up
    for (let y = 0; y < NF_GRID; y++) for (let x = 0; x < NF_GRID; x++) {
      if (!this.grid[nfKey(x, y)] && !this.snake.some((s) => s.x === x && s.y === y)) { this.food = { x, y }; return true; }
    }
    this.food = { x: -1, y: -1 };
    if (this.state === 'PLAYING') this.finish('victory', 'The whole frontier is yours!');
    return false;
  }

  spawnItem(type, ttl) {
    const c = this.pickCell(); if (!c) return null;
    const it = { type, x: c.x, y: c.y, ttl, max: ttl };
    this.items.push(it); return it;
  }
  hasItem(type) { return this.items.some((i) => i.type === type); }
  itemAt(x, y) { for (let i = 0; i < this.items.length; i++) if (this.items[i].x === x && this.items[i].y === y) return i; return -1; }

  ringOf(x, y) { return Math.min(x, y, NF_GRID - 1 - x, NF_GRID - 1 - y); }

  /* --------------------------------------------------------------- run flow */

  readSettings() {
    const s = this.store.data.settings;
    s.mode = this.mode; s.arena = this.arenaId; s.difficulty = this.difficulty; s.skin = this.skinId; s.level = this.levelNo; s.music = this.audio.musicOn;
  }

  start() {
    if (!this.committed && this.score > 0 && this.state !== 'START') this.commitRun(true);
    this.readSettings(); this.store.save();
    this.resetState();
    this.state = 'PLAYING';
    this.fxLoop = false;
    this.panel = null;
    this.acc = -420;                         // a short beat before the first step: "ready, go"
    this.lastFrame = (typeof performance !== 'undefined') ? performance.now() : 0;
    this.fx.float(this.snake[0].x + 1.5, this.snake[0].y - 0.8, 'GO', '#d6ff3d');
    this.showPanel(null);
    this.audio.sound && this.audio.ctx();    // unlock audio on the player's click
    if (this.audio.musicOn) this.audio.startMusic(this.activeArena);
    this.buildSprites && this.buildSprites();
    cancelAnimationFrame(this.animId);
    this.animId = requestAnimationFrame(this.loop);
  }

  restart() { this.start(); }

  pause() {
    if (this.state !== 'PLAYING') return;
    this.state = 'PAUSED';
    this.panel = 'pause';
    this.audio.stopMusic();
    this.showPanel('pause');
  }

  resume() {
    if (this.state !== 'PAUSED') return;
    this.state = 'PLAYING';
    this.panel = null;
    this.showPanel(null);
    this.lastFrame = (typeof performance !== 'undefined') ? performance.now() : 0;
    if (this.audio.musicOn) this.audio.startMusic(this.activeArena);
    cancelAnimationFrame(this.animId);          // never run two loops after a quick pause / resume
    this.animId = requestAnimationFrame(this.loop);
  }

  quitToMenu() {
    if (!this.committed && this.score > 0) this.commitRun(true);
    cancelAnimationFrame(this.animId);
    this.audio.stopMusic();
    this.state = 'START'; this.panel = 'home';
    this.resetState();
    this.showPanel('home');
    this.render();
  }

  stepMs() { return this.speed * (this.buffs.chrono > 0 ? 1.4 : 1); }

  loop(now) {
    if (this.state !== 'PLAYING') return;
    const dt = Math.min(100, Math.max(0, now - this.lastFrame || 0));
    this.lastFrame = now;
    this.update(dt);
    this.acc += dt;
    let guard = 0;
    while (this.acc >= this.stepMs() && this.state === 'PLAYING' && guard++ < 4) {
      this.acc -= this.stepMs();
      this.tick();
    }
    this.fx.update(dt);
    this.render();
    if (this.state === 'PLAYING') this.animId = requestAnimationFrame(this.loop);
    else if (this.fx.busy) this.runEffectsOnly();
  }

  /** After a crash the world is frozen, but the explosion should still play out. */
  runEffectsOnly() {
    if (this.fxLoop) return;                    // one effects loop at a time
    this.fxLoop = true;
    let last = (typeof performance !== 'undefined') ? performance.now() : 0;
    const step = (now) => {
      if (this.state !== 'GAMEOVER' || !this.fx.busy) { this.fxLoop = false; return; }
      const dt = Math.min(100, now - last || 16); last = now;
      this.fx.update(dt); this.render();
      this.animId = requestAnimationFrame(step);
    };
    this.animId = requestAnimationFrame(step);
  }

  /* --------------------------------------------------------------- input */

  handleKey(e) {
    const k = e.key;
    // Holding a pause key sends repeated keydown events; only the first press may toggle pause.
    if (e.repeat && (e.key === 'p' || e.key === 'P' || e.key === 'Escape')) return;
    if (this.state === 'PLAYING') {
      if (k === 'ArrowUp' || k === 'w' || k === 'W') { e.preventDefault(); this.handleDirectionInput('up'); }
      else if (k === 'ArrowDown' || k === 's' || k === 'S') { e.preventDefault(); this.handleDirectionInput('down'); }
      else if (k === 'ArrowLeft' || k === 'a' || k === 'A') { e.preventDefault(); this.handleDirectionInput('left'); }
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') { e.preventDefault(); this.handleDirectionInput('right'); }
      else if ((k === ' ' || k === 'Shift' || k === 'e' || k === 'E') && !e.repeat) { e.preventDefault(); this.toggleShift(); }
      else if (k === 'm' || k === 'M') { this.toggleMusic(); }
      else if (k === 'p' || k === 'P' || k === 'Escape') { e.preventDefault(); this.pause(); }
    } else if (this.state === 'PAUSED' && (k === 'p' || k === 'P' || k === 'Escape')) {
      e.preventDefault(); this.resume();
    } else if (this.state === 'GAMEOVER' && (k === ' ' || k === 'Enter')) {
      e.preventDefault(); this.start();
    }
  }

  handleDirectionInput(dir) {
    if (this.state !== 'PLAYING') return;
    const want = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }[dir];
    if (!want) return;
    // `nextDirection` is the turn the next step will use; up to two further turns wait in `queue`
    const hasPending = this.nextDirection.x !== this.direction.x || this.nextDirection.y !== this.direction.y;
    const ref = this.queue.length ? this.queue[this.queue.length - 1] : this.nextDirection;   // heading after all pending turns
    if (want.x === ref.x && want.y === ref.y) return;
    if (want.x === -ref.x && want.y === -ref.y) return;           // no U-turns
    if (!hasPending) this.nextDirection = want;
    else if (this.queue.length < 2) this.queue.push(want);
  }

  toggleMusic() {
    this.audio.musicOn = !this.audio.musicOn;
    if (this.audio.musicOn) { if (this.state === 'PLAYING') this.audio.startMusic(this.activeArena); } else this.audio.stopMusic();
    this.store.data.settings.music = this.audio.musicOn; this.store.save();
    this.syncMusicButton && this.syncMusicButton();
  }

  /* ---------------------------------------------------------- Energy Shift */

  toggleShift() {
    if (this.state !== 'PLAYING') return;
    if (this.shift.active) { this.endShift('manual'); return; }
    if (this.shift.cd > 0 || this.energy < NF_SHIFT_MIN) {
      this.audio.denied(); this.fx.float(this.snake[0].x, this.snake[0].y - 0.7, this.shift.cd > 0 ? 'COOLING' : 'NEED ' + NF_SHIFT_MIN, '#ff8a6a');
      this.flashEnergyDenied && this.flashEnergyDenied();
      return;
    }
    this.shift.active = true; this.shift.ms = 0; this.shift.crossings = 0; this.shift.used++;
    this.audio.shiftOn(); this.fx.ring(this.snake[0].x + 0.5, this.snake[0].y + 0.5, this.arena.palette.accent, 3.2); this.fx.pulse('#9a6bff', 0.3);
    this.goalHit('shift', 1);
    this.updateHUD();
  }

  endShift(why) {
    if (!this.shift.active) return;
    this.shift.active = false; this.shift.cd = NF_SHIFT_COOLDOWN;
    const h = this.snake[0];
    this.audio.shiftOff(); this.fx.ring(h.x + 0.5, h.y + 0.5, '#9a6bff', 2.4);
    // Fair rule, clearly telegraphed: shifting back while still inside something is a crash.
    if (this.deadlyAt(h.x, h.y, true)) { this.crash('Phase collapse! You ended the shift inside something.'); return; }
    if (this.shift.crossings > 0) {
      const pts = Math.min(3, this.shift.crossings) * 20;
      this.award('phase', pts, false);
      this.fx.float(h.x, h.y - 0.6, 'PHASE RUN +' + pts, '#c6a8ff');
      this.run.phaseCrossings = (this.run.phaseCrossings || 0) + this.shift.crossings;
    }
    this.updateHUD();
  }

  gainEnergy(n) {
    const before = this.energy;
    this.energy = Math.min(100, this.energy + n * this.diff().energy);
    this.run.maxEnergy = Math.max(this.run.maxEnergy, this.energy);
    if (before < NF_SHIFT_MIN && this.energy >= NF_SHIFT_MIN && !this.shift.active) { this.audio.ready(); this.readyPinged = true; }
  }

  /* ------------------------------------------------------------- scoring */

  multiplier() { return Math.min(5, 1 + Math.floor((Math.max(1, this.chain) - 1) / 2)); }

  touchCombo() {
    this.chain = this.comboLeft > 0 ? this.chain + 1 : 1;
    this.comboLeft = NF_COMBO_MS;
    this.maxChain = Math.max(this.maxChain, this.chain);
    this.maxMult = Math.max(this.maxMult, this.multiplier());
    if (this.mode === 'timeattack') this.goalHit('chain', 0);
  }

  award(cat, base, useCombo) {
    const sm = this.diff().score, baseP = Math.round(base * sm);
    let pts = baseP;
    if (useCombo) pts = Math.round(base * sm * this.multiplier() * (this.buffs.surge > 0 ? 2 : 1));
    this.score += pts;
    this.bd[cat] = (this.bd[cat] || 0) + baseP;
    this.bd.multiplier += pts - baseP;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      try { localStorage.setItem(this.storageKey, String(this.highScore)); } catch (e) { /* storage blocked */ }
    }
    return pts;
  }

  /* ----------------------------------------------------------------- tick */

  deadlyAt(x, y, includeBody) {
    if (this.grid[nfKey(x, y)]) return true;
    for (const v of this.vents) if (v.state === 'erupt' && v.x === x && v.y === y) return true;
    for (const d of this.drones) if (d.x === x && d.y === y) return true;
    if (includeBody) for (let i = 1; i < this.snake.length; i++) if (this.snake[i].x === x && this.snake[i].y === y) return true;
    return false;
  }

  tick() {
    this.direction = { x: this.nextDirection.x, y: this.nextDirection.y };
    if (this.queue.length) this.nextDirection = this.queue.shift();   // the following buffered turn
    this.prevSnake = this.snake.map((s) => ({ x: s.x, y: s.y }));
    const cur = this.snake[0];
    const head = { x: cur.x + this.direction.x, y: cur.y + this.direction.y };
    this.ticks++;
    this.stepDrones();

    // The outer wall is real: Energy Shift never passes through it.
    if (head.x < 0 || head.x >= this.gridSize || head.y < 0 || head.y >= this.gridSize) {
      this.crash('Hit the electric boundary wall!'); return;
    }

    const phased = this.shift.active;
    const hazard = this.grid[nfKey(head.x, head.y)] ||
      this.vents.some((v) => v.state === 'erupt' && v.x === head.x && v.y === head.y) ||
      this.drones.some((d) => (d.x === head.x && d.y === head.y) || (d.x === cur.x && d.y === cur.y && d.px === head.x && d.py === head.y));
    const self = this.snake.some((seg) => seg.x === head.x && seg.y === head.y);

    if (!phased) {
      if (hazard) { this.crash(this.hazardReason(head)); return; }
      if (self) { this.crash('Ran into yourself!'); return; }
    } else if (hazard) {
      this.shift.crossings++;
      this.fx.burst(head.x + 0.5, head.y + 0.5, 6, '#c6a8ff', 3, 0.4);
    }

    this.snake.unshift(head);
    let grew = false;

    if (!phased) {
      if (head.x === this.food.x && head.y === this.food.y) { this.eatApple(head); grew = true; }
      else {
        const idx = this.itemAt(head.x, head.y);
        if (idx >= 0) grew = this.collect(idx, head);
      }
    }
    if (!grew) this.snake.pop();
    if (this.state === 'PLAYING') {
      const g = this.mode === 'timeattack' ? this.goals[this.goalIdx] : null;
      if (g && g.type === 'length') this.checkGoal();
      this.updateHUD();
    }
  }

  hazardReason(head) {
    const k = this.kind[nfKey(head.x, head.y)];
    if (this.drones.some((d) => d.x === head.x && d.y === head.y)) return 'A sentry drone got you!';
    if (this.vents.some((v) => v.x === head.x && v.y === head.y)) return 'Burned by a lava vent!';
    if (k === 3) return 'Caught by the closing frontier!';
    if (k === 5) return 'You hit the phase barrier. Use Energy Shift!';
    if (k === 2) return 'Smashed into a crystal!';
    if (k === 1) return 'Tangled in the hedge!';
    return 'Hit an obstacle!';
  }

  stepDrones() {
    for (const d of this.drones) {
      d.px = d.x; d.py = d.y; d.n++;
      if (d.n % d.every) continue;
      d.pos += d.dir;
      if (d.pos >= d.hi) { d.pos = d.hi; d.dir = -1; } else if (d.pos <= d.lo) { d.pos = d.lo; d.dir = 1; }
      d.x = d.axis === 'x' ? d.pos : d.fixed; d.y = d.axis === 'x' ? d.fixed : d.pos;
    }
  }

  eatApple(head) {
    this.applesEaten++; this.run.apples++;
    this.touchCombo();
    const pts = this.award('apples', 10, true);
    this.gainEnergy(5);
    this.audio.eat(this.chain);
    this.fx.burst(head.x + 0.5, head.y + 0.5, 10, '#ff4d6a', 4.5, 0.55);
    this.fx.float(head.x, head.y - 0.5, '+' + pts + (this.multiplier() > 1 ? ' x' + this.multiplier() : ''), '#ffe8ec');
    if (this.mode === 'classic' || this.mode === 'timeattack' || this.mode === 'challenge') {
      const d = this.diff();
      if (this.mode === 'classic') this.speed = Math.max(d.floor, this.baseSpeed - Math.floor(this.applesEaten / 3) * d.step);
    }
    this.spawnFood();
    if (this.applesEaten % 5 === 0 && !this.hasItem('star')) this.spawnItem('star', NF_STAR_MS);
    if (this.applesEaten % 4 === 2 && !this.hasItem('orb') && (!this.level() || this.level().orbs)) this.spawnItem('orb', NF_ORB_MS);
    if (this.applesEaten % 7 === 0 && !this.items.some((i) => ['chrono', 'surge', 'shed'].includes(i.type))) {
      const pool = this.snake.length >= 8 ? ['chrono', 'surge', 'shed'] : ['chrono', 'surge'];
      this.spawnItem(pool[Math.floor(Math.random() * pool.length)], NF_POWER_MS);
    }
    this.goalHit('apples', 1);
  }

  /** Returns true when the pickup grows the snake. */
  collect(idx, head) {
    const it = this.items[idx]; this.items.splice(idx, 1);
    const cx = head.x + 0.5, cy = head.y + 0.5;
    if (it.type === 'orb') {
      this.touchCombo(); this.run.orbs++; this.award('orbs', 15, false); this.gainEnergy(30);
      this.audio.orb(); this.fx.burst(cx, cy, 12, '#7df2ff', 5, 0.6); this.fx.ring(cx, cy, '#7df2ff', 2.4); this.fx.float(head.x, head.y - 0.5, '+ENERGY', '#bff8ff');
      this.goalHit('orbs', 1);
    } else if (it.type === 'star') {
      this.touchCombo(); this.run.stars++; const pts = this.award('stars', 50, true); this.gainEnergy(15);
      this.audio.star(); this.fx.burst(cx, cy, 16, '#ffd54a', 5.5, 0.7); this.fx.float(head.x, head.y - 0.5, '+' + pts, '#fff3b0');
      this.goalHit('star', 1);
    } else if (it.type === 'relay') {
      this.run.relays++; this.award('objectives', 50, false);
      this.audio.goal(); this.fx.burst(cx, cy, 14, '#5df2ff', 5, 0.7); this.fx.float(head.x, head.y - 0.5, 'RELAY', '#bff8ff');
      this.goalHit('relays', 1);
    } else if (it.type === 'chrono') {
      this.buffs.chrono = 6000; this.audio.power(); this.fx.ring(cx, cy, '#5da8ff', 3); this.fx.float(head.x, head.y - 0.5, 'SLOW-MO', '#bcd8ff');
    } else if (it.type === 'surge') {
      this.buffs.surge = 8000; this.audio.power(); this.fx.ring(cx, cy, '#ffb020', 3); this.fx.float(head.x, head.y - 0.5, 'x2 SCORE', '#ffe2a0');
    } else if (it.type === 'shed') {
      // trims up to three tail segments, never below length 3
      const cut = Math.max(0, Math.min(3, this.snake.length - 1 - 3));
      this.audio.power(); this.fx.ring(cx, cy, '#c6a8ff', 3); this.fx.float(head.x, head.y - 0.5, cut ? 'SHED -' + cut : 'SHED', '#e4d4ff');
      for (let i = 0; i < cut; i++) this.snake.pop();
    }
    return false;
  }

  /* ---------------------------------------------------------- time-driven */

  update(dt) {
    this.clock += dt;
    if (this.comboLeft > 0 && !this.shift.active) {
      this.comboLeft -= dt;
      if (this.comboLeft <= 0) { this.comboLeft = 0; this.chain = 0; }
    }
    if (this.buffs.chrono > 0) this.buffs.chrono = Math.max(0, this.buffs.chrono - dt);
    if (this.buffs.surge > 0) this.buffs.surge = Math.max(0, this.buffs.surge - dt);

    // pickups expire in game time, so pausing freezes them
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.ttl !== Infinity) { it.ttl -= dt; if (it.ttl <= 0) this.items.splice(i, 1); }
    }

    if (this.shift.active) {
      this.energy -= NF_SHIFT_DRAIN * dt / 1000; this.shift.ms += dt;
      if (this.energy <= 0) { this.energy = 0; this.endShift('empty'); }
      else if (this.shift.ms >= 4500) this.endShift('limit');
      else if (Math.random() < dt / 70 && !this.fx.reduced) { const h = this.snake[0]; this.fx.burst(h.x + 0.5, h.y + 0.5, 1, '#c6a8ff', 1.4, 0.45); }
    } else if (this.shift.cd > 0) this.shift.cd = Math.max(0, this.shift.cd - dt);
    if (this.state !== 'PLAYING') return;

    this.updateVents(dt);
    if (this.state !== 'PLAYING') return;
    this.updateCrystals(dt);
    this.updateClosing(dt);
    if (this.state !== 'PLAYING') return;

    // energy orbs must never be out of reach for long: a gentle top-up when none has appeared in a while
    this.orbIdle += dt;
    if (this.orbIdle > 22000 && this.energy < 60 && !this.hasItem('orb') && (!this.level() || this.level().orbs) && this.mode !== 'timeattack') { this.spawnItem('orb', NF_ORB_MS); this.orbIdle = 0; }
    if (this.hasItem('orb')) this.orbIdle = 0;

    if (this.mode === 'survival') {
      this.waveLeft -= dt;
      if (this.waveLeft <= 0) this.nextWave();
    } else if (this.mode === 'timeattack') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) { this.timeLeft = 0; this.finish('timeup', 'Out of time!'); return; }
    }
    this.updateHUDFast();
  }

  updateVents(dt) {
    const h = this.snake[0], tune = 1 / this.diff().hazard;
    for (const v of this.vents) {
      v.t -= dt;
      if (v.t > 0) continue;
      if (v.state === 'dormant') { v.state = 'warn'; v.t = 1500; if (Math.abs(v.x - h.x) + Math.abs(v.y - h.y) < 6) this.audio.warn(); }
      else if (v.state === 'warn') {
        v.state = 'erupt'; v.t = 1200;
        this.fx.burst(v.x + 0.5, v.y + 0.5, 8, '#ff7a1f', 4, 0.5);
        if (!this.shift.active && h.x === v.x && h.y === v.y) { this.crash('Burned by a lava vent!'); return; }
      } else { v.state = 'dormant'; v.t = 3800 * tune; }
    }
  }

  updateCrystals(dt) {
    const cfg = this.crystalCfg; if (!cfg) return;
    this.crystalTimer -= dt;
    if (this.crystalTimer <= 0 && this.crystals.length < cfg.max) {
      const head = this.snake[0];
      const c = this.pickCell((x, y) => Math.abs(x - head.x) + Math.abs(y - head.y) >= 6 && x > 0 && y > 0 && x < NF_GRID - 1 && y < NF_GRID - 1);
      if (c) this.crystals.push({ x: c.x, y: c.y, state: 'grow', t: 2500, life: cfg.life });
      this.crystalTimer = cfg.every;
    } else if (this.crystalTimer <= 0) this.crystalTimer = 1000;
    for (let i = this.crystals.length - 1; i >= 0; i--) {
      const c = this.crystals[i]; c.t -= dt;
      if (c.t > 0) continue;
      if (c.state === 'grow') {
        if (this.snake.some((s) => s.x === c.x && s.y === c.y) || (this.food.x === c.x && this.food.y === c.y) || this.itemAt(c.x, c.y) >= 0) { c.t = 400; continue; }   // never grow under a pickup or the snake
        c.state = 'solid'; c.t = c.life; this.grid[nfKey(c.x, c.y)] = 1; this.kind[nfKey(c.x, c.y)] = 2;
        this.fx.burst(c.x + 0.5, c.y + 0.5, 8, '#9fd8ff', 3, 0.5);
      } else if (c.state === 'solid') {
        c.state = 'fade'; c.t = 900; this.grid[nfKey(c.x, c.y)] = 0; this.kind[nfKey(c.x, c.y)] = 0;
      } else this.crystals.splice(i, 1);
    }
  }

  updateClosing(dt) {
    const cl = this.closing; if (!cl) return;
    cl.t -= dt;
    if (cl.t > 0) return;
    if (cl.state === 'wait') { cl.state = 'warn'; cl.t = 4000; this.audio.wave(); this.fx.float(10, 2, 'THE FRONTIER CLOSES IN', '#ff8a6a'); return; }
    if (cl.state === 'warn') {
      const h = this.snake[0];
      if (!this.shift.active && this.ringOf(h.x, h.y) === cl.ring) { this.crash('Caught by the closing frontier!'); return; }
      for (let i = 0; i < NF_GRID; i++) for (let j = 0; j < NF_GRID; j++) {
        if (this.ringOf(i, j) !== cl.ring) continue;
        this.grid[nfKey(i, j)] = 1; this.kind[nfKey(i, j)] = 3;
        const ix = this.itemAt(i, j); if (ix >= 0) this.items.splice(ix, 1);
        if (this.food.x === i && this.food.y === j) this.spawnFood();
      }
      this.ringsClosed++; this.fx.kick(2); this.fx.pulse('#ff6a3a', 0.35);
      const lv = this.level();
      if (lv && lv.closing && this.ringsClosed < 2) { cl.ring++; cl.state = 'wait'; cl.t = 16000; } else this.closing = null;
    }
  }

  nextWave() {
    this.wave++; this.waveLeft = NF_WAVE_MS;
    if (this.wave > NF_WAVE_WIN) { this.finish('victory', 'You survived the frontier!'); return; }
    this.award('objectives', 50 * (this.wave - 1), false);
    this.speed = Math.max(60, this.baseSpeed - (this.wave - 1) * 6);
    this.audio.wave(); this.fx.pulse('#d6ff3d', 0.3);
    this.fx.float(10, 2, 'WAVE ' + this.wave, '#d6ff3d');
    const id = this.activeArena, h = this.diff().hazard;
    if (id === 'garden') {
      const c = this.pickCell((x, y) => x > 1 && y > 1 && x < 20 && y < 20 && Math.abs(x - this.snake[0].x) + Math.abs(y - this.snake[0].y) > 6);
      if (c) { this.rect([c.x, c.y, Math.min(NF_GRID - 2, c.x + 1), c.y], 1); }
    } else if (id === 'crystal') {
      if (!this.crystalCfg) this.crystalCfg = { max: 4, every: 7000, life: 18000 };
      this.crystalCfg.max = Math.min(9, this.crystalCfg.max + 1); this.crystalCfg.every = Math.max(2500, this.crystalCfg.every - 500);
    } else if (id === 'volcanic') {
      if (this.wave % 3 === 0 && this.drones.length < 3) this.addDrone({ axis: this.wave % 2 ? 'x' : 'y', fixed: 4 + (this.wave % 12), lo: 4, hi: 17 });
      else if (this.vents.length < Math.round(7 * Math.min(1, h))) {
        const c = this.pickCell((x, y) => x >= 4 && y >= 4 && x <= 17 && y <= 17);
        if (c) this.addVent(c.x, c.y, 2500);
      }
    } else if (this.crystalCfg === null && this.wave % 3 === 0) {
      // the Neon Grid has no terrain of its own: later waves add sentries instead
      if (this.drones.length < 2) this.addDrone({ axis: this.wave % 2 ? 'x' : 'y', fixed: 6 + this.wave, lo: 4, hi: 17 });
    }
    if ([3, 5, 7, 9].includes(this.wave) && !this.closing) this.closing = { ring: this.ringsClosed, state: 'warn', t: 4000 };
    if (this.closing && this.closing.state === 'warn' && this.closing.t === 4000) { this.audio.wave(); }
    if (this.wave === 6) this.fx.float(10, 4, 'HALFWAY', '#ffffff');
  }

  /* --------------------------------------------------------- end of a run */

  crash(reason) {
    this.fx.kick(5); this.fx.pulse('#ff3a3a', 0.45);
    const h = this.snake[0];
    this.fx.burst(h.x + 0.5, h.y + 0.5, 28, '#ff6a4a', 7, 0.9);
    this.audio.crash();
    this.finish('crash', reason);
  }

  finish(kind, reason) {
    if (this.state === 'GAMEOVER') return;
    this.audio.stopMusic();
    if (this.shift.active) { this.shift.active = false; }
    this.state = 'GAMEOVER';
    if (kind === 'victory') { this.audio.victory(); this.fx.pulse('#d6ff3d', 0.5); const h = this.snake[0]; this.fx.burst(h.x + 0.5, h.y + 0.5, 40, '#d6ff3d', 8, 1.1); }
    if (kind === 'timeup') this.audio.crash();
    // time and wave bonuses count toward the score before it is stored
    if (kind === 'victory' && this.mode === 'timeattack') this.award('objectives', Math.floor(this.timeLeft / 1000) * 5, false);
    const out = this.commitRun(false, kind);
    this.result = Object.assign({ kind, reason, score: this.score, length: this.snake.length, apples: this.run.apples, mode: this.mode, arena: this.activeArena, bd: Object.assign({}, this.bd), seconds: Math.round(this.clock / 1000), maxMult: this.maxMult, wave: this.wave, best: this.highScore, goals: this.run.goalsDone, level: this.mode === 'challenge' ? this.levelNo : 0 }, out);
    this.updateHUD();
    this.panel = 'result';
    this.showPanel('result');
    this.render();
    this.runEffectsOnly && this.runEffectsOnly();
  }

  /**
   * Stores the run: XP, per-arena bests, lifetime stats, achievements. Safe to call once per run.
   * `abandoned` = the player left a run in progress (still counts toward stats, never shows a results screen).
   */
  commitRun(abandoned, kind) {
    if (this.committed) return {};
    this.committed = true;
    const D = this.store.data, S = D.stats, rankBefore = this.store.rank;
    const lockedBefore = { arenas: Object.keys(NF_ARENAS).filter((a) => !this.store.arenaUnlocked(a)), skins: Object.keys(NF_SKINS).filter((k) => !this.store.skinUnlocked(k)) };
    S.runs++; S.apples += this.run.apples; S.stars += this.run.stars; S.orbs += this.run.orbs; S.seconds += Math.round(this.clock / 1000);
    S.arenasPlayed[this.activeArena] = 1;
    const bkey = this.mode === 'challenge' ? 'challenge|' + this.levelNo : this.mode + '|' + this.arenaId + '|' + this.difficulty;
    const prevBest = D.bests[bkey] || 0, newBest = this.score > prevBest;
    if (newBest) D.bests[bkey] = this.score;

    let xp = Math.floor(this.score / 5), stars = 0;
    if (kind === 'victory') xp += 50;
    if (this.mode === 'challenge' && kind === 'victory') {
      const lv = this.level(), t = this.clock / 1000;
      stars = 1 + (t <= lv.par ? 1 : 0) + (t <= lv.par * 0.75 ? 1 : 0);
      const old = D.challenge[lv.id] || { stars: 0, time: 0 };
      if (stars > old.stars) xp += (stars - old.stars) * 30;
      D.challenge[lv.id] = { stars: Math.max(old.stars, stars), time: old.time ? Math.min(old.time, Math.round(t)) : Math.round(t) };
    }
    const earned = [];
    const clears = Object.keys(D.challenge).filter((k) => D.challenge[k].stars > 0).length;
    const has = (id) => !!D.ach[id];
    const grant = (id) => { if (!has(id)) { D.ach[id] = Date.now(); const a = NF_ACHIEVEMENTS.find((x) => x.id === id); xp += a.xp; earned.push(a); } };
    if (S.apples >= 100) grant('hungry');
    if ((this.run.phaseCrossings || 0) > 0) grant('phase_runner');
    if (this.maxMult >= 4) grant('chain');
    if (this.snake.length >= 30) grant('long_haul');
    if (kind === 'victory' && this.mode === 'timeattack') grant('time_lord');
    if (this.mode === 'survival' && this.wave >= 6) grant('survivor');
    if (Object.keys(S.arenasPlayed).length >= 4) grant('cartographer');
    if (S.stars >= 15) grant('star_collector');
    if (clears >= 3) grant('challenger');
    if (this.run.maxEnergy >= 100) grant('overcharged');
    if (stars >= 3) grant('perfect');

    D.xp += xp;
    this.readSettings();
    this.store.save();
    const rankAfter = this.store.rank;
    const unlocked = [];
    Object.keys(NF_ARENAS).forEach((a) => { if (lockedBefore.arenas.includes(a) && this.store.arenaUnlocked(a)) unlocked.push('Arena: ' + NF_ARENAS[a].name); });
    Object.keys(NF_SKINS).forEach((k) => { if (lockedBefore.skins.includes(k) && this.store.skinUnlocked(k)) unlocked.push('Snake skin: ' + NF_SKINS[k].name); });
    return { xp, newBest: newBest && this.score > 0, stars, achievements: earned, rankBefore, rankAfter, unlocked };
  }

  /* ----------------------------------------------------------------- end */

  destroy() {
    cancelAnimationFrame(this.animId);
    this.audio.stopMusic();
    if (typeof window !== 'undefined' && window.removeEventListener) {
      window.removeEventListener('keydown', this.keyHandler);
      if (this.onResize) window.removeEventListener('resize', this.onResize);
    }
    if (this.container && this.container.removeEventListener && this.onLayout) this.container.removeEventListener('gd:layout', this.onLayout);
    if (this.ro) { try { this.ro.disconnect(); } catch (e) { /* ignore */ } }
    if (!this.committed && this.score > 0 && this.state !== 'START') this.commitRun(true);
    this.state = 'PAUSED';
  }

  /* ============================================================================
     RENDERING
     Everything is drawn in device pixels: one cell = this.cs pixels. Glows are pre-rendered into
     sprites (no per-frame shadowBlur) and the arena background is cached, so a frame is mostly
     drawImage calls and a few strokes. That keeps it smooth on low-end phones.
     ============================================================================ */

  resizeCanvas() {
    const c = this.canvas; if (!c) return;
    let css = this.width;
    if (typeof c.getBoundingClientRect === 'function') { const r = c.getBoundingClientRect(); if (r && r.width > 0) css = r.width; }   // includes any Fit / Fullscreen scale
    const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, this.lowEnd ? 1.5 : 2);
    const px = Math.max(220, Math.min(1280, Math.round(css * dpr)));
    if (px === this.bw) return;
    this.bw = px; c.width = px; c.height = px;
    this.cs = px / NF_GRID;
    this.buildSprites();
    this.bg = null;
    if (this.state !== 'PLAYING') this.render();
  }

  mk(w, h) {
    const cv = document.createElement('canvas'); cv.width = Math.max(2, Math.ceil(w)); cv.height = Math.max(2, Math.ceil(h));
    return cv;
  }
  halo(g, cx, cy, r, color, a) {
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.save(); g.globalAlpha = a; g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); g.restore();
  }

  buildSprites() { try { this.buildSpritesNow(); } catch (e) { this.renderError = e; this.spr = null; } }

  buildSpritesNow() {
    const c = this.cs || 20, S = Math.ceil(c * 3), m = S / 2, spr = {};
    const sprite = (fn) => { const cv = this.mk(S, S), g = cv.getContext('2d'); fn(g); return cv; };
    spr.S = S;
    spr.apple = sprite((g) => {
      this.halo(g, m, m, c * 1.25, '#ff3a5c', 0.42);
      const gr = g.createRadialGradient(m - c * 0.1, m - c * 0.12, c * 0.04, m, m, c * 0.4);
      gr.addColorStop(0, '#ff9aae'); gr.addColorStop(0.5, '#ff3355'); gr.addColorStop(1, '#b10f33');
      g.fillStyle = gr; g.beginPath(); g.arc(m, m + c * 0.03, c * 0.36, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(m - c * 0.13, m - c * 0.13, c * 0.07, c * 0.1, -0.6, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#3a2a16'; g.lineWidth = c * 0.05; g.lineCap = 'round'; g.beginPath(); g.moveTo(m, m - c * 0.3); g.lineTo(m + c * 0.04, m - c * 0.46); g.stroke();
      g.fillStyle = '#4dff8f'; g.beginPath(); g.moveTo(m + c * 0.05, m - c * 0.4); g.quadraticCurveTo(m + c * 0.3, m - c * 0.55, m + c * 0.3, m - c * 0.32); g.quadraticCurveTo(m + c * 0.14, m - c * 0.3, m + c * 0.05, m - c * 0.4); g.fill();
    });
    spr.orb = sprite((g) => {
      this.halo(g, m, m, c * 1.45, '#40e6ff', 0.5);
      g.strokeStyle = '#d9fbff'; g.lineWidth = c * 0.07; g.beginPath(); g.arc(m, m, c * 0.34, 0, Math.PI * 2); g.stroke();
      const gr = g.createRadialGradient(m, m, 0, m, m, c * 0.28); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, '#6df0ff'); gr.addColorStop(1, 'rgba(40,160,255,0.2)');
      g.fillStyle = gr; g.beginPath(); g.arc(m, m, c * 0.27, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = c * 0.04; g.lineCap = 'round';
      [0, 1, 2, 3].forEach((i) => { const a = i * Math.PI / 2; g.beginPath(); g.moveTo(m + Math.cos(a) * c * 0.42, m + Math.sin(a) * c * 0.42); g.lineTo(m + Math.cos(a) * c * 0.5, m + Math.sin(a) * c * 0.5); g.stroke(); });
    });
    spr.star = sprite((g) => {
      this.halo(g, m, m, c * 1.4, '#ffc531', 0.5);
      const gr = g.createLinearGradient(m, m - c * 0.45, m, m + c * 0.4); gr.addColorStop(0, '#fff6a8'); gr.addColorStop(1, '#ff9d1c');
      g.fillStyle = gr; g.strokeStyle = '#fff2a0'; g.lineWidth = c * 0.04; g.lineJoin = 'round'; g.beginPath();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? c * 0.19 : c * 0.46, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(m + Math.cos(a) * r, m + Math.sin(a) * r); }
      g.closePath(); g.fill(); g.stroke();
    });
    const badge = (color, glyph) => sprite((g) => {
      this.halo(g, m, m, c * 1.3, color, 0.4);
      g.fillStyle = '#0b0f1e'; g.strokeStyle = color; g.lineWidth = c * 0.07; g.beginPath();
      for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; g.lineTo(m + Math.cos(a) * c * 0.42, m + Math.sin(a) * c * 0.42); }
      g.closePath(); g.fill(); g.stroke(); glyph(g);
    });
    spr.chrono = badge('#5da8ff', (g) => {     // hourglass
      g.fillStyle = '#cfe4ff'; g.beginPath(); g.moveTo(m - c * 0.16, m - c * 0.2); g.lineTo(m + c * 0.16, m - c * 0.2); g.lineTo(m, m); g.lineTo(m + c * 0.16, m + c * 0.2); g.lineTo(m - c * 0.16, m + c * 0.2); g.lineTo(m, m); g.closePath(); g.fill();
    });
    spr.surge = badge('#ffb020', (g) => {      // bolt
      g.fillStyle = '#ffe08a'; g.beginPath(); g.moveTo(m + c * 0.06, m - c * 0.24); g.lineTo(m - c * 0.14, m + c * 0.03); g.lineTo(m - c * 0.01, m + c * 0.03); g.lineTo(m - c * 0.06, m + c * 0.24); g.lineTo(m + c * 0.15, m - c * 0.05); g.lineTo(m + c * 0.02, m - c * 0.05); g.closePath(); g.fill();
    });
    spr.shed = badge('#c6a8ff', (g) => {       // scissors
      g.strokeStyle = '#efe4ff'; g.lineWidth = c * 0.06; g.lineCap = 'round';
      g.beginPath(); g.moveTo(m - c * 0.16, m + c * 0.18); g.lineTo(m + c * 0.16, m - c * 0.18); g.moveTo(m - c * 0.16, m - c * 0.18); g.lineTo(m + c * 0.16, m + c * 0.18); g.stroke();
    });
    spr.relay = badge('#5df2ff', (g) => {      // antenna
      g.strokeStyle = '#d6fbff'; g.fillStyle = '#d6fbff'; g.lineWidth = c * 0.05; g.lineCap = 'round';
      g.beginPath(); g.moveTo(m, m + c * 0.2); g.lineTo(m, m - c * 0.08); g.stroke();
      g.beginPath(); g.arc(m, m - c * 0.14, c * 0.05, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(m, m - c * 0.1, c * 0.16, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    });
    const tile = (fn) => { const cv = this.mk(c, c), g = cv.getContext('2d'); fn(g); return cv; };
    const pad = c * 0.05;
    spr.hedge = tile((g) => {
      const gr = g.createLinearGradient(0, 0, 0, c); gr.addColorStop(0, '#1a7a4e'); gr.addColorStop(1, '#0c4a30');
      g.fillStyle = gr; g.beginPath(); g.roundRect ? g.roundRect(pad, pad, c - pad * 2, c - pad * 2, c * 0.28) : g.rect(pad, pad, c - pad * 2, c - pad * 2); g.fill();
      g.strokeStyle = 'rgba(125,255,196,0.55)'; g.lineWidth = c * 0.05; g.stroke();
      g.fillStyle = 'rgba(160,255,210,0.75)'; [[0.3, 0.32], [0.68, 0.4], [0.45, 0.7], [0.74, 0.74]].forEach((p) => { g.beginPath(); g.arc(c * p[0], c * p[1], c * 0.045, 0, Math.PI * 2); g.fill(); });
    });
    spr.crystal = tile((g) => {
      const gr = g.createLinearGradient(c * 0.2, 0, c * 0.8, c); gr.addColorStop(0, '#d6f0ff'); gr.addColorStop(0.5, '#7fa8ff'); gr.addColorStop(1, '#5a3fd0');
      g.fillStyle = gr; g.beginPath(); g.moveTo(c * 0.5, c * 0.04); g.lineTo(c * 0.9, c * 0.38); g.lineTo(c * 0.72, c * 0.96); g.lineTo(c * 0.28, c * 0.96); g.lineTo(c * 0.1, c * 0.38); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = c * 0.04; g.lineJoin = 'round'; g.stroke();
      g.beginPath(); g.moveTo(c * 0.5, c * 0.04); g.lineTo(c * 0.4, c * 0.96); g.moveTo(c * 0.1, c * 0.38); g.lineTo(c * 0.9, c * 0.38); g.strokeStyle = 'rgba(255,255,255,0.35)'; g.stroke();
    });
    spr.block = tile((g) => {
      const p = this.arena.palette;
      g.fillStyle = '#0c0f22'; g.fillRect(pad, pad, c - pad * 2, c - pad * 2);
      g.strokeStyle = p.wall; g.lineWidth = c * 0.07; g.strokeRect(pad + c * 0.03, pad + c * 0.03, c - pad * 2 - c * 0.06, c - pad * 2 - c * 0.06);
      g.fillStyle = p.glow; g.globalAlpha = 0.6; g.fillRect(c * 0.42, c * 0.42, c * 0.16, c * 0.16);
    });
    spr.ring = tile((g) => {
      g.fillStyle = '#1a0c08'; g.fillRect(0, 0, c, c); g.save(); g.beginPath(); g.rect(0, 0, c, c); g.clip();
      g.strokeStyle = '#ff6a3a'; g.lineWidth = c * 0.18; for (let i = -c; i < c * 2; i += c * 0.5) { g.beginPath(); g.moveTo(i, c); g.lineTo(i + c, 0); g.stroke(); }
      g.restore(); g.strokeStyle = 'rgba(255,190,120,0.7)'; g.lineWidth = c * 0.05; g.strokeRect(c * 0.03, c * 0.03, c * 0.94, c * 0.94);
    });
    this.spr = spr;
  }

  /* -------------------------------------------------------------- backgrounds */

  seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  buildBackground() {
    const px = this.bw || 440, c = this.cs || 20, p = this.arena.palette, id = this.arena.id;
    const cv = this.mk(px, px), g = cv.getContext('2d'), rnd = this.seeded(id.length * 7919 + 13);
    const gr = g.createLinearGradient(0, 0, px, px); gr.addColorStop(0, p.bg0); gr.addColorStop(1, p.bg1);
    g.fillStyle = gr; g.fillRect(0, 0, px, px);
    // faint checker so cells stay readable on every theme
    g.fillStyle = 'rgba(255,255,255,0.022)';
    for (let y = 0; y < NF_GRID; y++) for (let x = 0; x < NF_GRID; x++) if ((x + y) % 2 === 0) g.fillRect(x * c, y * c, c, c);
    if (id === 'grid') {
      g.strokeStyle = p.line; g.lineWidth = Math.max(1, c * 0.04);
      for (let i = 0; i <= NF_GRID; i++) { g.beginPath(); g.moveTo(i * c, 0); g.lineTo(i * c, px); g.moveTo(0, i * c); g.lineTo(px, i * c); g.stroke(); }
      for (let i = 0; i < 30; i++) { const x = Math.floor(rnd() * NF_GRID), y = Math.floor(rnd() * NF_GRID); g.fillStyle = i % 2 ? 'rgba(255,61,240,0.5)' : 'rgba(53,242,255,0.5)'; g.beginPath(); g.arc(x * c, y * c, c * 0.06, 0, 7); g.fill(); }
      this.halo(g, px * 0.2, px * 0.15, px * 0.5, '#ff3df0', 0.07); this.halo(g, px * 0.85, px * 0.9, px * 0.55, '#35f2ff', 0.07);
    } else if (id === 'garden') {
      for (let i = 0; i < 38; i++) {   // leaf veins
        const x = rnd() * px, y = rnd() * px, a = rnd() * Math.PI * 2, l = c * (0.8 + rnd() * 1.4);
        g.strokeStyle = 'rgba(90,255,170,0.10)'; g.lineWidth = c * 0.05; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.6, y + Math.sin(a) * l * 0.2, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
      for (let i = 0; i < 46; i++) this.halo(g, rnd() * px, rnd() * px, c * (0.25 + rnd() * 0.35), rnd() > 0.5 ? '#6dffb4' : '#d6ff3d', 0.16);
    } else if (id === 'crystal') {
      for (let i = 0; i < 26; i++) {   // faint floor facets
        const x = rnd() * px, y = rnd() * px, s = c * (1 + rnd() * 2);
        g.fillStyle = 'rgba(150,190,255,' + (0.03 + rnd() * 0.04) + ')'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + s, y + s * 0.3); g.lineTo(x + s * 0.2, y + s); g.closePath(); g.fill();
      }
      for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(220,235,255,' + (0.15 + rnd() * 0.35) + ')'; g.beginPath(); g.arc(rnd() * px, rnd() * px, c * 0.04, 0, 7); g.fill(); }
      this.halo(g, px * 0.5, px * 0.05, px * 0.6, '#7d6cff', 0.1);
    } else {
      for (let i = 0; i < 16; i++) {    // circuit traces
        let x = Math.floor(rnd() * NF_GRID) * c, y = Math.floor(rnd() * NF_GRID) * c;
        g.strokeStyle = 'rgba(255,110,40,0.20)'; g.lineWidth = c * 0.07; g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 3; k++) { if (rnd() > 0.5) x += (rnd() > 0.5 ? 1 : -1) * c * (1 + Math.floor(rnd() * 4)); else y += (rnd() > 0.5 ? 1 : -1) * c * (1 + Math.floor(rnd() * 4)); g.lineTo(x, y); }
        g.stroke(); g.fillStyle = 'rgba(255,150,70,0.5)'; g.beginPath(); g.arc(x, y, c * 0.1, 0, 7); g.fill();
      }
      this.halo(g, 0, px, px * 0.6, '#ff5a1a', 0.22); this.halo(g, px, 0, px * 0.45, '#ff8a2a', 0.14);
    }
    // frame: corner brackets in the arena's accent
    g.strokeStyle = p.glow; g.globalAlpha = 0.55; g.lineWidth = Math.max(2, c * 0.1); g.lineCap = 'round';
    const L = c * 2.2, o = g.lineWidth / 2;
    [[0, 0, 1, 1], [px, 0, -1, 1], [0, px, 1, -1], [px, px, -1, -1]].forEach((q) => { g.beginPath(); g.moveTo(q[0] + q[2] * o, q[1] + q[3] * (L + o)); g.lineTo(q[0] + q[2] * o, q[1] + q[3] * o); g.lineTo(q[0] + q[2] * (L + o), q[1] + q[3] * o); g.stroke(); });
    this.bg = cv; this.bgFor = id;
  }

  skin() { return NF_SKINS[this.skinId] || NF_SKINS.pulse; }

  /* ------------------------------------------------------------------ frame */

  renderFrameBody() {
    const g = this.ctx; if (!g) return;
    const c = this.cs || 20, px = this.bw || 440, T = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    if (!this.spr) this.buildSprites();
    if (!this.bg || this.bgFor !== this.arena.id) this.buildBackground();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, px, px);
    g.save();
    if (this.fx.shake > 0) g.translate((Math.random() - 0.5) * this.fx.shake * c * 0.12, (Math.random() - 0.5) * this.fx.shake * c * 0.12);
    g.drawImage(this.bg, 0, 0);
    this.drawTerrain(g, c, T);
    this.drawHazards(g, c, T);
    this.drawPickups(g, c, T);
    this.drawSnake(g, c, T);
    this.drawFx(g, c, T);
    g.restore();
    this.drawOverlayFx(g, c, px, T);
  }

  drawTerrain(g, c, T) {
    const N = NF_GRID, spr = this.spr;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = this.grid[nfKey(x, y)]; if (!k) continue;
      const kd = this.kind[nfKey(x, y)];
      if (kd === 5) {   // phase barrier: a humming violet field, passable only while shifted
        const a = 0.5 + 0.18 * Math.sin(T * 4 + y * 0.6);
        g.fillStyle = 'rgba(122,70,255,' + (a * 0.55) + ')'; g.fillRect(x * c, y * c, c, c);
        g.fillStyle = 'rgba(198,168,255,' + a + ')'; g.fillRect(x * c + c * 0.4, y * c, c * 0.2, c);
        continue;
      }
      const s = kd === 1 ? spr.hedge : kd === 2 ? spr.crystal : kd === 3 ? spr.ring : spr.block;
      if (s) g.drawImage(s, x * c, y * c, c, c);
    }
    // crystals growing or dissolving
    for (const cr of this.crystals) {
      if (cr.state === 'solid') continue;
      const grow = cr.state === 'grow', a = grow ? (0.35 + 0.35 * Math.abs(Math.sin(T * 9))) : Math.max(0, cr.t / 900) * 0.6;
      g.save(); g.globalAlpha = a; g.drawImage(spr.crystal, cr.x * c, cr.y * c, c, c); g.restore();
      if (grow) { g.strokeStyle = 'rgba(159,216,255,0.8)'; g.lineWidth = Math.max(1, c * 0.05); g.setLineDash([c * 0.15, c * 0.12]); g.strokeRect(cr.x * c + 1, cr.y * c + 1, c - 2, c - 2); g.setLineDash([]); }
    }
    // the frontier closing in: flashing edge stripes before it turns solid
    const cl = this.closing;
    if (cl && cl.state === 'warn') {
      const a = 0.25 + 0.3 * Math.abs(Math.sin(T * 8)); g.fillStyle = 'rgba(255,90,40,' + a + ')';
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (this.ringOf(x, y) === cl.ring && !this.grid[nfKey(x, y)]) g.fillRect(x * c, y * c, c, c);
    }
  }

  drawHazards(g, c, T) {
    for (const v of this.vents) {
      const cx = (v.x + 0.5) * c, cy = (v.y + 0.5) * c;
      g.fillStyle = '#140805'; g.beginPath(); g.arc(cx, cy, c * 0.42, 0, 7); g.fill();
      g.strokeStyle = v.state === 'dormant' ? 'rgba(255,120,40,0.45)' : '#ff9a3a'; g.lineWidth = c * 0.06; g.stroke();
      if (v.state === 'dormant') { g.strokeStyle = 'rgba(255,110,30,0.35)'; g.beginPath(); g.moveTo(cx - c * 0.22, cy - c * 0.1); g.lineTo(cx + c * 0.05, cy + c * 0.02); g.lineTo(cx + c * 0.22, cy + c * 0.14); g.stroke(); }
      else if (v.state === 'warn') {
        const a = 0.35 + 0.5 * Math.abs(Math.sin(T * 12));
        g.strokeStyle = 'rgba(255,200,80,' + a + ')'; g.lineWidth = c * 0.08; g.beginPath(); g.arc(cx, cy, c * 0.55 + Math.sin(T * 12) * c * 0.05, 0, 7); g.stroke();
        this.halo(g, cx, cy, c * 0.9, '#ff7a1f', a * 0.5);
      } else {
        this.halo(g, cx, cy, c * 1.15, '#ff5a1a', 0.7);
        const gr = g.createRadialGradient(cx, cy, 0, cx, cy, c * 0.5); gr.addColorStop(0, '#fff2a0'); gr.addColorStop(0.5, '#ff8a1f'); gr.addColorStop(1, '#d1280a');
        g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, c * 0.5, 0, 7); g.fill();
      }
    }
    for (const d of this.drones) {
      const t = (this.state === 'PLAYING' && this.stepMs() > 0) ? Math.min(1, Math.max(0, this.acc / this.stepMs())) : 1;
      const moved = d.n % d.every === 0 && (d.px !== d.x || d.py !== d.y);
      const x = (moved ? nfLerp(d.px, d.x, t) : d.x) + 0.5, y = (moved ? nfLerp(d.py, d.y, t) : d.y) + 0.5, cx = x * c, cy = y * c;
      this.halo(g, cx, cy, c * 1.1, '#ff3a3a', 0.35);
      g.save(); g.translate(cx, cy); g.rotate(T * 3);
      g.strokeStyle = '#ff6a6a'; g.lineWidth = c * 0.06; g.beginPath(); g.arc(0, 0, c * 0.42, 0.2, Math.PI * 0.8); g.stroke(); g.beginPath(); g.arc(0, 0, c * 0.42, Math.PI + 0.2, Math.PI * 1.8); g.stroke();
      g.restore();
      g.fillStyle = '#1b0a0c'; g.beginPath(); g.moveTo(cx, cy - c * 0.3); g.lineTo(cx + c * 0.3, cy); g.lineTo(cx, cy + c * 0.3); g.lineTo(cx - c * 0.3, cy); g.closePath(); g.fill();
      g.fillStyle = '#ff4040'; g.beginPath(); g.arc(cx, cy, c * 0.1, 0, 7); g.fill();
    }
  }

  drawPickups(g, c, T) {
    const spr = this.spr, S = spr.S;
    const put = (img, x, y, scale, alpha) => { g.save(); g.globalAlpha = alpha; g.drawImage(img, (x + 0.5) * c - S * scale / 2, (y + 0.5) * c - S * scale / 2, S * scale, S * scale); g.restore(); };
    for (const it of this.items) {
      const img = spr[it.type]; if (!img) continue;
      const low = it.ttl !== Infinity && it.ttl < 2200, blink = low ? (Math.sin(T * 16) > 0 ? 1 : 0.35) : 1;
      const pop = Math.min(1, (it.max - it.ttl) / 250 + 0.15) * (1 + 0.06 * Math.sin(T * 5 + it.x));
      put(img, it.x, it.y, pop, blink);
      if (it.ttl !== Infinity) {   // a thin countdown arc so the lifetime is readable at a glance
        g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = Math.max(1.5, c * 0.06); g.beginPath();
        g.arc((it.x + 0.5) * c, (it.y + 0.5) * c, c * 0.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, it.ttl / it.max)); g.stroke();
      }
    }
    if (this.food && this.food.x >= 0) put(spr.apple, this.food.x, this.food.y - 0.03 * Math.sin(T * 4), 1 + 0.05 * Math.sin(T * 4), 1);
  }

  drawSnake(g, c, T) {
    const n = this.snake.length, sk = this.skin();
    const a = this.state === 'PLAYING' ? Math.min(1, Math.max(0, this.acc / this.stepMs())) : 1;
    const pts = [];
    for (let i = n - 1; i >= 0; i--) {   // tail -> head
      const cu = this.snake[i], pr = this.prevSnake[Math.min(i, this.prevSnake.length - 1)] || cu;
      pts.push({ x: (nfLerp(pr.x, cu.x, a) + 0.5) * c, y: (nfLerp(pr.y, cu.y, a) + 0.5) * c });
    }
    const head = pts[pts.length - 1];
    const sh = this.shift.active, remain = sh ? Math.min((this.energy / NF_SHIFT_DRAIN) * 1000, 4500 - this.shift.ms) : 0;
    let alpha = 1; if (sh) alpha = remain < 1000 ? (Math.sin(T * 24) > 0 ? 0.85 : 0.3) : 0.55;
    const col = (t) => {                               // t: 0 at the head, 1 at the tail
      if (sk.id === 'prism') return 'hsl(' + Math.floor((T * 60 + t * 140) % 360) + ',90%,62%)';
      const A = sk.a.match(/\w\w/g).map((h) => parseInt(h, 16)), B = sk.b.match(/\w\w/g).map((h) => parseInt(h, 16));
      return 'rgb(' + A.map((v, i) => Math.round(nfLerp(v, B[i], t))).join(',') + ')';
    };
    const trace = (i0, i1) => { g.beginPath(); g.moveTo(pts[i0].x, pts[i0].y); for (let i = i0 + 1; i <= i1; i++) g.lineTo(pts[i].x, pts[i].y); };
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.globalAlpha = alpha;
    if (sh && !this.fx.reduced) {      // chromatic echo while phased
      g.globalAlpha = alpha * 0.4; g.strokeStyle = '#ff3df0'; g.lineWidth = c * 0.7; trace(0, pts.length - 1); g.save(); g.translate(-c * 0.07, 0); g.stroke(); g.restore();
      g.strokeStyle = '#35f2ff'; g.save(); g.translate(c * 0.07, 0); g.stroke(); g.restore(); g.globalAlpha = alpha;
    }
    // soft glow (additive), dark outline, tapered coloured body in chunks, thin highlight
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = alpha * 0.16; g.strokeStyle = col(0.2); g.lineWidth = c * 1.05; trace(0, pts.length - 1); g.stroke();
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = alpha;
    g.strokeStyle = '#04060b'; g.lineWidth = c * 0.94; trace(0, pts.length - 1); g.stroke();
    const chunks = Math.min(10, Math.max(1, pts.length - 1)), per = (pts.length - 1) / chunks;
    for (let j = 0; j < chunks; j++) {
      const i0 = Math.floor(j * per), i1 = Math.min(pts.length - 1, Math.ceil((j + 1) * per));
      const t = 1 - (j + 0.5) / chunks;         // chunk 0 is the tail
      g.strokeStyle = col(1 - t); g.lineWidth = c * (0.56 + 0.24 * t); trace(i0, i1); g.stroke();
    }
    g.globalAlpha = alpha * 0.3; g.strokeStyle = '#ffffff'; g.lineWidth = c * 0.12; g.save(); g.translate(-c * 0.07, -c * 0.07); trace(0, pts.length - 1); g.stroke(); g.restore();
    g.globalAlpha = alpha;
    // head
    const dir = this.direction, ang = Math.atan2(dir.y, dir.x);
    g.save(); g.translate(head.x, head.y); g.rotate(ang);
    const near = this.food && Math.abs(this.food.x - this.snake[0].x) + Math.abs(this.food.y - this.snake[0].y) <= 4;
    if (near && Math.sin(T * 14) > 0) { g.strokeStyle = '#ff3a6a'; g.lineWidth = c * 0.05; g.beginPath(); g.moveTo(c * 0.4, 0); g.lineTo(c * 0.62, 0); g.moveTo(c * 0.62, 0); g.lineTo(c * 0.72, -c * 0.07); g.moveTo(c * 0.62, 0); g.lineTo(c * 0.72, c * 0.07); g.stroke(); }
    g.fillStyle = '#04060b'; g.beginPath(); g.ellipse(c * 0.05, 0, c * 0.56, c * 0.5, 0, 0, 7); g.fill();
    g.fillStyle = col(0); g.beginPath(); g.ellipse(c * 0.06, 0, c * 0.49, c * 0.43, 0, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(c * 0.14, -c * 0.2, c * 0.12, 0, 7); g.arc(c * 0.14, c * 0.2, c * 0.12, 0, 7); g.fill();
    g.fillStyle = '#04060b'; g.beginPath(); g.arc(c * 0.19, -c * 0.2, c * 0.06, 0, 7); g.arc(c * 0.19, c * 0.2, c * 0.06, 0, 7); g.fill();
    g.restore();
    if (sh && this.deadlyAt(this.snake[0].x, this.snake[0].y, true)) {   // you are inside something: end the shift on a free cell!
      g.globalAlpha = 0.5 + 0.5 * Math.abs(Math.sin(T * 14)); g.strokeStyle = '#ff4a4a'; g.lineWidth = c * 0.1; g.beginPath(); g.arc(head.x, head.y, c * 0.62, 0, 7); g.stroke();
    }
    g.restore();
  }

  drawFx(g, c, T) {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const q of this.fx.p) { g.globalAlpha = Math.max(0, 1 - q.life / q.max); g.fillStyle = q.color; g.beginPath(); g.arc(q.x * c, q.y * c, q.size * c, 0, 7); g.fill(); }
    for (const r of this.fx.rings) { const k = r.t / r.max; g.globalAlpha = (1 - k) * 0.8; g.strokeStyle = r.color; g.lineWidth = c * 0.09; g.beginPath(); g.arc(r.x * c, r.y * c, k * r.size * c, 0, 7); g.stroke(); }
    g.restore();
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 ' + Math.round(c * 0.62) + 'px ui-monospace, Menlo, Consolas, monospace'; g.lineJoin = 'round';
    for (const f of this.fx.floaters) {
      const k = f.t / f.max; g.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3;
      const x = Math.max(c * 2, Math.min((NF_GRID - 2) * c, (f.x + 0.5) * c)), y = Math.max(c, (f.y + 0.5) * c);
      g.lineWidth = c * 0.16; g.strokeStyle = 'rgba(4,6,11,0.85)'; g.strokeText(f.text, x, y); g.fillStyle = f.color; g.fillText(f.text, x, y);
    }
    g.restore();
  }

  drawOverlayFx(g, c, px, T) {
    if (this.shift.active) {   // violet vignette while phased
      const gr = g.createRadialGradient(px / 2, px / 2, px * 0.3, px / 2, px / 2, px * 0.75);
      gr.addColorStop(0, 'rgba(120,70,255,0)'); gr.addColorStop(1, 'rgba(120,70,255,' + (0.28 + 0.06 * Math.sin(T * 6)) + ')');
      g.fillStyle = gr; g.fillRect(0, 0, px, px);
    }
    if (this.buffs.chrono > 0) { g.fillStyle = 'rgba(93,168,255,0.07)'; g.fillRect(0, 0, px, px); }
    if (this.fx.flash > 0) { g.save(); g.globalAlpha = this.fx.flash; g.fillStyle = this.fx.flashColor; g.fillRect(0, 0, px, px); g.restore(); }
  }

  /* ============================================================================
     INTERFACE: menus, HUD, panels, input wiring
     ============================================================================ */

  /** A graphics problem must never stop the game logic, so drawing is isolated. */
  renderSafe() { try { this.renderFrameBody(); } catch (e) { this.renderError = e; } }

  static icon(name) {
    const P = {
      music: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
      pause: '<path d="M8 5v14M16 5v14"/>',
      restart: '<path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5"/>',
      lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
      bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'
    };
    return '<svg class="nf-ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (P[name] || '') + '</svg>';
  }

  static legend(type) {
    const S = {
      apple: '<circle cx="12" cy="13" r="7" fill="#ff3355"/><path d="M12 6c1-3 4-3 5-2-1 2-3 3-5 2z" fill="#4dff8f"/>',
      orb: '<circle cx="12" cy="12" r="8" fill="none" stroke="#7df2ff" stroke-width="2"/><circle cx="12" cy="12" r="4.5" fill="#bff8ff"/>',
      star: '<path d="M12 2l2.9 6.3 6.9.7-5.1 4.6 1.5 6.8L12 17l-6.2 3.4 1.5-6.8L2.2 9l6.9-.7z" fill="#ffc531"/>',
      chrono: '<path d="M12 2l8.5 5v10L12 22l-8.5-5V7z" fill="#0b0f1e" stroke="#5da8ff" stroke-width="2"/><path d="M8.5 7h7l-3.5 5 3.5 5h-7l3.5-5z" fill="#cfe4ff"/>',
      surge: '<path d="M12 2l8.5 5v10L12 22l-8.5-5V7z" fill="#0b0f1e" stroke="#ffb020" stroke-width="2"/><path d="M13 6l-4.5 7h3l-1 5 5-8h-3z" fill="#ffe08a"/>',
      shed: '<path d="M12 2l8.5 5v10L12 22l-8.5-5V7z" fill="#0b0f1e" stroke="#c6a8ff" stroke-width="2"/><path d="M8 16l8-8M8 8l8 8" stroke="#efe4ff" stroke-width="2" stroke-linecap="round"/>'
    };
    return '<svg class="nf-leg" width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">' + S[type] + '</svg>';
  }

  init() {
    const arena = this.arenaId;
    this.container.innerHTML = `
      <div class="game-wrapper snake-arcade nf-root" data-arena="${arena}" data-state="menu" data-shift="off" data-ready="0" data-mode="${this.mode}">
        <div class="nf-hud">
          <div class="nf-stats">
            <div class="nf-stat nf-stat-score"><span class="lbl">SCORE</span><span class="nf-valrow"><span id="snake-score" class="val">0</span><span id="snake-mult" class="nf-mult" hidden>x2</span></span></div>
            <div class="nf-stat"><span class="lbl">BEST</span><span id="snake-high-score" class="val">${this.highScore}</span></div>
            <div class="nf-stat"><span class="lbl">LENGTH</span><span id="snake-length" class="val">3</span></div>
          </div>
          <div class="nf-btns">
            <button id="snake-btn-music" class="nf-ibtn" type="button" title="Music (M)" aria-label="Music" aria-pressed="false">${NeonSnakeGame.icon('music')}</button>
            <button id="snake-btn-pause" class="nf-ibtn" type="button" title="Pause Game (P)" aria-label="Pause">${NeonSnakeGame.icon('pause')}</button>
            <button id="snake-btn-restart" class="nf-ibtn" type="button" title="Restart Game" aria-label="Restart">${NeonSnakeGame.icon('restart')}</button>
          </div>
          <div class="nf-meter" id="snake-energy" title="Energy Shift: press Space / Shift / E">
            <span class="nf-meter-lbl">${NeonSnakeGame.icon('bolt')}ENERGY</span>
            <div class="nf-bar" role="progressbar" aria-label="Energy" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="snake-energy-fill"></i><b class="nf-tick"></b></div>
            <span id="snake-energy-val" class="nf-meter-val">0</span>
          </div>
          <div class="nf-objective"><span id="snake-objective" class="nf-obj-text"></span><span id="snake-timer" class="nf-timer"></span></div>
        </div>
        <div class="canvas-container nf-stage">
          <canvas id="snake-canvas" width="${this.width}" height="${this.height}" role="img" aria-label="Snake: Neon Frontier game board"></canvas>
          <div id="snake-overlay" class="game-overlay nf-overlay">
            <div id="nf-panel" class="nf-panel"></div>
            <div class="nf-dock"><button id="snake-btn-play" class="arcade-btn-primary nf-play" type="button">PLAY</button></div>
          </div>
        </div>
        <div class="nf-controls">
          <div class="virtual-dpad nf-dpad">
            <button class="dpad-btn up" data-dir="up" type="button" aria-label="Up">&#9650;</button>
            <div class="dpad-mid">
              <button class="dpad-btn left" data-dir="left" type="button" aria-label="Left">&#9664;</button>
              <button class="dpad-btn down" data-dir="down" type="button" aria-label="Down">&#9660;</button>
              <button class="dpad-btn right" data-dir="right" type="button" aria-label="Right">&#9654;</button>
            </div>
          </div>
          <button id="snake-btn-shift" class="nf-shift" type="button" aria-label="Energy Shift"><span class="nf-shift-name">SHIFT</span><span class="nf-shift-sub" id="snake-shift-sub">NEED 30</span></button>
        </div>
      </div>
    `;
    const q = (s) => this.container.querySelector(s);
    this.root = q('.nf-root');
    this.canvas = q('#snake-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.scoreEl = q('#snake-score'); this.highScoreEl = q('#snake-high-score'); this.lengthEl = q('#snake-length');
    this.multEl = q('#snake-mult'); this.energyFill = q('#snake-energy-fill'); this.energyVal = q('#snake-energy-val'); this.energyBox = q('#snake-energy');
    this.objEl = q('#snake-objective'); this.timerEl = q('#snake-timer'); this.shiftSub = q('#snake-shift-sub');
    this.overlay = q('#snake-overlay'); this.panelEl = q('#nf-panel');
    this.btnPlay = q('#snake-btn-play'); this.btnPause = q('#snake-btn-pause'); this.btnRestart = q('#snake-btn-restart');
    this.btnMusic = q('#snake-btn-music'); this.btnShift = q('#snake-btn-shift');

    let reduced = false, low = false;
    try { reduced = !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { /* default */ }
    try { low = (typeof navigator !== 'undefined') && ((navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) || (navigator.deviceMemory && navigator.deviceMemory <= 2)); } catch (e) { /* default */ }
    this.lowEnd = !!low; this.fx.setQuality(reduced, low);

    this.btnPlay.addEventListener('click', () => {
      this.audio.click();
      // While paused this button is labelled RESUME: continue the run instead of restarting it.
      if (this.state === 'PAUSED') { this.resume(); return; }
      if (this.state === 'GAMEOVER' && this.result && this.result.kind === 'victory' && this.mode === 'challenge' && this.levelNo < NF_CHALLENGES.length) this.levelNo++;
      this.start();
    });
    this.btnPause.addEventListener('click', () => {
      if (this.state === 'PLAYING') this.pause();
      else if (this.state === 'PAUSED') this.resume();
    });
    this.btnRestart.addEventListener('click', () => { this.audio.click(); this.restart(); });
    this.btnMusic.addEventListener('click', () => { this.audio.click(); this.toggleMusic(); });
    this.btnShift.addEventListener('pointerdown', (e) => { if (e.preventDefault) e.preventDefault(); this.toggleShift(); });
    if (this.overlay.addEventListener) this.overlay.addEventListener('click', (e) => this.onPanelClick(e));

    // Virtual D-pad (pointerdown covers touch and mouse; preventDefault keeps focus on the page)
    if (typeof this.container.querySelectorAll === 'function') {
      this.container.querySelectorAll('.dpad-btn').forEach((btn) => {
        btn.addEventListener('pointerdown', (e) => { if (e.preventDefault) e.preventDefault(); this.handleDirectionInput(btn.getAttribute('data-dir')); });
      });
    }
    // Touch swipe on the board
    this.canvas.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length > 0) { e.preventDefault(); this.touchStartPos = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }
    }, { passive: false });
    this.canvas.addEventListener('touchmove', (e) => {
      if (!this.touchStartPos || !e.touches || e.touches.length === 0) return;
      e.preventDefault();
      const dx = e.touches[0].clientX - this.touchStartPos.x, dy = e.touches[0].clientY - this.touchStartPos.y;
      if (Math.hypot(dx, dy) > 22) {
        if (Math.abs(dx) > Math.abs(dy)) this.handleDirectionInput(dx > 0 ? 'right' : 'left'); else this.handleDirectionInput(dy > 0 ? 'down' : 'up');
        this.touchStartPos = { x: e.touches[0].clientX, y: e.touches[0].clientY };   // keep steering within one long swipe
      }
    }, { passive: false });

    window.addEventListener('keydown', this.keyHandler);
    this.onResize = () => { this.applySide(); this.resizeCanvas(); };
    window.addEventListener('resize', this.onResize);
    if (this.container.addEventListener) {
      this.onLayout = (e) => { this.applySide(e && e.detail); this.resizeCanvas(); };
      this.container.addEventListener('gd:layout', this.onLayout);
    }
    if (typeof ResizeObserver !== 'undefined' && this.canvas && this.canvas.nodeType === 1) { this.ro = new ResizeObserver(() => this.resizeCanvas()); this.ro.observe(this.canvas); }

    this.state = 'START'; this.panel = 'home';
    this.resetState();
    this.applySide();
    this.syncMusicButton();
    this.showPanel('home');
    this.resizeCanvas();
    this.render();
  }

  render() { this.renderSafe(); }

  /**
   * Landscape on a short screen (a phone) or in fullscreen: board on the left, HUD and controls on the
   * right, so the board can use the whole screen height instead of being shrunk to fit a tall layout.
   */
  applySide(info) {
    if (!this.root || typeof window === 'undefined') return;
    const fs = info ? info.mode !== 'standard' : !!(typeof document !== 'undefined' && document.fullscreenElement);
    const w = window.innerWidth || 0, h = window.innerHeight || 0;
    const side = w > h * 1.15 && (fs || h <= 520);
    if (this.side === side) return;
    this.side = side; nfCls(this.root, 'nf-side', side);
  }

  syncMusicButton() {
    if (!this.btnMusic) return;
    nfAttr(this.btnMusic, 'aria-pressed', this.audio.musicOn ? 'true' : 'false');
    nfCls(this.btnMusic, 'on', !!this.audio.musicOn);
    nfAttr(this.btnMusic, 'title', this.audio.musicOn ? 'Music on (M)' : 'Music off (M)');
  }

  flashEnergyDenied() {
    if (!this.energyBox) return;
    nfCls(this.energyBox, 'deny', true);
    setTimeout(() => nfCls(this.energyBox, 'deny', false), 380);
  }

  /* ----------------------------------------------------------------- HUD */

  setText(el, v) { if (el && el.__v !== v) { el.__v = v; el.textContent = v; } }

  updateHUD() {
    if (!this.scoreEl) return;
    this.setText(this.scoreEl, String(this.score));
    this.setText(this.highScoreEl, String(this.highScore));
    this.setText(this.lengthEl, String(this.snake.length));
    this.updateHUDFast();
  }

  /** Cheap per-frame readouts (energy, combo, timers). Only touches the DOM when a value changes. */
  updateHUDFast() {
    if (!this.root) return;
    const e = Math.max(0, Math.min(100, this.energy)), pct = Math.round(e);
    if (this.energyFill && this.energyFill.__p !== pct) {
      this.energyFill.__p = pct; this.energyFill.style.width = pct + '%';
      this.setText(this.energyVal, String(pct));
      nfAttr(this.energyBox && this.energyBox.querySelector && this.energyBox.querySelector('.nf-bar'), 'aria-valuenow', String(pct));
    }
    const ready = !this.shift.active && this.shift.cd <= 0 && this.energy >= NF_SHIFT_MIN;
    const attr = (k, v) => { if (this.root.__a && this.root.__a[k] === v) return; (this.root.__a = this.root.__a || {})[k] = v; nfAttr(this.root, k, v); };
    attr('data-shift', this.shift.active ? 'on' : 'off');
    attr('data-ready', ready ? '1' : '0');
    attr('data-state', this.state === 'PLAYING' ? 'play' : (['home', 'how', 'career'].indexOf(this.panel) >= 0 ? 'menu' : 'overlay'));
    const sub = this.shift.active ? 'ACTIVE' : this.shift.cd > 0 ? 'COOLING' : (this.energy >= NF_SHIFT_MIN ? 'READY' : 'NEED ' + NF_SHIFT_MIN);
    this.setText(this.shiftSub, sub);
    // combo chip
    const m = this.multiplier(), showMult = this.chain >= 1 && this.comboLeft > 0 && m > 1;
    if (this.multEl) {
      const txt = 'x' + m + (this.buffs.surge > 0 ? ' x2' : '');
      this.setText(this.multEl, txt);
      if (this.multEl.__s !== showMult) { this.multEl.__s = showMult; this.multEl.hidden = !showMult; if (showMult) { if (typeof this.multEl.removeAttribute === 'function') this.multEl.removeAttribute('hidden'); } else nfAttr(this.multEl, 'hidden', ''); }
    }
    const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    let t = '';
    if (this.mode === 'timeattack') t = fmt(this.timeLeft);
    else if (this.mode === 'survival') t = 'Next wave ' + Math.ceil(this.waveLeft / 1000) + 's';
    else if (this.mode === 'challenge') t = fmt(this.clock) + ' / par ' + fmt(this.level().par * 1000);
    else t = fmt(this.clock);
    this.setText(this.timerEl, this.state === 'START' ? '' : t);
    let obj = this.objectiveText();
    if (this.buffs.chrono > 0) obj += '  SLOW-MO ' + Math.ceil(this.buffs.chrono / 1000) + 's';
    if (this.buffs.surge > 0) obj += '  x2 ' + Math.ceil(this.buffs.surge / 1000) + 's';
    this.setText(this.objEl, obj);
    if (this.timerEl && this.mode === 'timeattack') { const low = this.timeLeft < 10000; if (this.timerEl.__l !== low) { this.timerEl.__l = low; nfCls(this.timerEl, 'low', low); } }
  }

  /* -------------------------------------------------------------- panels */

  showPanel(name) {
    if (!this.overlay) return;
    this.panel = name;
    nfAttr(this.root, 'data-panel', name || 'none');
    if (!name) { this.overlay.classList.add('hidden'); this.updateHUDFast(); return; }
    this.overlay.classList.remove('hidden');
    this.panelEl.innerHTML = this.panelHtml(name);
    const label = { home: this.mode === 'challenge' ? 'START LEVEL ' + this.levelNo : 'PLAY', pause: 'RESUME', result: this.resultPlayLabel(), how: null, career: null };
    if (label[name]) this.btnPlay.innerHTML = label[name]; 
    nfAttr(this.btnPlay.parentNode, 'data-hidden', label[name] ? '0' : '1');
    this.updateHUDFast();
  }

  resultPlayLabel() {
    const r = this.result; if (!r) return 'PLAY AGAIN';
    if (r.mode === 'challenge') return r.kind === 'victory' ? (this.levelNo < NF_CHALLENGES.length ? 'NEXT LEVEL' : 'PLAY AGAIN') : 'RETRY LEVEL';
    return 'PLAY AGAIN';
  }

  onPanelClick(e) {
    const b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!b || b.disabled) return;
    const act = b.getAttribute('data-act'), v = b.getAttribute('data-v');
    this.audio.click();
    if (act === 'mode' && NF_MODES[v]) { this.mode = v; this.syncAndRefresh(); }
    else if (act === 'arena' && this.store.arenaUnlocked(v)) { this.arenaId = v; this.syncAndRefresh(); }
    else if (act === 'diff' && NF_DIFFICULTY[v]) { this.difficulty = v; this.syncAndRefresh(); }
    else if (act === 'level' && this.store.levelUnlocked(+v)) { this.levelNo = +v; this.syncAndRefresh(); }
    else if (act === 'skin' && this.store.skinUnlocked(v)) { this.skinId = v; this.readSettings(); this.store.save(); this.showPanel('career'); }
    else if (act === 'how') this.showPanel('how');
    else if (act === 'career') this.showPanel('career');
    else if (act === 'home') this.showPanel('home');
    else if (act === 'restart') this.restart();
    else if (act === 'quit') this.quitToMenu();
    else if (act === 'menu') { this.state = 'START'; this.quitToMenu(); }
  }

  syncAndRefresh() {
    this.readSettings(); this.store.save();
    this.resetState();
    nfAttr(this.root, 'data-arena', this.activeArena);
    nfAttr(this.root, 'data-mode', this.mode);
    this.bg = null;
    this.showPanel('home');
    this.render();
  }

  panelHtml(name) {
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const D = this.store.data, rank = this.store.rank;
    const seg = (act, items, cur) => '<div class="nf-seg" role="group">' + items.map((it) => `<button type="button" class="nf-seg-b" data-act="${act}" data-v="${it.id}" aria-pressed="${it.id === cur}">${esc(it.name)}</button>`).join('') + '</div>';

    if (name === 'home') {
      let body;
      if (this.mode === 'challenge') {
        body = '<div class="nf-sect"><span class="nf-sect-lbl">Levels</span><div class="nf-levels">' + NF_CHALLENGES.map((lv) => {
          const ok = this.store.levelUnlocked(lv.id), st = (D.challenge[lv.id] || {}).stars || 0;
          return `<button type="button" class="nf-level" data-act="level" data-v="${lv.id}" aria-pressed="${lv.id === this.levelNo}" ${ok ? '' : 'disabled'} title="${ok ? esc(lv.name) : 'Clear the previous level first'}"><b>${ok ? lv.id : NeonSnakeGame.icon('lock')}</b><span>${esc(lv.name)}</span><i aria-label="${st} of 3 stars">${'\u2605'.repeat(st)}${'\u2606'.repeat(3 - st)}</i></button>`;
        }).join('') + '</div></div>' + `<p class="nf-hint"><b>${esc(this.level().name)}</b> &middot; ${esc(NF_ARENAS[this.level().arena].name)}. ${esc(this.level().hint)}</p>`;
      } else {
        body = '<div class="nf-sect"><span class="nf-sect-lbl">Arena</span><div class="nf-arenas">' + Object.values(NF_ARENAS).map((a) => {
          const ok = this.store.arenaUnlocked(a.id);
          return `<button type="button" class="nf-arena" data-act="arena" data-v="${a.id}" data-arena="${a.id}" aria-pressed="${a.id === this.arenaId}" ${ok ? '' : 'disabled'} title="${ok ? esc(a.blurb) : 'Unlocks at rank ' + a.rank}"><span class="nf-arena-sw"></span><span class="nf-arena-name">${esc(a.name)}</span><span class="nf-arena-sub">${ok ? esc(a.blurb) : 'Unlocks at rank ' + a.rank}</span>${ok ? '' : NeonSnakeGame.icon('lock')}</button>`;
        }).join('') + '</div></div>' +
        '<div class="nf-sect"><span class="nf-sect-lbl">Difficulty</span>' + seg('diff', Object.values(NF_DIFFICULTY), this.difficulty) + '</div>';
      }
      const best = this.mode === 'challenge' ? 0 : (D.bests[this.mode + '|' + this.arenaId + '|' + this.difficulty] || 0);
      return `<div class="nf-home">
        <p class="nf-kicker">Snake:</p>
        <h2 id="snake-overlay-title" class="nf-wordmark">Neon Frontier</h2>
        <div class="nf-sect nf-sect-modes">${seg('mode', Object.values(NF_MODES), this.mode)}</div>
        <p id="snake-overlay-desc" class="nf-blurb">${esc(NF_MODES[this.mode].blurb)}${best ? ' <span class="nf-bestline">Your best here: ' + best.toLocaleString('en-US') + '</span>' : ''}</p>
        ${body}
        <div class="nf-links"><button type="button" data-act="how">How to play</button><button type="button" data-act="career">Career &middot; Rank ${rank}</button></div>
      </div>`;
    }

    if (name === 'how') {
      return `<div class="nf-sub">
        <h3 class="nf-h">How to play</h3>
        <p class="nf-p"><b>Steer</b> with the arrow keys or WASD, swipe on the board, or use the on-screen pad. <b>Pause</b> with P or Esc. <b>Music</b> with M.</p>
        <div class="nf-legend">
          <div>${NeonSnakeGame.legend('apple')}<span><b>Apple</b> Grow and score. Chain pickups within 3.5s to raise your multiplier.</span></div>
          <div>${NeonSnakeGame.legend('orb')}<span><b>Energy orb</b> +30 energy for Energy Shift.</span></div>
          <div>${NeonSnakeGame.legend('star')}<span><b>Golden star</b> Big bonus, but it fades fast.</span></div>
          <div>${NeonSnakeGame.legend('chrono')}<span><b>Slow-mo</b> Time runs 40% slower for 6 seconds.</span></div>
          <div>${NeonSnakeGame.legend('surge')}<span><b>Surge</b> Double points for 8 seconds.</span></div>
          <div>${NeonSnakeGame.legend('shed')}<span><b>Shed</b> Trims up to 3 tail segments.</span></div>
        </div>
        <p class="nf-p"><b>Energy Shift</b> (Space, Shift, E or the SHIFT button) needs ${NF_SHIFT_MIN} energy and drains it while active. Shifted, you slip through hazards, obstacles and your own tail. But you cannot collect anything, the outer wall stays solid, and ending the shift <em>inside</em> something is a crash. Your head glows red when you are inside something.</p>
        <button type="button" class="nf-back" data-act="home">Back</button>
      </div>`;
    }

    if (name === 'career') {
      const xp = D.xp, cur = NF_XP_FOR(rank), nxt = NF_XP_FOR(rank + 1), pct = rank >= 12 ? 100 : Math.round(((xp - cur) / (nxt - cur)) * 100);
      const skins = Object.values(NF_SKINS).map((s) => { const ok = this.store.skinUnlocked(s.id); return `<button type="button" class="nf-skin" data-act="skin" data-v="${s.id}" aria-pressed="${s.id === this.skinId}" ${ok ? '' : 'disabled'} title="${ok ? '' : esc(s.how)}"><i style="background:linear-gradient(90deg,${s.a},${s.b})"></i><span>${esc(s.name)}</span>${ok ? '' : '<em>' + esc(s.how) + '</em>'}</button>`; }).join('');
      const ach = NF_ACHIEVEMENTS.map((a) => { const got = !!D.ach[a.id], pr = a.prog ? a.prog(D.stats) : null; return `<li class="${got ? 'got' : ''}"><b>${esc(a.name)}</b><span>${esc(a.desc)}${!got && pr ? ' (' + Math.min(pr[0], pr[1]) + '/' + pr[1] + ')' : ''}</span></li>`; }).join('');
      const bests = Object.keys(D.bests).filter((k) => D.bests[k] > 0 && k.indexOf('challenge|') !== 0).sort((a, b) => D.bests[b] - D.bests[a]).slice(0, 5).map((k) => { const p = k.split('|'); return `<li><span>${esc((NF_MODES[p[0]] || {}).name || p[0])} &middot; ${esc((NF_ARENAS[p[1]] || {}).name || p[1])} &middot; ${esc((NF_DIFFICULTY[p[2]] || {}).name || '')}</span><b>${D.bests[k].toLocaleString('en-US')}</b></li>`; }).join('');
      return `<div class="nf-sub">
        <h3 class="nf-h">Career</h3>
        <div class="nf-rank"><b>Rank ${rank}</b><div class="nf-xp"><i style="width:${pct}%"></i></div><span>${xp} XP${rank < 12 ? ' &middot; ' + (nxt - xp) + ' to rank ' + (rank + 1) : ''}</span></div>
        <div class="nf-sect"><span class="nf-sect-lbl">Snake skins</span><div class="nf-skins">${skins}</div></div>
        <div class="nf-sect"><span class="nf-sect-lbl">Achievements ${Object.keys(D.ach).length}/${NF_ACHIEVEMENTS.length}</span><ul class="nf-ach">${ach}</ul></div>
        ${bests ? '<div class="nf-sect"><span class="nf-sect-lbl">Best scores</span><ul class="nf-bests">' + bests + '</ul></div>' : ''}
        <button type="button" class="nf-back" data-act="home">Back</button>
      </div>`;
    }

    if (name === 'pause') {
      const lv = this.level();
      return `<div class="nf-pause">
        <p class="nf-kicker">${esc(NF_MODES[this.mode].name)} &middot; ${esc(lv ? lv.name : this.arena.name)}${lv ? '' : ' &middot; ' + esc(this.diff().name)}</p>
        <h2 id="snake-overlay-title" class="nf-title">Paused</h2>
        <p class="nf-p">Score ${this.score.toLocaleString('en-US')} &middot; Length ${this.snake.length} &middot; Energy ${Math.round(this.energy)}</p>
        <div class="nf-links"><button type="button" data-act="restart">Restart</button><button type="button" data-act="quit">Quit to menu</button></div>
      </div>`;
    }

    if (name === 'result') {
      const r = this.result || {};
      const title = { crash: 'Game over', timeup: "Time's up", victory: r.mode === 'challenge' ? 'Level cleared' : 'Victory' }[r.kind] || 'Game over';
      const rows = [['Apples', r.bd.apples], ['Golden stars', r.bd.stars], ['Energy orbs', r.bd.orbs], ['Phase runs', r.bd.phase], ['Objectives', r.bd.objectives], ['Combo & surge bonus', r.bd.multiplier]].filter((x) => x[1] > 0)
        .map((x) => `<li><span>${x[0]}</span><b>${x[1].toLocaleString('en-US')}</b></li>`).join('');
      const rb = r.rankBefore || 1, ra = r.rankAfter || rb;
      const chips = [['Length', r.length], ['Time', Math.floor(r.seconds / 60) + ':' + String(r.seconds % 60).padStart(2, '0')], ['Top combo', 'x' + r.maxMult]];
      if (r.mode === 'survival') chips.push(['Wave', Math.min(r.wave, NF_WAVE_WIN)]); else if (r.mode === 'timeattack') chips.push(['Objectives', r.goals + '/' + NF_TA_GOALS]);
      const stars = r.mode === 'challenge' && r.kind === 'victory' ? `<p class="nf-stars" aria-label="${r.stars} of 3 stars">${'\u2605'.repeat(r.stars)}${'\u2606'.repeat(3 - r.stars)}</p>` : '';
      return `<div class="nf-result" data-kind="${r.kind}">
        <p class="nf-kicker">${esc(NF_MODES[r.mode].name)} &middot; ${esc(NF_ARENAS[r.arena].name)}</p>
        <h2 id="snake-overlay-title" class="nf-title">${title}</h2>
        <p id="snake-overlay-desc" class="nf-reason">${esc(r.reason || '')}</p>
        ${stars}
        <div class="nf-total"><span>Score</span><b>${(r.score || 0).toLocaleString('en-US')}</b>${r.newBest ? '<em>New best</em>' : ''}</div>
        ${rows ? '<ul class="nf-break">' + rows + '</ul>' : ''}
        <div id="snake-overlay-stats" class="nf-chips">${chips.map((c) => `<div><span>${c[0]}</span><b>${c[1]}</b></div>`).join('')}</div>
        <div class="nf-prog"><span>+${r.xp || 0} XP</span>${ra > rb ? '<b class="nf-rankup">Rank up! Rank ' + ra + '</b>' : '<span>Rank ' + ra + '</span>'}</div>
        ${(r.unlocked && r.unlocked.length) ? '<ul class="nf-unlocks">' + r.unlocked.map((u) => '<li>Unlocked &middot; ' + esc(u) + '</li>').join('') + '</ul>' : ''}
        ${(r.achievements && r.achievements.length) ? '<ul class="nf-unlocks">' + r.achievements.map((a) => '<li>Achievement &middot; ' + esc(a.name) + ' (+' + a.xp + ' XP)</li>').join('') + '</ul>' : ''}
        <div class="nf-links"><button type="button" data-act="menu">Menu</button></div>
      </div>`;
    }
    return '';
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { NeonSnakeGame, NFStore, NFAudio, NFEffects, NF_MODES, NF_ARENAS, NF_DIFFICULTY, NF_SKINS, NF_ACHIEVEMENTS, NF_CHALLENGES, nfRankForXp, NF_XP_FOR, NF_KEY, NF_LEGACY_BEST_KEY };
}
