/**
 * Memory Match: Memory Dimension
 *
 * Twelve original SVG "dimensional artifact" glyphs, three levels, 3D flip cards.
 *
 * Rules (unchanged from the original): flip two cards per move; a pair stays face up, a mismatch
 * flips back. The new bits: levels, a clock that starts on the first flip, pause, records.
 *
 * Storage:
 *   arcade_memory_best  fewest moves on Medium (the original 8-pair board). Unchanged meaning,
 *                       the portal reads it ("999" or missing = no record).
 *   arcade_memory_v2    { v:1, best:{easy|medium|hard:{moves,time}}, games, completed, ach:{} }
 */
const MD_KIT = (typeof module !== 'undefined' && module.exports) ? require('./puzzle-kit.js') : window.PuzzleKit;

function mdSpiral() {
  let d = '';
  for (let i = 0; i <= 44; i++) {
    const t = i / 44 * Math.PI * 4.2, r = 1.5 + t * 1.65;
    d += (i ? 'L' : 'M') + (24 + Math.cos(t) * r).toFixed(1) + ' ' + (24 + Math.sin(t) * r).toFixed(1);
  }
  return d;
}

const MD_GLYPHS = [
  { id: 'prism', name: 'Prism', color: '#5ee7ff', svg: '<path d="M24 5 43 39H5Z"/><path d="M24 17 33 33H15Z" fill="currentColor" fill-opacity=".25"/>' },
  { id: 'orbit', name: 'Orbit', color: '#b79bff', svg: '<ellipse cx="24" cy="24" rx="19" ry="8" transform="rotate(-32 24 24)"/><circle cx="24" cy="24" r="5.5" fill="currentColor"/><circle cx="38" cy="14" r="2.6" fill="currentColor"/>' },
  { id: 'helix', name: 'Helix', color: '#5ef0b0', svg: '<path d="M14 5c0 10 20 10 20 19s-20 9-20 19"/><path d="M34 5c0 10-20 10-20 19s20 9 20 19"/><path d="M17 12h14M17 36h14M15 24h18" opacity=".6"/>' },
  { id: 'monolith', name: 'Monolith', color: '#ffc15e', svg: '<rect x="14" y="4" width="20" height="40" rx="3"/><path d="M14 18h20" opacity=".6"/><circle cx="24" cy="11" r="2.3" fill="currentColor"/><path d="M24 24v14" />' },
  { id: 'nova', name: 'Nova', color: '#ffe27a', svg: '<path d="M24 3 28.5 19.5 45 24 28.5 28.5 24 45 19.5 28.5 3 24 19.5 19.5Z" fill="currentColor" fill-opacity=".2"/><circle cx="24" cy="24" r="3.4" fill="currentColor"/>' },
  { id: 'lattice', name: 'Lattice', color: '#6b9bff', svg: '<path d="M24 4 41 14v20L24 44 7 34V14Z"/><path d="M24 4v40M7 14l34 20M41 14 7 34" opacity=".55"/>' },
  { id: 'rift', name: 'Rift', color: '#ff6fd8', svg: '<path d="M24 3 45 24 24 45 3 24Z"/><path d="M27 11 18 25h9l-4 12" fill="none"/>' },
  { id: 'shard', name: 'Shard', color: '#a9e6ff', svg: '<path d="M24 3 37 16 31 45H17L11 16Z" fill="currentColor" fill-opacity=".14"/><path d="M11 16l13 6 13-6M24 22v23" opacity=".7"/>' },
  { id: 'gate', name: 'Gate', color: '#ff8a7a', svg: '<path d="M8 45V22a16 16 0 0 1 32 0v23"/><path d="M17 45V25a7 7 0 0 1 14 0v20" fill="currentColor" fill-opacity=".18"/><path d="M4 45h40"/>' },
  { id: 'lens', name: 'Lens', color: '#c4f55e', svg: '<path d="M3 24C11 9 37 9 45 24 37 39 11 39 3 24Z"/><circle cx="24" cy="24" r="7.5"/><circle cx="24" cy="24" r="2.6" fill="currentColor"/>' },
  { id: 'spiral', name: 'Spiral', color: '#ff8fb8', svg: '<path d="' + mdSpiral() + '"/>' },
  { id: 'beacon', name: 'Beacon', color: '#ffa24d', svg: '<circle cx="24" cy="30" r="6" fill="currentColor"/><path d="M14 21a14 14 0 0 1 20 0M8 14a22 22 0 0 1 32 0"/><path d="M24 36v9M17 45h14"/>' }
];

const MD_LEVELS = {
  easy: { label: 'Easy', cols: 4, rows: 3, pairs: 6, note: '6 pairs · gentle warm-up' },
  medium: { label: 'Medium', cols: 4, rows: 4, pairs: 8, note: '8 pairs · the classic board' },
  hard: { label: 'Hard', cols: 6, rows: 4, pairs: 12, note: '12 pairs · full dimension' }
};

const MD_ACH = [
  { id: 'sharp', name: 'Sharp Recall', text: 'Finish a board within 2 moves of perfect' },
  { id: 'chain', name: 'Chain Reaction', text: 'Match 5 pairs in a row' },
  { id: 'quick', name: 'Quick Sync', text: 'Finish Medium in under 45 seconds' },
  { id: 'walker', name: 'Dimension Walker', text: 'Complete the Hard board' }
];

class MemoryMatchGame {
  /* ---------- pure helpers ---------- */
  static levels() { return MD_LEVELS; }
  static glyphs() { return MD_GLYPHS; }

  /** Fisher-Yates over a copy (never mutates the input). */
  static shuffle(arr, rng) {
    rng = rng || Math.random;
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  /** Deck of pairs*2 cards: each glyph exactly twice, shuffled. Glyph choice is random per game. */
  static makeDeck(pairs, rng) {
    const chosen = MemoryMatchGame.shuffle(MD_GLYPHS, rng).slice(0, pairs);
    const deck = [];
    chosen.forEach(g => { for (let k = 0; k < 2; k++) deck.push({ id: g.id, name: g.name, color: g.color, isFlipped: false, isMatched: false }); });
    return MemoryMatchGame.shuffle(deck, rng).map((c, i) => Object.assign(c, { uniqueId: i }));
  }

  /**
   * 1 to 3 stars. Perfect play is `pairs` moves. The thresholds reproduce the original game on the
   * 8-pair board exactly (14 moves or fewer = 3 stars, 15 to 20 = 2 stars, 21 or more = 1 star).
   */
  static rate(pairs, moves) { return moves <= Math.floor(pairs * 1.75) ? 3 : moves <= Math.floor(pairs * 2.5) ? 2 : 1; }

  constructor(container, sound) {
    this.container = container;
    this.sound = sound;
    this.sfx = new MD_KIT.Sfx(sound);
    this.storageKey = 'arcade_memory_best';
    this.recordKey = 'arcade_memory_v2';
    this.record = MD_KIT.readRecord(this.recordKey, 1, { best: { easy: { moves: null, time: null }, medium: { moves: null, time: null }, hard: { moves: null, time: null } }, games: 0, completed: 0, ach: {} });
    const legacy = MD_KIT.readInt(this.storageKey, 999);
    if (legacy < 999 && (this.record.best.medium.moves === null || legacy < this.record.best.medium.moves)) this.record.best.medium.moves = legacy;   // keep old saved record
    this.bestMoves = legacy;

    this.level = 'medium';
    this.rng = Math.random;
    this.now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    this.mismatchDelay = 800;
    this.cards = [];
    this.flippedCards = [];
    this.matchedPairs = 0;
    this.moves = 0;
    this.timer = 0;               // whole seconds, for display
    this.streak = 0; this.bestStreak = 0;
    this.isLocked = false;
    this.state = 'MENU';          // MENU | PLAYING | PAUSED | VICTORY
    this.clock = { running: false, acc: 0, t0: 0, started: false };
    this.timerInterval = null;
    this.timers = new Set();
    this.els = new Map();
    this.destroyed = false;
    this.keyHandler = this.onKey.bind(this);
    this.visHandler = () => { if (typeof document !== 'undefined' && document.hidden && this.state === 'PLAYING' && this.clock.started) this.pause(); };
  }

  get levelDef() { return MD_LEVELS[this.level]; }
  later(fn, ms) { const t = setTimeout(() => { this.timers.delete(t); if (!this.destroyed) fn(); }, ms); this.timers.add(t); return t; }

  /* ---------- DOM ---------- */
  init() {
    const I = MD_KIT.icon;
    this.container.innerHTML = `
      <div class="md-root" data-state="MENU" data-level="medium">
        <div class="md-bg" aria-hidden="true"><i class="o1"></i><i class="o2"></i></div>
        <header class="md-top">
          <div class="md-brand"><span class="md-mark" aria-hidden="true"></span><span>MEMORY DIMENSION</span></div>
          <div class="md-btns">
            <button id="mem-btn-restart" class="md-ibtn" type="button" aria-label="Restart game" title="Restart (R)">${I('restart', 18)}</button>
            <button id="mem-btn-pause" class="md-ibtn" type="button" aria-label="Pause" title="Pause (P)">${I('pause', 18)}</button>
            <button id="mem-btn-sound" class="md-ibtn" type="button"></button>
          </div>
        </header>
        <section class="md-hud" aria-label="Game stats">
          <div class="md-stat"><span>MOVES</span><b id="mem-moves">0</b></div>
          <div class="md-stat"><span>TIME</span><b id="mem-time">0:00</b></div>
          <div class="md-stat wide"><span>MATCHED <em id="mem-pairs">0 / 0</em></span><div class="md-bar"><i id="mem-bar"></i></div></div>
          <div class="md-stat"><span>BEST</span><b id="mem-best">-</b></div>
        </section>
        <div class="md-stage"><div id="memory-board" class="md-board" role="grid" aria-label="Memory cards"></div></div>
        <p class="md-sr" id="mem-live" role="status" aria-live="polite"></p>
        <div id="mem-overlay" class="md-overlay" role="dialog" aria-modal="true" aria-labelledby="mem-ov-title"></div>
      </div>`;
    const q = s => this.container.querySelector(s);
    this.root = q('.md-root'); this.boardEl = q('#memory-board'); this.overlay = q('#mem-overlay');
    this.movesEl = q('#mem-moves'); this.timeEl = q('#mem-time'); this.bestEl = q('#mem-best');
    this.pairsEl = q('#mem-pairs'); this.barEl = q('#mem-bar'); this.live = q('#mem-live');
    this.btnRestart = q('#mem-btn-restart'); this.btnPause = q('#mem-btn-pause'); this.btnSound = q('#mem-btn-sound');

    this.btnRestart.addEventListener('click', () => { this.sfx.unlock(); this.start(); });
    this.btnPause.addEventListener('click', () => { this.sfx.unlock(); if (this.state === 'PLAYING') this.pause(); else if (this.state === 'PAUSED') this.resume(); });
    this.btnSound.addEventListener('click', () => this.toggleSound());
    MD_KIT.paintSoundButton(this.btnSound, this.sound ? !!this.sound.enabled : true);
    this.unwatchSound = MD_KIT.watchSound(this.btnSound, this.sound, () => { const b = this.overlay.querySelector('[data-act="sound"]'); if (b) b.textContent = this.soundLabel(); });
    this.boardEl.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('.md-card');
      if (!b) return;
      this.sfx.unlock();
      const card = this.cards[+b.getAttribute('data-uid')];
      if (card) this.flipCard(card);
    });
    this.overlay.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-act]');
      if (b) this.onAction(b.getAttribute('data-act'), b);
    });
    window.addEventListener('keydown', this.keyHandler);
    if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', this.visHandler);

    this.buildDeck();
    this.buildBoard();
    this.updateHUD();
    this.showMenu();
  }

  toggleSound() {
    MD_KIT.toggleSharedSound(this.sound);
    MD_KIT.paintSoundButton(this.btnSound, this.sound ? !!this.sound.enabled : true);
    this.sfx.unlock(); this.sfx.tone(520, { dur: 0.08 });
    const b = this.overlay.querySelector('[data-act="sound"]'); if (b) b.textContent = this.soundLabel();
  }
  soundLabel() { return this.sound && !this.sound.enabled ? 'Sound: off' : 'Sound: on'; }

  /* ---------- input ---------- */
  onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const k = e.key;
    if (this.state === 'PLAYING') {
      const card = e.target && e.target.classList && e.target.classList.contains('md-card') ? e.target : null;
      if (card && k.indexOf('Arrow') === 0) {
        e.preventDefault();
        const { cols, rows } = this.levelDef;
        let i = +card.getAttribute('data-uid'), r = Math.floor(i / cols), c = i % cols;
        if (k === 'ArrowUp') r = (r + rows - 1) % rows; else if (k === 'ArrowDown') r = (r + 1) % rows; else if (k === 'ArrowLeft') c = (c + cols - 1) % cols; else c = (c + 1) % cols;
        this.focusCard(r * cols + c); return;
      }
      if (e.repeat) return;
      if (k === 'p' || k === 'P' || k === 'Escape') this.pause();
      else if (k === 'r' || k === 'R') this.start();
    } else if (this.state === 'PAUSED' && (k === 'p' || k === 'P' || k === 'Escape') && !e.repeat) this.resume();
  }
  focusCard(i) {
    this.els.forEach((el, uid) => { el.tabIndex = uid === i ? 0 : -1; });
    const el = this.els.get(i); if (el) { try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }

  onAction(act, el) {
    this.sfx.unlock();
    if (act !== 'sound') this.sfx.tone(480, { dur: 0.05, vol: 0.04, type: 'triangle' });
    if (act === 'level') { this.setLevel(el.getAttribute('data-level')); }
    else if (act === 'play' || act === 'again') this.start();
    else if (act === 'resume') this.resume();
    else if (act === 'restart') this.start();
    else if (act === 'menu') this.goMenu();
    else if (act === 'help') this.showHelp();
    else if (act === 'back') this.state === 'PAUSED' ? this.showPause() : this.showMenu();
    else if (act === 'sound') this.toggleSound();
  }

  setState(s) { this.state = s; if (this.root) this.root.setAttribute('data-state', s); this.syncPauseBtn(); }
  syncPauseBtn() {
    if (!this.btnPause) return;
    const paused = this.state === 'PAUSED';
    this.btnPause.innerHTML = MD_KIT.icon(paused ? 'play' : 'pause', 18);
    this.btnPause.setAttribute('aria-label', paused ? 'Resume' : 'Pause');
    this.btnPause.disabled = !(this.state === 'PLAYING' || paused);
  }

  setLevel(l) {
    if (!MD_LEVELS[l]) return;
    this.level = l;
    this.cancelAll();
    this.buildDeck(); this.buildBoard(); this.updateHUD();
    this.root.setAttribute('data-level', l);
    if (this.state === 'MENU') this.showMenu(true);
  }

  /* ---------- lifecycle ---------- */
  cancelAll() {
    clearInterval(this.timerInterval); this.timerInterval = null;
    this.timers.forEach(t => clearTimeout(t)); this.timers.clear();
  }

  /** New game at the current level. The clock starts on the first flip. */
  start() {
    this.cancelAll();
    this.timer = 0; this.moves = 0; this.matchedPairs = 0; this.flippedCards = []; this.isLocked = false; this.streak = 0; this.bestStreak = 0;
    this.clock = { running: false, acc: 0, t0: 0, started: false };
    this.record.games++; this.saveRecord();
    this.buildDeck(); this.buildBoard();
    this.setState('PLAYING');
    this.root.setAttribute('data-level', this.level);
    MD_KIT.closeDialog(this.overlay, false);
    this.updateHUD();
    MD_KIT.announce(this.live, 'New game. ' + this.levelDef.pairs + ' pairs to find.');
    this.focusCard(0);
  }
  restart() { this.start(); }

  goMenu() { this.cancelAll(); this.setState('MENU'); this.buildDeck(); this.buildBoard(); this.updateHUD(); this.showMenu(); }

  buildDeck() { this.cards = MemoryMatchGame.makeDeck(this.levelDef.pairs, this.rng); }

  buildBoard() {
    const { cols, rows } = this.levelDef;
    this.boardEl.style.setProperty('--cols', cols); this.boardEl.style.setProperty('--rows', rows);
    this.boardEl.setAttribute('data-cols', cols);
    this.boardEl.innerHTML = ''; this.els = new Map();
    this.cards.forEach(card => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'md-card'; b.setAttribute('data-uid', card.uniqueId); b.setAttribute('role', 'gridcell');
      b.style.setProperty('--i', card.uniqueId); b.style.setProperty('--c', card.color); b.tabIndex = card.uniqueId === 0 ? 0 : -1;
      const g = MD_GLYPHS.find(x => x.id === card.id);
      b.innerHTML = '<span class="md-inner"><span class="md-face md-back">' + this.backSvg() + '</span><span class="md-face md-front"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + g.svg + '</svg><em>' + g.name + '</em></span></span>';
      this.boardEl.appendChild(b);
      this.els.set(card.uniqueId, b);
      this.syncCard(card);
    });
  }

  backSvg() {
    return '<svg viewBox="0 0 60 80" aria-hidden="true"><rect x="5" y="5" width="50" height="70" rx="7" fill="none" stroke="currentColor" stroke-opacity=".35"/><path d="M30 18 46 40 30 62 14 40Z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M30 28 38 40 30 52 22 40Z" fill="currentColor" fill-opacity=".25"/><circle cx="30" cy="40" r="2.4" fill="currentColor"/></svg>';
  }

  syncCard(card) {
    const el = this.els.get(card.uniqueId); if (!el) return;
    el.classList.toggle('is-flipped', card.isFlipped || card.isMatched);
    el.classList.toggle('is-matched', card.isMatched);
    el.setAttribute('aria-label', card.isMatched ? card.name + ', matched' : card.isFlipped ? card.name + ', face up' : 'Card ' + (card.uniqueId + 1) + ' of ' + this.cards.length + ', face down');
    el.setAttribute('aria-pressed', card.isFlipped || card.isMatched ? 'true' : 'false');
  }

  /* ---------- clock ---------- */
  elapsedMs() { const c = this.clock; return c.acc + (c.running ? this.now() - c.t0 : 0); }
  startClock() {
    this.clock = { running: true, acc: 0, t0: this.now(), started: true };
    clearInterval(this.timerInterval);
    this.timerInterval = setInterval(() => this.tick(), 250);
  }
  tick() {
    if (this.state !== 'PLAYING') return;
    this.timer = Math.floor(this.elapsedMs() / 1000);
    if (this.timeEl) this.timeEl.textContent = MD_KIT.fmtTime(this.timer);
  }

  /* ---------- play ---------- */
  flipCard(card) {
    if (this.state !== 'PLAYING' || this.isLocked || !card || card.isFlipped || card.isMatched) return false;
    if (this.flippedCards.length >= 2) return false;
    if (!this.clock.started) this.startClock();
    card.isFlipped = true;
    this.flippedCards.push(card);
    this.syncCard(card);
    this.sfx.noise({ dur: 0.04, freq: 2600, vol: 0.025 });
    this.sfx.tone(620, { f2: 880, dur: 0.07, type: 'triangle', vol: 0.05 });
    if (this.flippedCards.length === 2) {
      this.moves++;
      this.isLocked = true;               // no third card until this pair is resolved
      this.updateHUD();
      this.later(() => this.checkMatch(), 420);   // let the second card finish turning first
    }
    return true;
  }

  /** Resolve the two flipped cards. A match is final at once; a mismatch flips back after a beat. */
  checkMatch() {
    const [a, b] = this.flippedCards;
    if (!a || !b) { this.isLocked = false; return; }
    this.isLocked = true;
    if (a.id === b.id) {
      a.isMatched = b.isMatched = true;
      this.matchedPairs++; this.streak++; if (this.streak > this.bestStreak) this.bestStreak = this.streak;
      this.flippedCards = [];
      this.syncCard(a); this.syncCard(b);
      this.pulseMatch(a, b);
      this.isLocked = false;
      this.updateHUD();
      MD_KIT.announce(this.live, a.name + ' matched. ' + this.matchedPairs + ' of ' + this.levelDef.pairs + '.');
      if (this.matchedPairs === this.levelDef.pairs) this.handleVictory();
    } else {
      this.streak = 0;
      this.markMiss(a, b);
      this.sfx.tone(240, { f2: 170, dur: 0.18, type: 'triangle', vol: 0.05 });
      MD_KIT.announce(this.live, 'No match.');
      this.later(() => {
        a.isFlipped = b.isFlipped = false;
        this.flippedCards = [];
        this.syncCard(a); this.syncCard(b);
        this.isLocked = false;
      }, this.mismatchDelay);
    }
  }

  pulseMatch(a, b) {
    const f = 392 * Math.pow(1.122, Math.min(this.matchedPairs, 10) * 0.5);
    this.sfx.tone(f, { dur: 0.14, type: 'sine', vol: 0.07 }); this.sfx.tone(f * 1.5, { dur: 0.22, delay: 0.09, type: 'sine', vol: 0.06 });
    [a, b].forEach(c => {
      const el = this.els.get(c.uniqueId); if (!el) return;
      const host = this.boardEl.parentNode, hb = host.getBoundingClientRect(), eb = el.getBoundingClientRect();
      MD_KIT.burst(host, eb.left - hb.left + eb.width / 2, eb.top - hb.top + eb.height / 2, { count: 6, spread: 38, colors: [c.color, '#ffffff'], duration: 520 });
    });
  }
  markMiss(a, b) { [a, b].forEach(c => { const el = this.els.get(c.uniqueId); if (el) { el.classList.add('is-miss'); this.later(() => el.classList.remove('is-miss'), 520); } }); }

  /* ---------- pause ---------- */
  pause() {
    if (this.state !== 'PLAYING') return;
    if (this.clock.running) { this.clock.acc += this.now() - this.clock.t0; this.clock.running = false; }
    clearInterval(this.timerInterval); this.timerInterval = null;
    this.setState('PAUSED');
    this.showPause();
  }
  resume() {
    if (this.state !== 'PAUSED') return;
    if (this.clock.started) { this.clock.running = true; this.clock.t0 = this.now(); this.timerInterval = setInterval(() => this.tick(), 250); }
    this.setState('PLAYING');
    MD_KIT.closeDialog(this.overlay);
  }

  /* ---------- victory + records ---------- */
  handleVictory() {
    const ms = this.elapsedMs(); this.timer = Math.floor(ms / 1000);
    this.clock.acc = ms; this.clock.running = false; clearInterval(this.timerInterval); this.timerInterval = null;
    this.setState('VICTORY');
    const pairs = this.levelDef.pairs, lv = this.level, best = this.record.best[lv];
    const res = { time: this.timer, moves: this.moves, pairs, stars: MemoryMatchGame.rate(pairs, this.moves), accuracy: Math.round(pairs / this.moves * 100), streak: this.bestStreak, newMoves: false, newTime: false, fresh: [] };
    if (best.moves === null || this.moves < best.moves) { best.moves = this.moves; res.newMoves = true; }
    if (best.time === null || this.timer < best.time) { best.time = this.timer; res.newTime = true; }
    if (lv === 'medium' && res.newMoves) { this.bestMoves = this.moves; MD_KIT.writeRaw(this.storageKey, this.moves); }
    this.record.completed++;
    const grant = id => { if (!this.record.ach[id]) { this.record.ach[id] = true; res.fresh.push(MD_ACH.find(a => a.id === id)); } };
    if (this.moves <= pairs + 2) grant('sharp');
    if (this.bestStreak >= 5) grant('chain');
    if (lv === 'medium' && this.timer < 45) grant('quick');
    if (lv === 'hard') grant('walker');
    this.saveRecord();
    this.result = res;
    this.updateHUD();
    this.sfx.seq([[523, 0.2, 0.12, 'triangle'], [659, 0.3, 0.12, 'triangle'], [784, 0.4, 0.12, 'triangle'], [1047, 0.5, 0.45, 'sine']]);
    this.later(() => { if (this.state === 'VICTORY') this.showVictory(res); }, 900);
    return res;
  }
  saveRecord() { MD_KIT.writeRecord(this.recordKey, 1, this.record); }

  /* ---------- HUD ---------- */
  updateHUD() {
    const pairs = this.levelDef.pairs;
    if (this.movesEl) this.movesEl.textContent = this.moves;
    if (this.timeEl) this.timeEl.textContent = MD_KIT.fmtTime(this.timer);
    if (this.pairsEl) this.pairsEl.textContent = this.matchedPairs + ' / ' + pairs;
    if (this.barEl) this.barEl.style.width = (this.matchedPairs / pairs * 100) + '%';
    const b = this.record.best[this.level];
    if (this.bestEl) this.bestEl.textContent = b.moves === null ? '-' : b.moves + ' · ' + MD_KIT.fmtTime(b.time);
  }

  /* ---------- overlays ---------- */
  show(html, focus) { this.overlay.innerHTML = html; MD_KIT.openDialog(this.overlay, focus || '.md-go'); }
  statBox(l, v) { return '<div class="md-sbox"><span>' + l + '</span><b>' + v + '</b></div>'; }

  showMenu(keepFocus) {
    const lv = this.level, b = this.record.best[lv], r = this.record;
    this.show(`<div class="md-panel"><p class="md-kicker">Puzzle 03</p><h2 id="mem-ov-title" class="md-title">Memory Dimension</h2>
      <p class="md-lede">Turn the cards, find the twin artifacts, and clear the board in as few moves as you can.</p>
      <div class="md-levels" role="group" aria-label="Difficulty">${Object.keys(MD_LEVELS).map(k => { const d = MD_LEVELS[k]; return `<button class="md-lvl ${k === lv ? 'on' : ''}" data-act="level" data-level="${k}" aria-pressed="${k === lv}" type="button"><span class="md-mini" style="--c:${d.cols};--r:${d.rows}">${'<i></i>'.repeat(d.cols * d.rows)}</span><b>${d.label}</b><small>${d.pairs} pairs</small></button>`; }).join('')}</div>
      <div class="md-sgrid">${this.statBox('Best moves', b.moves === null ? '-' : b.moves)}${this.statBox('Best time', b.time === null ? '-' : MD_KIT.fmtTime(b.time))}${this.statBox('Cleared', r.completed)}</div>
      <ul class="md-ach">${MD_ACH.map(a => '<li class="' + (r.ach[a.id] ? 'on' : '') + '" title="' + MD_KIT.escapeHtml(a.text) + '">' + a.name + '</li>').join('')}</ul>
      <div class="md-actions"><button id="mem-btn-play" class="md-go" data-act="play" type="button">Play</button><button class="md-ghost" data-act="help" type="button">How to play</button><button class="md-ghost" data-act="sound" type="button">${this.soundLabel()}</button></div></div>`,
    keepFocus ? '.md-lvl.on' : '.md-go');
  }

  showHelp() {
    this.show(`<div class="md-panel"><p class="md-kicker">How to play</p><h2 id="mem-ov-title" class="md-title sm">Find the twins</h2>
      <ul class="md-how"><li>Tap a card to turn it, then a second. A matching pair stays face up.</li><li>A mismatch flips back, so remember where each artifact is.</li><li>Every pair of cards is one move. The clock starts on your first flip.</li><li>Fewer moves and less time earn more stars. Arrow keys move between cards, Enter turns one.</li></ul>
      <div class="md-actions"><button class="md-go" data-act="back" type="button">Got it</button></div></div>`);
  }

  showPause() {
    this.show(`<div class="md-panel"><p class="md-kicker">Paused</p><h2 id="mem-ov-title" class="md-title sm">Cards hidden</h2>
      <div class="md-sgrid two">${this.statBox('Moves', this.moves)}${this.statBox('Time', MD_KIT.fmtTime(this.timer))}</div>
      <div class="md-actions col"><button class="md-go" data-act="resume" type="button">Resume</button><button class="md-ghost" data-act="restart" type="button">Restart</button>
      <button class="md-ghost" data-act="help" type="button">Instructions</button><button class="md-ghost" data-act="sound" type="button">${this.soundLabel()}</button><button class="md-ghost" data-act="menu" type="button">Change level</button></div></div>`);
  }

  showVictory(r) {
    const star = on => '<svg class="md-star ' + (on ? 'on' : '') + '" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z"/></svg>';
    const verdict = r.stars === 3 ? 'Near-perfect recall' : r.stars === 2 ? 'Strong memory' : 'Cleared. Go again for more stars';
    this.show(`<div class="md-panel md-win"><p class="md-kicker">${r.newMoves || r.newTime ? 'New personal best' : this.levelDef.label + ' cleared'}</p><h2 id="mem-ov-title" class="md-title">Dimension restored</h2>
      <div class="md-stars" aria-label="${r.stars} of 3 stars">${star(r.stars >= 1)}${star(r.stars >= 2)}${star(r.stars >= 3)}</div><p class="md-lede">${verdict}</p>
      <div class="md-sgrid">${this.statBox('Time', MD_KIT.fmtTime(r.time) + (r.newTime ? ' · best' : ''))}${this.statBox('Moves', r.moves + (r.newMoves ? ' · best' : ''))}${this.statBox('Matches', r.pairs + ' / ' + r.pairs)}</div>
      <p class="md-extra">Accuracy ${r.accuracy}% · longest chain ${r.streak}</p>
      ${r.fresh.length ? '<p class="md-unlock">Unlocked: ' + r.fresh.map(a => MD_KIT.escapeHtml(a.name)).join(', ') + '</p>' : ''}
      <div class="md-actions"><button id="mem-btn-play" class="md-go" data-act="again" type="button">Play again</button><button class="md-ghost" data-act="menu" type="button">Change level</button></div></div>`);
    if (!MD_KIT.reducedMotion()) { const host = this.overlay; MD_KIT.burst(host, host.clientWidth / 2, host.clientHeight * 0.3, { count: 18, spread: 120, colors: ['#5ee7ff', '#b79bff', '#ffe27a'] }); }
  }

  destroy() {
    this.destroyed = true;
    if (this.unwatchSound) this.unwatchSound();
    window.removeEventListener('keydown', this.keyHandler);
    if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', this.visHandler);
    this.cancelAll();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MemoryMatchGame, MD_GLYPHS, MD_LEVELS, MD_ACH };
}
