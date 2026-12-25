/**
 * 2048: Neon Merge Lab
 *
 * Layers:
 *   1. Pure rules (static methods): slideLine / computeMove / hasMoves. No DOM, no randomness,
 *      so the maths can be tested exhaustively.
 *   2. Puzzle2048Game: state, undo, win / game over, persistence, sound, DOM + animation.
 *
 * Storage (all optional, never throws):
 *   arcade_2048_highscore   plain integer, unchanged from the original game (the portal reads it)
 *   arcade_2048_v2          { v:1, games, bestTile, merges, ach:{...} }
 */
const NM_KIT = (typeof module !== 'undefined' && module.exports) ? require('./puzzle-kit.js') : window.PuzzleKit;

const NM_ACHIEVEMENTS = [
  { id: 't128', tile: 128, name: 'Warm Core', text: 'Build a 128 tile' },
  { id: 't512', tile: 512, name: 'Stable Fusion', text: 'Build a 512 tile' },
  { id: 't1024', tile: 1024, name: 'Overclock', text: 'Build a 1024 tile' },
  { id: 't2048', tile: 2048, name: 'The 2048 Core', text: 'Build the 2048 tile' },
  { id: 't4096', tile: 4096, name: 'Beyond the Core', text: 'Build a 4096 tile' }
];

class Puzzle2048Game {
  /* ===================== 1. pure rules ===================== */

  /** Coordinates of line `i` in the order tiles travel toward the wall for `dir`. */
  static lineCoords(dir, i, size) {
    const out = [];
    for (let k = 0; k < size; k++) {
      out.push(dir === 'left' ? [i, k] : dir === 'right' ? [i, size - 1 - k] : dir === 'up' ? [k, i] : [size - 1 - k, i]);
    }
    return out;
  }

  /** Slide one line toward index 0. Each tile merges at most once per move. */
  static slideLine(line) {
    const items = line.filter(v => v !== 0);
    const out = [];
    let score = 0;
    const merges = [];
    for (let k = 0; k < items.length; k++) {
      if (k + 1 < items.length && items[k] === items[k + 1]) {
        out.push(items[k] * 2); score += items[k] * 2; merges.push(out.length - 1); k++;
      } else out.push(items[k]);
    }
    while (out.length < line.length) out.push(0);
    return { line: out, score, merges, moved: out.some((v, i) => v !== line[i]) };
  }

  /**
   * Apply one move to a value grid without mutating it.
   * Returns { grid, score, moved, moves:[{fr,fc,tr,tc,v,merged}], merged:[{r,c,v}] }.
   * `moves` lists every tile that existed before the move and where it ends up, which is what
   * the renderer needs to animate (two entries share a target when they merged).
   */
  static computeMove(grid, dir) {
    const size = grid.length;
    const res = grid.map(r => r.slice());
    const moves = [], merged = [];
    let score = 0, moved = false;
    for (let i = 0; i < size; i++) {
      const coords = Puzzle2048Game.lineCoords(dir, i, size);
      const items = [];
      coords.forEach(([r, c]) => { if (grid[r][c]) items.push({ r, c, v: grid[r][c] }); });
      const packed = [];
      for (let k = 0; k < items.length; k++) {
        if (k + 1 < items.length && items[k].v === items[k + 1].v) {
          packed.push({ v: items[k].v * 2, src: [items[k], items[k + 1]] });
          score += items[k].v * 2; k++;
        } else packed.push({ v: items[k].v, src: [items[k]] });
      }
      coords.forEach(([r, c]) => { res[r][c] = 0; });
      packed.forEach((p, idx) => {
        const [tr, tc] = coords[idx];
        res[tr][tc] = p.v;
        p.src.forEach(s => {
          moves.push({ fr: s.r, fc: s.c, tr, tc, v: s.v, merged: p.src.length === 2 });
          if (s.r !== tr || s.c !== tc) moved = true;
        });
        if (p.src.length === 2) merged.push({ r: tr, c: tc, v: p.v });
      });
    }
    return { grid: res, score, moved, moves, merged };
  }

  /** True while at least one direction changes the board. */
  static hasMoves(grid) {
    const size = grid.length;
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      if (grid[r][c] === 0) return true;
      if (c + 1 < size && grid[r][c] === grid[r][c + 1]) return true;
      if (r + 1 < size && grid[r][c] === grid[r + 1][c]) return true;
    }
    return false;
  }

  /* ===================== 2. game ===================== */

  constructor(container, sound) {
    this.container = container;
    this.sound = sound;
    this.sfx = new NM_KIT.Sfx(sound);
    this.storageKey = 'arcade_2048_highscore';
    this.recordKey = 'arcade_2048_v2';
    this.highScore = NM_KIT.readInt(this.storageKey, 0);
    this.record = NM_KIT.readRecord(this.recordKey, 1, { games: 0, bestTile: 0, merges: 0, ach: {} });

    this.size = 4;
    this.rng = Math.random;
    this.grid = this.blank(0);
    this.ids = this.blank(null);
    this.tiles = new Map();
    this.nextId = 1;
    this.score = 0;
    this.moves = 0;
    this.undoState = null;
    this.won = false;
    this.keepPlaying = false;
    this.gameOver = false;
    this.state = 'MENU';          // MENU | PLAYING | PAUSED | WON | OVER
    this.bestAtStart = this.highScore;
    this.timers = new Set();
    this.pointer = null;
    this.destroyed = false;

    this.keydownHandler = this.handleKeyDown.bind(this);
  }

  blank(v) { return Array.from({ length: this.size }, () => Array(this.size).fill(v)); }
  copyGrid(g) { return g.map(r => r.slice()); }
  later(fn, ms) {
    const t = setTimeout(() => { this.timers.delete(t); if (!this.destroyed) fn(); }, ms);
    this.timers.add(t);
    return t;
  }

  /* ---------- DOM ---------- */
  init() {
    const I = NM_KIT.icon;
    this.container.innerHTML = `
      <div class="nm-root" data-state="MENU">
        <div class="nm-bg" aria-hidden="true"></div>
        <header class="nm-hud">
          <div class="nm-brand"><span class="nm-brand-mark" aria-hidden="true"></span><span class="nm-brand-text">NEON MERGE LAB</span></div>
          <div class="nm-stats">
            <div class="nm-stat"><span class="nm-lbl">SCORE</span><span id="p2048-score" class="nm-val">0</span><span class="nm-gain" id="p2048-gain" aria-hidden="true"></span></div>
            <div class="nm-stat"><span class="nm-lbl">BEST</span><span id="p2048-high-score" class="nm-val">${NM_KIT.fmtNum(this.highScore)}</span></div>
          </div>
        </header>
        <div class="nm-toolbar" role="toolbar" aria-label="Game controls">
          <button id="p2048-btn-undo" class="nm-btn" type="button" title="Undo last move (Z)" aria-label="Undo last move">${I('undo', 18)}<span>Undo</span></button>
          <button id="p2048-btn-restart" class="nm-btn" type="button" title="New game (R)" aria-label="New game">${I('restart', 18)}<span>New</span></button>
          <button id="p2048-btn-menu" class="nm-btn" type="button" title="Menu (Esc)" aria-label="Open menu">${I('pause', 18)}<span>Menu</span></button>
          <button id="p2048-btn-sound" class="nm-btn nm-btn-icon" type="button"></button>
        </div>
        <div class="nm-board-wrap">
          <div id="p2048-board" class="nm-board" tabindex="0" role="group" aria-label="2048 board. Use arrow keys, WASD or swipe to slide tiles.">
            <div class="nm-cells" aria-hidden="true">${'<i></i>'.repeat(this.size * this.size)}</div>
            <div class="nm-tiles" id="p2048-tiles" aria-hidden="true"></div>
          </div>
          <div class="nm-toast-zone" id="p2048-toasts" aria-hidden="true"></div>
        </div>
        <div class="nm-dpad" aria-label="On-screen arrows">
          <button class="nm-dp up" data-dir="up" type="button" aria-label="Slide up">${I('up', 22)}</button>
          <button class="nm-dp left" data-dir="left" type="button" aria-label="Slide left">${I('left', 22)}</button>
          <button class="nm-dp down" data-dir="down" type="button" aria-label="Slide down">${I('down', 22)}</button>
          <button class="nm-dp right" data-dir="right" type="button" aria-label="Slide right">${I('right', 22)}</button>
        </div>
        <div id="p2048-overlay" class="nm-overlay" role="dialog" aria-modal="true" aria-labelledby="p2048-overlay-title"></div>
        <p class="nm-sr" id="p2048-live" role="status" aria-live="polite"></p>
      </div>`;

    const q = s => this.container.querySelector(s);
    this.root = q('.nm-root');
    this.boardEl = q('#p2048-board');
    this.tilesEl = q('#p2048-tiles');
    this.scoreEl = q('#p2048-score');
    this.highScoreEl = q('#p2048-high-score');
    this.gainEl = q('#p2048-gain');
    this.overlay = q('#p2048-overlay');
    this.toastZone = q('#p2048-toasts');
    this.live = q('#p2048-live');
    this.btnUndo = q('#p2048-btn-undo');
    this.btnRestart = q('#p2048-btn-restart');
    this.btnMenu = q('#p2048-btn-menu');
    this.btnSound = q('#p2048-btn-sound');

    this.btnUndo.addEventListener('click', () => { this.sfx.unlock(); this.undo(); });
    this.btnRestart.addEventListener('click', () => { this.sfx.unlock(); this.start(); });
    this.btnMenu.addEventListener('click', () => this.openMenu());
    this.btnSound.addEventListener('click', () => this.toggleSound());
    NM_KIT.paintSoundButton(this.btnSound, this.sound ? !!this.sound.enabled : true);
    this.unwatchSound = NM_KIT.watchSound(this.btnSound, this.sound, () => this.paintMenuSound());

    this.overlay.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-act]');
      if (b) this.handleAction(b.getAttribute('data-act'));
    });

    this.container.querySelectorAll('.nm-dp').forEach(btn => {
      btn.addEventListener('click', () => { this.sfx.unlock(); this.move(btn.getAttribute('data-dir')); });
    });

    // swipe (touch, pen and mouse drag); touch-action:none in CSS keeps the page from scrolling
    this.boardEl.addEventListener('pointerdown', e => {
      if (this.state !== 'PLAYING') return;
      this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { this.boardEl.setPointerCapture(e.pointerId); } catch (err) { /* not critical */ }
    });
    const endSwipe = e => {
      const p = this.pointer;
      if (!p || (e.pointerId !== undefined && e.pointerId !== p.id)) return;
      this.pointer = null;
      if (e.type === 'pointercancel') return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      const rect = this.boardEl.getBoundingClientRect();
      const min = Math.max(20, rect.width * 0.07);
      if (Math.hypot(dx, dy) < min) return;
      this.sfx.unlock();
      this.move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    };
    this.boardEl.addEventListener('pointerup', endSwipe);
    this.boardEl.addEventListener('pointercancel', endSwipe);

    window.addEventListener('keydown', this.keydownHandler);
    this.newBoard();
    this.showPanel('intro');
  }

  toggleSound() {
    NM_KIT.toggleSharedSound(this.sound);
    NM_KIT.paintSoundButton(this.btnSound, this.sound ? !!this.sound.enabled : true);
    this.sfx.unlock();
    this.sfx.tone(520, { dur: 0.08 });
    this.paintMenuSound();
  }

  /* ---------- input ---------- */
  handleKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const k = e.key;
    if (this.state === 'PLAYING') {
      const dir = { ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down', ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' }[k];
      if (dir) { e.preventDefault(); this.sfx.unlock(); this.move(dir); return; }
      if (e.repeat) return;
      if (k === 'z' || k === 'Z' || k === 'Backspace') { e.preventDefault(); this.undo(); }
      else if (k === 'r' || k === 'R') this.start();
      else if (k === 'Escape' || k === 'p' || k === 'P') this.openMenu();
    } else if (this.state === 'PAUSED' && (k === 'Escape' || k === 'p' || k === 'P') && !e.repeat) {
      this.handleAction('resume');
    } else if (this.state === 'OVER' && (k === 'z' || k === 'Z') && this.undoState && !e.repeat) {
      this.undo();
    }
  }

  handleAction(act) {
    this.sfx.unlock();
    if (act !== 'sound') this.sfx.tone(440, { dur: 0.05, vol: 0.04 });
    if (act === 'play') this.start();
    else if (act === 'resume') { this.setState('PLAYING'); NM_KIT.closeDialog(this.overlay); this.boardEl.focus({ preventScroll: true }); }
    else if (act === 'restart' || act === 'again') this.start();
    else if (act === 'keep') this.keepGoing();
    else if (act === 'undo') this.undo();
    else if (act === 'help') this.showPanel('help', true);
    else if (act === 'back') this.showPanel(this.prevPanel || 'intro');
    else if (act === 'sound') this.toggleSound();
    else if (act === 'menu') { this.setState('MENU'); this.showPanel('intro'); }
  }

  setState(s) {
    this.state = s;
    this.gameOver = s === 'OVER';
    if (this.root) this.root.setAttribute('data-state', s);
    this.updateUndo();
  }

  /* ---------- lifecycle ---------- */
  newBoard() {
    this.timers.forEach(t => clearTimeout(t)); this.timers.clear();
    this.grid = this.blank(0);
    this.ids = this.blank(null);
    this.tiles = new Map();
    if (this.tilesEl) this.tilesEl.innerHTML = '';
    this.score = 0;
    this.moves = 0;
    this.undoState = null;
    this.won = false;
    this.keepPlaying = false;
    this.bestAtStart = this.highScore;
    this.addRandomTile(false);
    this.addRandomTile(false);
    this.updateHUD();
  }

  /** New game: fresh board, straight into play. */
  start() {
    this.newBoard();
    this.record.games++;
    this.saveRecord();
    this.setState('PLAYING');
    NM_KIT.closeDialog(this.overlay, false);
    this.overlay.innerHTML = '';
    NM_KIT.announce(this.live, 'New game. Score 0.');
    try { this.boardEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  restart() { this.start(); }

  openMenu() {
    if (this.state !== 'PLAYING') return;
    this.setState('PAUSED');
    this.showPanel('pause');
  }

  keepGoing() {
    this.keepPlaying = true;
    this.setState('PLAYING');
    NM_KIT.closeDialog(this.overlay);
    if (!Puzzle2048Game.hasMoves(this.grid)) this.finish();
    else this.boardEl.focus({ preventScroll: true });
  }

  /* ---------- tiles ---------- */
  emptyCells() {
    const out = [];
    for (let r = 0; r < this.size; r++) for (let c = 0; c < this.size; c++) if (this.grid[r][c] === 0) out.push([r, c]);
    return out;
  }

  addRandomTile(animate) {
    const empty = this.emptyCells();
    if (!empty.length) return null;
    const [r, c] = empty[Math.min(empty.length - 1, Math.floor(this.rng() * empty.length))];
    const v = this.rng() < 0.9 ? 2 : 4;
    this.grid[r][c] = v;
    this.ids[r][c] = this.makeTile(v, r, c, animate === false ? '' : 'is-new');
    return { r, c, v };
  }

  makeTile(v, r, c, cls) {
    const id = this.nextId++;
    const el = document.createElement('div');
    el.className = 'nm-tile ' + this.tileClass(v) + (cls ? ' ' + cls : '');
    el.innerHTML = '<span>' + v + '</span>';
    this.placeEl(el, r, c);
    this.tilesEl.appendChild(el);
    this.tiles.set(id, { id, el, v, r, c });
    return id;
  }

  tileClass(v) { return v <= 2048 ? 'nm-t-' + v : 'nm-t-big'; }
  placeEl(el, r, c) { el.style.setProperty('--r', r); el.style.setProperty('--c', c); }

  /** Rebuild every tile element from the value grid (used by undo). */
  rebuildTiles() {
    this.tilesEl.innerHTML = '';
    this.tiles = new Map();
    this.ids = this.blank(null);
    for (let r = 0; r < this.size; r++) for (let c = 0; c < this.size; c++) {
      if (this.grid[r][c]) this.ids[r][c] = this.makeTile(this.grid[r][c], r, c, '');
    }
  }

  /* ---------- the move ---------- */
  move(dir) {
    if (this.state !== 'PLAYING') return false;
    const res = Puzzle2048Game.computeMove(this.grid, dir);
    if (!res.moved) { this.nudge(dir); return false; }   // an invalid move changes nothing and keeps undo intact

    this.undoState = { grid: this.copyGrid(this.grid), score: this.score, won: this.won, keepPlaying: this.keepPlaying, moves: this.moves };

    const newIds = this.blank(null);
    res.moves.forEach(m => {
      const id = this.ids[m.fr][m.fc];
      const t = this.tiles.get(id);
      if (!t) return;
      t.r = m.tr; t.c = m.tc;
      this.placeEl(t.el, m.tr, m.tc);
      if (m.merged) {
        t.el.classList.add('is-dying');
        this.later(() => { if (t.el.parentNode) t.el.parentNode.removeChild(t.el); }, 140);
        this.tiles.delete(id);
      } else newIds[m.tr][m.tc] = id;
    });
    res.merged.forEach(m => { newIds[m.r][m.c] = this.makeTile(m.v, m.r, m.c, 'is-merge' + (m.v >= 128 ? ' is-big' : '')); });

    this.grid = res.grid;
    this.ids = newIds;
    this.score += res.score;
    this.moves++;
    this.record.merges += res.merged.length;
    this.addRandomTile(true);

    let top = 0;
    for (const row of this.grid) for (const v of row) if (v > top) top = v;
    if (this.score > this.highScore) { this.highScore = this.score; NM_KIT.writeRaw(this.storageKey, this.highScore); }
    if (top > this.record.bestTile) this.record.bestTile = top;

    this.updateHUD();
    this.popGain(res.score);
    this.playMoveSound(res);
    const unlocked = this.checkAchievements(top);
    this.saveRecord();
    this.announceMove(dir, res);

    const reached2048 = !this.won && res.merged.some(m => m.v === 2048);
    if (reached2048) {
      this.won = true;
      this.setState('WON');
      this.celebrate(res.merged.find(m => m.v === 2048));
      this.later(() => { if (this.state === 'WON') this.showPanel('win'); }, 900);
    } else if (!Puzzle2048Game.hasMoves(this.grid)) {
      this.finish();
    }
    this.updateUndo();
    return { unlocked };
  }

  checkGameOver() { return !Puzzle2048Game.hasMoves(this.grid); }

  finish() {
    this.setState('OVER');
    this.sfx.seq([[392, 0, 0.18, 'triangle', 0.06], [330, 0.16, 0.2, 'triangle', 0.06], [262, 0.34, 0.3, 'triangle', 0.06], [196, 0.54, 0.5, 'sine', 0.06]]);
    this.later(() => { if (this.state === 'OVER') this.showPanel('over'); }, 520);
  }

  undo() {
    const u = this.undoState;
    if (!u || (this.state !== 'PLAYING' && this.state !== 'OVER')) return false;
    this.grid = this.copyGrid(u.grid);
    this.score = u.score;
    this.won = u.won;
    this.keepPlaying = u.keepPlaying;
    this.moves = u.moves;
    this.undoState = null;                 // one step only, never twice in a row
    this.rebuildTiles();
    if (this.state === 'OVER') NM_KIT.closeDialog(this.overlay);
    this.setState('PLAYING');
    this.updateHUD();
    this.sfx.tone(300, { f2: 520, dur: 0.14, type: 'triangle' });
    NM_KIT.announce(this.live, 'Undid the last move. Score ' + this.score + '.');
    return true;
  }

  /* ---------- progression ---------- */
  checkAchievements(top) {
    const fresh = [];
    NM_ACHIEVEMENTS.forEach(a => {
      if (top >= a.tile && !this.record.ach[a.id]) { this.record.ach[a.id] = true; fresh.push(a); }
    });
    fresh.forEach((a, i) => this.later(() => this.toast(a), 350 + i * 900));
    if (fresh.length) this.later(() => this.sfx.seq([[660, 0, 0.1, 'triangle'], [880, 0.09, 0.1, 'triangle'], [1320, 0.18, 0.22, 'triangle']]), 300);
    return fresh.map(a => a.id);
  }

  toast(a) {
    if (!this.toastZone) return;
    const el = document.createElement('div');
    el.className = 'nm-toast';
    el.innerHTML = '<span class="nm-toast-k">ACHIEVEMENT</span><strong>' + NM_KIT.escapeHtml(a.name) + '</strong><span>' + NM_KIT.escapeHtml(a.text) + '</span>';
    this.toastZone.appendChild(el);
    this.later(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 3200);
  }

  saveRecord() { NM_KIT.writeRecord(this.recordKey, 1, this.record); }

  /* ---------- feedback ---------- */
  playMoveSound(res) {
    if (!res.merged.length) { this.sfx.tone(180 + Math.random() * 20, { f2: 140, dur: 0.06, type: 'triangle', vol: 0.04 }); return; }
    const best = Math.max(...res.merged.map(m => m.v));
    const step = Math.log2(best);                        // 4 -> 2 ... 2048 -> 11
    const f = 300 * Math.pow(2, (step - 2) / 12 * 1.6);
    this.sfx.tone(f, { dur: 0.16, type: 'sine', vol: 0.08 });
    this.sfx.tone(f * 1.5, { dur: 0.14, delay: 0.04, type: 'triangle', vol: 0.04 });
    if (best >= 256) {
      this.sfx.tone(f * 2, { dur: 0.3, delay: 0.08, type: 'sine', vol: 0.05 });
      this.sfx.noise({ dur: 0.18, freq: 3200, vol: 0.025, filter: 'highpass' });
    }
  }

  popGain(n) {
    if (!n || !this.gainEl) return;
    this.gainEl.textContent = '+' + n;
    this.gainEl.classList.remove('go');
    void this.gainEl.offsetWidth;
    this.gainEl.classList.add('go');
    this.scoreEl.classList.remove('bump'); void this.scoreEl.offsetWidth; this.scoreEl.classList.add('bump');
  }

  nudge(dir) {
    if (!this.boardEl || NM_KIT.reducedMotion()) return;
    this.boardEl.setAttribute('data-nudge', dir);
    this.later(() => this.boardEl.removeAttribute('data-nudge'), 160);
  }

  celebrate(m) {
    this.sfx.seq([[523, 0, 0.14, 'triangle'], [659, 0.1, 0.14, 'triangle'], [784, 0.2, 0.14, 'triangle'], [1047, 0.3, 0.4, 'sine'], [1568, 0.42, 0.5, 'sine', 0.04]]);
    this.root.classList.add('nm-celebrate');
    this.later(() => this.root.classList.remove('nm-celebrate'), 1500);
    const wrap = this.boardEl.parentNode;
    const b = this.boardEl.getBoundingClientRect(), w = wrap.getBoundingClientRect();
    const cell = b.width / this.size;
    const x = (b.left - w.left) + (m ? (m.c + 0.5) * cell : b.width / 2);
    const y = (b.top - w.top) + (m ? (m.r + 0.5) * cell : b.height / 2);
    NM_KIT.burst(wrap, x, y, { count: 24, spread: 130, colors: ['#5ee7ff', '#8aa4ff', '#c9a7ff', '#ffd98a'] });
  }

  announceMove(dir, res) {
    let msg = 'Slid ' + dir + '. Score ' + this.score + '.';
    if (res.merged.length) msg += ' Merged into ' + res.merged.map(m => m.v).join(', ') + '.';
    NM_KIT.announce(this.live, msg);
  }

  /* ---------- HUD + panels ---------- */
  updateHUD() {
    if (this.scoreEl) this.scoreEl.textContent = NM_KIT.fmtNum(this.score);
    if (this.highScoreEl) this.highScoreEl.textContent = NM_KIT.fmtNum(this.highScore);
  }
  updateUndo() {
    if (!this.btnUndo) return;
    const can = !!this.undoState && (this.state === 'PLAYING' || this.state === 'OVER');
    this.btnUndo.disabled = !can;
  }
  paintMenuSound() {
    const b = this.overlay && this.overlay.querySelector('[data-act="sound"]');
    if (b) b.textContent = this.sound && !this.sound.enabled ? 'Sound: off' : 'Sound: on';
  }

  statBox(label, value) { return '<div class="nm-sbox"><span>' + label + '</span><b>' + value + '</b></div>'; }

  achievementChips() {
    return '<ul class="nm-ach" aria-label="Milestones">' + NM_ACHIEVEMENTS.map(a =>
      '<li class="' + (this.record.ach[a.id] ? 'on' : '') + '" title="' + NM_KIT.escapeHtml(a.name + ': ' + a.text) + '"><i aria-hidden="true"></i>' + a.tile +
      '<span class="nm-sr">' + (this.record.ach[a.id] ? ' unlocked' : ' locked') + '</span></li>').join('') + '</ul>';
  }

  showPanel(kind, fromHelp) {
    if (!this.overlay) return;
    if (!fromHelp) this.prevPanel = kind;
    const snd = this.sound && !this.sound.enabled ? 'Sound: off' : 'Sound: on';
    const E = NM_KIT.fmtNum;
    let html = '';
    if (kind === 'intro') {
      html = `<div class="nm-panel">
        <p class="nm-kicker">Puzzle 01</p>
        <h2 id="p2048-overlay-title" class="nm-title">Neon Merge Lab</h2>
        <p class="nm-lede">Slide glowing tiles, fuse equal numbers and build the 2048 core.</p>
        <div class="nm-sgrid">${this.statBox('Best score', E(this.highScore))}${this.statBox('Best tile', this.record.bestTile || '-')}${this.statBox('Games', this.record.games)}</div>
        ${this.achievementChips()}
        <div class="nm-actions"><button class="nm-cta" data-act="play" type="button" id="p2048-btn-play">Play</button>
        <button class="nm-ghost" data-act="help" type="button">How to play</button>
        <button class="nm-ghost" data-act="sound" type="button">${snd}</button></div></div>`;
    } else if (kind === 'help') {
      html = `<div class="nm-panel"><p class="nm-kicker">How to play</p><h2 id="p2048-overlay-title" class="nm-title sm">Fuse to 2048</h2>
        <ul class="nm-how"><li>Arrow keys, WASD or a swipe slide every tile.</li><li>Equal tiles that touch merge into one, and the merge scores its new value.</li><li>A new tile appears after each move that changes the board.</li><li>Z or Undo takes back one move. Build 2048 to win, then keep going if you like.</li></ul>
        <div class="nm-actions"><button class="nm-cta" data-act="back" type="button">Got it</button></div></div>`;
    } else if (kind === 'pause') {
      html = `<div class="nm-panel"><p class="nm-kicker">Paused</p><h2 id="p2048-overlay-title" class="nm-title sm">Menu</h2>
        <div class="nm-sgrid two">${this.statBox('Score', E(this.score))}${this.statBox('Best', E(this.highScore))}</div>
        <div class="nm-actions col"><button class="nm-cta" data-act="resume" type="button">Resume</button>
        <button class="nm-ghost" data-act="restart" type="button">Restart</button>
        <button class="nm-ghost" data-act="help" type="button">Instructions</button>
        <button class="nm-ghost" data-act="sound" type="button">${snd}</button>
        <button class="nm-ghost" data-act="menu" type="button">Main menu</button></div></div>`;
    } else if (kind === 'win') {
      html = `<div class="nm-panel nm-win"><p class="nm-kicker">Core online</p><h2 id="p2048-overlay-title" class="nm-title">You reached 2048</h2>
        <p class="nm-lede">The core is stable. Keep fusing for a higher score, or start fresh.</p>
        <div class="nm-sgrid">${this.statBox('Score', E(this.score))}${this.statBox('Best', E(this.highScore))}${this.statBox('Moves', this.moves)}</div>
        <div class="nm-actions"><button class="nm-cta" data-act="keep" type="button" id="p2048-btn-keep-going">Keep playing</button>
        <button class="nm-ghost" data-act="again" type="button">New game</button>
        <button class="nm-ghost" data-act="menu" type="button">Main menu</button></div></div>`;
    } else if (kind === 'over') {
      const isBest = this.score > 0 && this.score >= this.highScore && this.score > this.bestAtStart;
      html = `<div class="nm-panel nm-over"><p class="nm-kicker">${isBest ? 'New personal best' : 'No moves left'}</p><h2 id="p2048-overlay-title" class="nm-title">Game over</h2>
        <div class="nm-sgrid">${this.statBox('Final score', E(this.score))}${this.statBox('Best', E(this.highScore))}${this.statBox('Moves', this.moves)}</div>
        <div class="nm-actions"><button class="nm-cta" data-act="again" type="button" id="p2048-btn-again">Play again</button>
        ${this.undoState ? '<button class="nm-ghost" data-act="undo" type="button">Undo last move</button>' : ''}
        <button class="nm-ghost" data-act="menu" type="button">Main menu</button></div></div>`;
    }
    this.overlay.innerHTML = html;
    NM_KIT.openDialog(this.overlay, '.nm-cta');
  }

  destroy() {
    this.destroyed = true;
    if (this.unwatchSound) this.unwatchSound();
    window.removeEventListener('keydown', this.keydownHandler);
    this.timers.forEach(t => clearTimeout(t)); this.timers.clear();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { Puzzle2048Game, NM_ACHIEVEMENTS };
}
