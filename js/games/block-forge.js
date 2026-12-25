/**
 * BlockForge: three-piece block placement puzzle on a 10 x 10 board.
 *
 * Rules
 *  - Three pieces are offered at a time. Drag one onto the board (or use the keyboard).
 *  - A piece can only be placed on empty cells, fully inside the board. Pieces never rotate.
 *  - Every full row and every full column clears. Rows and columns that complete together clear
 *    together (a cell where a row and a column cross is cleared once).
 *  - When all three pieces are placed, three new ones are dealt.
 *  - The game ends when none of the pieces still in the tray fits anywhere.
 *
 * Scoring (BlockForgeGame.scorePlacement)
 *  - 1 point per cell placed.
 *  - Clearing n lines at once: 10 * n * n.
 *  - Combo: clearing on consecutive placements (streak k >= 2) adds 5 * k * n.
 *  - Clearing the whole board adds 100.
 *
 * The rules are pure static methods (canPlace / findFullLines / anyFit / scorePlacement) so they
 * can be tested without a DOM. Storage: arcade_blockforge_v2 { v:1, best, games, lines, bestStreak,
 * bestClear, ach:{} }.
 */
const BF_KIT = (typeof module !== 'undefined' && module.exports) ? require('./puzzle-kit.js') : window.PuzzleKit;

const BF_SIZE = 10;

function bfRect(w, h) { const c = []; for (let r = 0; r < h; r++) for (let q = 0; q < w; q++) c.push([r, q]); return c; }
const BF_SHAPES = (function () {
  const S = [];
  const add = (id, cells, mat, weight) => {
    const h = Math.max(...cells.map(c => c[0])) + 1, w = Math.max(...cells.map(c => c[1])) + 1;
    S.push({ id, cells, w, h, mat, weight });
  };
  add('dot', [[0, 0]], 1, 1.2);
  [2, 3, 4, 5].forEach((n, i) => {
    const w = n === 5 ? 0.7 : n === 4 ? 1.1 : 2;
    add('h' + n, bfRect(n, 1), 2 + i, w); add('v' + n, bfRect(1, n), 2 + i, w);
  });
  add('sq2', bfRect(2, 2), 6, 2); add('sq3', bfRect(3, 3), 7, 0.55);
  add('r23', bfRect(3, 2), 8, 1); add('r32', bfRect(2, 3), 8, 1);
  // small L (3 cells in a 2x2) in 4 orientations
  [[[0, 0], [1, 0], [1, 1]], [[0, 0], [0, 1], [1, 0]], [[0, 0], [0, 1], [1, 1]], [[0, 1], [1, 0], [1, 1]]].forEach((c, i) => add('l' + i, c, 1 + (i % 2 ? 2 : 4), 1.1));
  // big L (5 cells in a 3x3) in 4 orientations
  [[[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]], [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]], [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]], [[0, 2], [1, 2], [2, 0], [2, 1], [2, 2]]].forEach((c, i) => add('L' + i, c, 5, 0.6));
  return S;
})();
const BF_ACH = [
  { id: 'first', name: 'First Clear', text: 'Clear your first line' },
  { id: 'triple', name: 'Triple Threat', text: 'Clear 3 or more lines with one piece' },
  { id: 'streak', name: 'Hot Streak', text: 'Clear lines on 4 placements in a row' },
  { id: 'slate', name: 'Clean Slate', text: 'Clear the entire board' }
];

class BlockForgeGame {
  /* ===================== pure rules ===================== */
  static emptyGrid() { return Array.from({ length: BF_SIZE }, () => Array(BF_SIZE).fill(0)); }

  static canPlace(grid, shape, r, c) {
    for (const [dr, dc] of shape.cells) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= BF_SIZE || cc >= BF_SIZE || grid[rr][cc]) return false;
    }
    return true;
  }

  /** Rows and columns that are completely filled. */
  static findFullLines(grid) {
    const rows = [], cols = [];
    for (let r = 0; r < BF_SIZE; r++) if (grid[r].every(v => v)) rows.push(r);
    for (let c = 0; c < BF_SIZE; c++) { let full = true; for (let r = 0; r < BF_SIZE; r++) if (!grid[r][c]) { full = false; break; } if (full) cols.push(c); }
    return { rows, cols };
  }

  /** Unique [r,c] cells covered by the given rows and columns. */
  static cellsOfLines(lines) {
    const set = new Set();
    lines.rows.forEach(r => { for (let c = 0; c < BF_SIZE; c++) set.add(r * BF_SIZE + c); });
    lines.cols.forEach(c => { for (let r = 0; r < BF_SIZE; r++) set.add(r * BF_SIZE + c); });
    return Array.from(set).sort((a, b) => a - b).map(i => [Math.floor(i / BF_SIZE), i % BF_SIZE]);
  }

  static fitsAnywhere(grid, shape) {
    for (let r = 0; r <= BF_SIZE - shape.h; r++) for (let c = 0; c <= BF_SIZE - shape.w; c++) if (BlockForgeGame.canPlace(grid, shape, r, c)) return true;
    return false;
  }
  static anyFit(grid, shapes) { return shapes.some(s => s && BlockForgeGame.fitsAnywhere(grid, s)); }

  static scorePlacement(cells, lines, streak, boardEmpty) {
    let pts = cells;
    if (lines > 0) {
      pts += 10 * lines * lines;
      if (streak >= 2) pts += 5 * streak * lines;
      if (boardEmpty) pts += 100;
    }
    return pts;
  }

  static pickShape(rng) {
    const total = BF_SHAPES.reduce((a, s) => a + s.weight, 0);
    let x = (rng || Math.random)() * total;
    for (const s of BF_SHAPES) { x -= s.weight; if (x <= 0) return s; }
    return BF_SHAPES[0];
  }

  /* ===================== game ===================== */
  constructor(container, sound, host) {
    this.container = container;
    this.sound = sound;
    this.host = host || null;
    this.sfx = new BF_KIT.Sfx(sound);
    this.recordKey = 'arcade_blockforge_v2';
    this.record = BF_KIT.readRecord(this.recordKey, 1, { best: 0, games: 0, lines: 0, bestStreak: 0, bestClear: 0, ach: {} });
    this.rng = Math.random;
    this.grid = BlockForgeGame.emptyGrid();
    this.tray = [null, null, null];
    this.score = 0; this.shownScore = 0; this.lines = 0; this.moves = 0; this.streak = 0; this.bestStreak = 0; this.bestClear = 0;
    this.highScore = this.record.best;
    this.bestAtStart = this.highScore;
    this.state = 'MENU';          // MENU | PLAYING | PAUSED | OVER
    this.gameOver = false;
    this.fading = new Map();      // cell index -> material, cells that are animating out
    this.timers = new Set();
    this.drag = null;
    this.kb = null;               // keyboard placement { slot, r, c }
    this.destroyed = false;
    this.uid = 1;
    this.onKeyDown = this.handleKey.bind(this);
    this.onMove = this.dragMove.bind(this);
    this.onUp = this.dragEnd.bind(this);
  }

  later(fn, ms) { const t = setTimeout(() => { this.timers.delete(t); if (!this.destroyed) fn(); }, ms); this.timers.add(t); return t; }

  /* ---------- DOM ---------- */
  init() {
    const I = BF_KIT.icon;
    this.container.innerHTML = `
      <div class="bf-root" data-state="MENU">
        <div class="bf-bg" aria-hidden="true"></div>
        <header class="bf-hud">
          <div class="bf-brand"><span class="bf-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span>BLOCKFORGE</span></div>
          <div class="bf-stats">
            <div class="bf-stat"><span>SCORE</span><b id="block-score">0</b></div>
            <div class="bf-stat"><span>BEST</span><b id="block-high-score">${BF_KIT.fmtNum(this.highScore)}</b></div>
          </div>
        </header>
        <div class="bf-board-wrap">
          <div class="bf-board" id="block-board">
            <div class="bf-cells" id="block-cells" role="grid" aria-label="Block board, 10 by 10" tabindex="-1">${Array.from({ length: BF_SIZE * BF_SIZE }, (_, i) => '<div class="bf-cell" role="gridcell" data-i="' + i + '"></div>').join('')}</div>
          </div>
          <div class="bf-fx" id="block-fx" aria-hidden="true"></div>
        </div>
        <div class="bf-tray" id="block-tray" role="group" aria-label="Available pieces. Press 1, 2 or 3 to pick one up."></div>
        <div class="bf-toolbar">
          <button id="block-btn-restart" class="bf-btn" type="button" title="New game (R)">${I('restart', 18)}<span>New game</span></button>
          <button id="block-btn-pause" class="bf-btn" type="button" title="Pause (P)">${I('pause', 18)}<span>Pause</span></button>
          <button id="block-btn-sound" class="bf-btn bf-icon" type="button"></button>
        </div>
        <div class="bf-drag" id="block-drag" aria-hidden="true"></div>
        <p class="bf-sr" id="block-live" role="status" aria-live="polite"></p>
        <div id="block-overlay" class="bf-overlay" role="dialog" aria-modal="true" aria-labelledby="block-ov-title"></div>
      </div>`;
    const q = s => this.container.querySelector(s);
    this.root = q('.bf-root'); this.boardEl = q('#block-board'); this.cellsEl = q('#block-cells'); this.fxEl = q('#block-fx');
    this.trayEl = q('#block-tray'); this.dragEl = q('#block-drag'); this.overlay = q('#block-overlay'); this.live = q('#block-live');
    this.scoreEl = q('#block-score'); this.highScoreEl = q('#block-high-score');
    this.btnPause = q('#block-btn-pause'); this.btnSound = q('#block-btn-sound'); this.btnRestart = q('#block-btn-restart');
    this.cells = Array.from(this.cellsEl.children);

    this.btnRestart.addEventListener('click', () => { this.sfx.unlock(); this.start(); });
    this.btnPause.addEventListener('click', () => { this.sfx.unlock(); this.state === 'PAUSED' ? this.resume() : this.pause(); });
    this.btnSound.addEventListener('click', () => this.toggleSound());
    BF_KIT.paintSoundButton(this.btnSound, this.sound ? !!this.sound.enabled : true);
    this.unwatchSound = BF_KIT.watchSound(this.btnSound, this.sound, () => { const b = this.overlay.querySelector('[data-act="sound"]'); if (b) b.textContent = this.soundLabel(); });
    this.trayEl.addEventListener('pointerdown', e => this.dragStart(e));
    this.overlay.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-act]'); if (b) this.onAction(b.getAttribute('data-act')); });
    window.addEventListener('keydown', this.onKeyDown);

    this.grid = BlockForgeGame.emptyGrid();
    this.deal();
    this.renderAll();
    this.showPanel('intro');
    this.syncPauseBtn();
  }

  toggleSound() {
    BF_KIT.toggleSharedSound(this.sound);
    BF_KIT.paintSoundButton(this.btnSound, this.sound ? !!this.sound.enabled : true);
    this.sfx.unlock(); this.sfx.tone(520, { dur: 0.08 });
    const b = this.overlay.querySelector('[data-act="sound"]'); if (b) b.textContent = this.soundLabel();
  }
  soundLabel() { return this.sound && !this.sound.enabled ? 'Sound: off' : 'Sound: on'; }

  setState(s) { this.state = s; this.gameOver = s === 'OVER'; if (this.root) this.root.setAttribute('data-state', s); this.syncPauseBtn(); }
  syncPauseBtn() {
    if (!this.btnPause) return;
    const paused = this.state === 'PAUSED';
    this.btnPause.innerHTML = BF_KIT.icon(paused ? 'play' : 'pause', 18) + '<span>' + (paused ? 'Resume' : 'Pause') + '</span>';
    this.btnPause.disabled = !(this.state === 'PLAYING' || paused);
  }

  onAction(act) {
    this.sfx.unlock();
    if (act !== 'sound') this.sfx.tone(480, { dur: 0.05, vol: 0.04, type: 'triangle' });
    if (act === 'play' || act === 'again' || act === 'restart') this.start();
    else if (act === 'resume') this.resume();
    else if (act === 'help') this.showPanel('help');
    else if (act === 'back') this.showPanel(this.state === 'PAUSED' ? 'pause' : 'intro');
    else if (act === 'sound') this.toggleSound();
    else if (act === 'menu') { this.cancelDrag(); this.setState('MENU'); this.showPanel('intro'); }
    else if (act === 'classic') { if (this.host && this.host.switchMode) this.host.switchMode('classic'); }
  }

  /* ---------- lifecycle ---------- */
  start() {
    this.cancelDrag(); this.kb = null;
    this.timers.forEach(t => clearTimeout(t)); this.timers.clear();
    this.grid = BlockForgeGame.emptyGrid();
    this.fading = new Map();
    this.score = 0; this.shownScore = 0; this.lines = 0; this.moves = 0; this.streak = 0; this.bestStreak = 0; this.bestClear = 0;
    this.bestAtStart = this.highScore;
    this.record.games++; this.saveRecord();
    this.deal();
    this.setState('PLAYING');
    if (this.overlay) BF_KIT.closeDialog(this.overlay, false);
    if (this.overlay) this.overlay.innerHTML = '';
    this.renderAll();
    BF_KIT.announce(this.live, 'New game. Place pieces to complete rows and columns.');
    this.sfx.seq([[330, 0, 0.08, 'triangle'], [440, 0.07, 0.1, 'triangle']]);
  }
  restart() { this.start(); }

  pause() { if (this.state !== 'PLAYING') return; this.cancelDrag(); this.kb = null; this.renderBoard(); this.setState('PAUSED'); this.showPanel('pause'); }
  resume() { if (this.state !== 'PAUSED') return; this.setState('PLAYING'); BF_KIT.closeDialog(this.overlay); }

  deal() {
    this.tray = [0, 1, 2].map(() => ({ uid: this.uid++, shape: BlockForgeGame.pickShape(this.rng) }));
    this.trayShapes = null;
  }

  /* ---------- the move ---------- */
  /**
   * Place tray piece `slot` with its top-left at (r, c). Returns false for an invalid placement
   * (nothing changes), otherwise a result object describing what happened.
   */
  tryPlace(slot, r, c) {
    if (this.state !== 'PLAYING') return false;
    const piece = this.tray[slot];
    if (!piece || !BlockForgeGame.canPlace(this.grid, piece.shape, r, c)) return false;
    const sh = piece.shape;
    sh.cells.forEach(([dr, dc]) => { this.grid[r + dr][c + dc] = sh.mat; });
    this.tray[slot] = null;
    this.moves++;

    const lines = BlockForgeGame.findFullLines(this.grid);
    const n = lines.rows.length + lines.cols.length;
    const clearCells = n ? BlockForgeGame.cellsOfLines(lines) : [];
    clearCells.forEach(([rr, cc]) => { this.fading.set(rr * BF_SIZE + cc, this.grid[rr][cc]); this.grid[rr][cc] = 0; });
    const boardEmpty = this.grid.every(row => row.every(v => !v));
    this.streak = n ? this.streak + 1 : 0;
    if (this.streak > this.bestStreak) this.bestStreak = this.streak;
    const pts = BlockForgeGame.scorePlacement(sh.cells.length, n, this.streak, boardEmpty && n > 0);
    this.score += pts; this.lines += n;
    if (n > this.bestClear) this.bestClear = n;
    if (this.score > this.highScore) { this.highScore = this.score; }

    const res = { slot, r, c, cells: sh.cells.length, lines: n, rows: lines.rows, cols: lines.cols, cleared: clearCells.length, points: pts, streak: this.streak, perfect: boardEmpty && n > 0, newPieces: false, gameOver: false, unlocked: [] };
    res.unlocked = this.updateRecord(res);

    if (this.tray.every(p => !p)) { this.deal(); res.newPieces = true; }
    const remaining = this.tray.filter(Boolean).map(p => p.shape);
    if (!BlockForgeGame.anyFit(this.grid, remaining)) { res.gameOver = true; }

    this.kb = null;
    this.renderBoard(); this.renderTray(); this.updateHUD();
    this.feedback(res, clearCells);
    if (res.gameOver) this.finish();
    return res;
  }

  updateRecord(res) {
    const R = this.record, fresh = [];
    R.lines += res.lines;
    if (this.score > R.best) R.best = this.score;
    if (this.bestStreak > R.bestStreak) R.bestStreak = this.bestStreak;
    if (res.lines > R.bestClear) R.bestClear = res.lines;
    const grant = id => { if (!R.ach[id]) { R.ach[id] = true; fresh.push(BF_ACH.find(a => a.id === id)); } };
    if (res.lines >= 1) grant('first');
    if (res.lines >= 3) grant('triple');
    if (res.streak >= 4) grant('streak');
    if (res.perfect) grant('slate');
    this.saveRecord();
    return fresh;
  }
  saveRecord() { BF_KIT.writeRecord(this.recordKey, 1, this.record); }

  finish() {
    this.setState('OVER');
    this.record.best = Math.max(this.record.best, this.score); this.saveRecord();
    this.sfx.seq([[392, 0.3, 0.2, 'triangle', 0.06], [311, 0.5, 0.2, 'triangle', 0.06], [247, 0.7, 0.35, 'triangle', 0.06], [196, 0.95, 0.5, 'sine', 0.06]]);
    this.later(() => { if (this.state === 'OVER') this.showPanel('over'); }, 900);
  }

  /* ---------- feedback ---------- */
  feedback(res, clearCells) {
    if (res.lines === 0) {
      this.sfx.tone(150, { f2: 110, dur: 0.1, type: 'triangle', vol: 0.09 }); this.sfx.noise({ dur: 0.05, freq: 700, vol: 0.03 });
    } else {
      const base = 380 + res.lines * 70;
      for (let i = 0; i < Math.min(4, res.lines + 1); i++) this.sfx.tone(base * Math.pow(1.26, i), { dur: 0.16, delay: i * 0.055, type: 'triangle', vol: 0.06 });
      this.sfx.noise({ dur: 0.22, freq: 2400, vol: 0.04 });
      if (res.streak >= 2) this.sfx.seq([[880, 0.18, 0.09, 'sine', 0.05], [1175, 0.26, 0.09, 'sine', 0.05], [1568, 0.34, 0.16, 'sine', 0.05]].slice(0, Math.min(3, res.streak)));
      if (res.perfect) this.sfx.seq([[523, 0.3, 0.1, 'triangle'], [659, 0.4, 0.1, 'triangle'], [784, 0.5, 0.1, 'triangle'], [1047, 0.6, 0.4, 'sine']]);
      this.root.classList.remove('bf-shake'); void this.root.offsetWidth;
      if (res.lines >= 2) this.root.classList.add('bf-shake');
      this.popText(res, clearCells);
      this.burstLines(res);
      this.later(() => { this.fading.clear(); this.renderBoard(); }, 520);
    }
    res.unlocked.forEach((a, i) => this.later(() => this.toast(a), 700 + i * 900));
    let msg = 'Placed. Score ' + this.score + '.';
    if (res.lines) msg = res.lines + (res.lines === 1 ? ' line' : ' lines') + ' cleared' + (res.streak >= 2 ? ', combo ' + res.streak : '') + '. Score ' + this.score + '.';
    if (res.gameOver) msg += ' No pieces fit. Game over.';
    BF_KIT.announce(this.live, msg);
  }

  popText(res) {
    if (!this.fxEl) return;
    const label = res.perfect ? 'CLEAN SLATE' : res.lines >= 4 ? 'QUAD+' : res.lines === 3 ? 'TRIPLE' : res.lines === 2 ? 'DOUBLE' : 'CLEAR';
    const el = document.createElement('div');
    el.className = 'bf-pop' + (res.lines >= 3 ? ' big' : '');
    el.innerHTML = '<b>' + label + '</b><span>+' + res.points + '</span>' + (res.streak >= 2 ? '<em>COMBO x' + res.streak + '</em>' : '');
    this.fxEl.appendChild(el);
    this.later(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 1300);
  }

  burstLines(res) {
    const wrap = this.boardEl.parentNode, cell = this.cellsEl.offsetWidth / BF_SIZE;
    const off = { x: this.cellsEl.offsetLeft + this.boardEl.offsetLeft, y: this.cellsEl.offsetTop + this.boardEl.offsetTop };
    let used = 0;
    const colors = ['#5ee7ff', '#8aa4ff', '#c9a7ff', '#ffc15e'];
    res.rows.forEach(r => { if (used++ < 3) BF_KIT.burst(wrap, off.x + cell * 5, off.y + cell * (r + 0.5), { count: 10, spread: cell * 4, colors, square: true }); });
    res.cols.forEach(c => { if (used++ < 3) BF_KIT.burst(wrap, off.x + cell * (c + 0.5), off.y + cell * 5, { count: 10, spread: cell * 4, colors, square: true }); });
  }

  toast(a) {
    const el = document.createElement('div'); el.className = 'bf-toast';
    el.innerHTML = '<span>ACHIEVEMENT</span><strong>' + BF_KIT.escapeHtml(a.name) + '</strong><em>' + BF_KIT.escapeHtml(a.text) + '</em>';
    this.root.appendChild(el); this.later(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 3200);
  }

  /* ---------- rendering ---------- */
  renderAll() { this.renderBoard(); this.renderTray(); this.updateHUD(); }

  renderBoard(preview) {
    const prev = preview || this.preview || null;
    for (let i = 0; i < this.cells.length; i++) {
      const r = Math.floor(i / BF_SIZE), c = i % BF_SIZE, v = this.grid[r][c], fade = !v && this.fading.has(i) ? this.fading.get(i) : 0, el = this.cells[i];
      let cls = 'bf-cell';
      if (v) cls += ' filled m' + v;
      else if (fade) cls += ' filled m' + fade + ' is-clearing';
      if (prev) {
        if (prev.cover.has(i)) cls += prev.ok ? ' ghost-ok m' + prev.mat : ' ghost-bad';
        if (prev.ok && prev.lineCells.has(i)) cls += ' will-clear';
      }
      if (this.kb && this.kb.cursorCells && this.kb.cursorCells.has(i)) cls += ' kb';
      if (el.className !== cls) el.className = cls;
      if (fade && !v) el.style.setProperty('--d', (Math.abs(r - 4.5) + Math.abs(c - 4.5)) * 14 + 'ms'); else if (el.style.getPropertyValue('--d')) el.style.removeProperty('--d');
    }
  }

  renderTray() {
    this.trayEl.innerHTML = '';
    this.tray.forEach((p, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'bf-slot' + (p ? '' : ' used'); b.setAttribute('data-slot', i);
      if (p) {
        const sh = p.shape;
        b.setAttribute('aria-label', 'Piece ' + (i + 1) + ', ' + sh.cells.length + ' blocks, ' + sh.w + ' wide by ' + sh.h + ' tall');
        b.innerHTML = this.pieceHtml(sh);
        b.classList.toggle('is-fit', true);
        b.classList.toggle('stuck', this.state === 'PLAYING' && !BlockForgeGame.fitsAnywhere(this.grid, sh));
      } else { b.disabled = true; b.setAttribute('aria-label', 'Piece ' + (i + 1) + ' already placed'); }
      this.trayEl.appendChild(b);
    });
  }

  pieceHtml(sh) {
    return '<span class="bf-piece" style="--pw:' + sh.w + ';--ph:' + sh.h + '">' + sh.cells.map(([r, c]) => '<i class="bf-blk m' + sh.mat + '" style="grid-row:' + (r + 1) + ';grid-column:' + (c + 1) + '"></i>').join('') + '</span>';
  }

  updateHUD() {
    if (this.highScoreEl) this.highScoreEl.textContent = BF_KIT.fmtNum(this.highScore);
    this.tweenScore();
  }
  tweenScore() {
    if (!this.scoreEl) return;
    const to = this.score;
    if (this.tweenId) { cancelAnimationFrame(this.tweenId); this.tweenId = null; }
    if (BF_KIT.reducedMotion() || to <= this.shownScore || typeof requestAnimationFrame !== 'function') { this.shownScore = to; this.scoreEl.textContent = BF_KIT.fmtNum(to); return; }
    const from = this.shownScore, t0 = performance.now(), dur = 380;
    this.scoreEl.classList.remove('bump'); void this.scoreEl.offsetWidth; this.scoreEl.classList.add('bump');
    const step = t => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      this.shownScore = Math.round(from + (to - from) * e);
      this.scoreEl.textContent = BF_KIT.fmtNum(this.shownScore);
      this.tweenId = k < 1 && !this.destroyed ? requestAnimationFrame(step) : null;
    };
    this.tweenId = requestAnimationFrame(step);
  }

  /** Preview of placing `shape` at r,c: covered cells, validity and which lines would clear. */
  makePreview(shape, r, c) {
    const ok = BlockForgeGame.canPlace(this.grid, shape, r, c);
    const cover = new Set();
    shape.cells.forEach(([dr, dc]) => { const rr = r + dr, cc = c + dc; if (rr >= 0 && cc >= 0 && rr < BF_SIZE && cc < BF_SIZE) cover.add(rr * BF_SIZE + cc); });
    const lineCells = new Set();
    if (ok) {
      const g = this.grid.map(row => row.slice());
      shape.cells.forEach(([dr, dc]) => { g[r + dr][c + dc] = 1; });
      BlockForgeGame.cellsOfLines(BlockForgeGame.findFullLines(g)).forEach(([rr, cc]) => lineCells.add(rr * BF_SIZE + cc));
    }
    return { ok, cover, lineCells, mat: shape.mat, r, c };
  }

  /* ---------- drag and drop ---------- */
  dragStart(e) {
    if (this.state !== 'PLAYING' || this.drag) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const slotEl = e.target.closest && e.target.closest('.bf-slot');
    if (!slotEl || slotEl.disabled) return;
    const slot = +slotEl.getAttribute('data-slot'), piece = this.tray[slot];
    if (!piece) return;
    e.preventDefault();
    this.sfx.unlock();
    this.kb = null;
    const sh = piece.shape;
    const gridRect = this.cellsEl.getBoundingClientRect();
    const rootRect = this.root.getBoundingClientRect();
    const sx = rootRect.width / this.root.offsetWidth || 1;
    const cellCss = this.cellsEl.offsetWidth / BF_SIZE;
    this.dragEl.innerHTML = this.pieceHtml(sh);
    this.dragEl.style.setProperty('--dc', cellCss + 'px');
    this.dragEl.classList.add('on');
    slotEl.classList.add('lifted');
    this.drag = { slot, shape: sh, pointerId: e.pointerId, slotEl, touch: e.pointerType !== 'mouse', sx, cellScreen: gridRect.width / BF_SIZE, cellCss, w: sh.w, h: sh.h };
    this.sfx.tone(520, { f2: 700, dur: 0.05, vol: 0.03, type: 'triangle' });
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    this.dragMove(e);
  }

  dragPoint(e) {
    const d = this.drag, gridRect = this.cellsEl.getBoundingClientRect(), rootRect = this.root.getBoundingClientRect();
    const lift = d.touch ? Math.min(d.cellScreen * 2.2, 96) : d.cellScreen * 0.4;
    const cx = e.clientX, cy = e.clientY - lift;
    const dw = d.w * d.cellScreen, dh = d.h * d.cellScreen;
    const tlx = cx - dw / 2, tly = cy - dh / 2;
    const col = Math.round((tlx - gridRect.left) / d.cellScreen), row = Math.round((tly - gridRect.top) / d.cellScreen);
    return { tlx, tly, row, col, rootRect };
  }

  dragMove(e) {
    const d = this.drag;
    if (!d || (e.pointerId !== undefined && e.pointerId !== d.pointerId)) return;
    const p = this.dragPoint(e);
    this.dragEl.style.transform = 'translate(' + ((p.tlx - p.rootRect.left) / d.sx) + 'px,' + ((p.tly - p.rootRect.top) / d.sx) + 'px)';
    const near = p.row > -d.h && p.col > -d.w && p.row < BF_SIZE && p.col < BF_SIZE;
    this.preview = near ? this.makePreview(d.shape, p.row, p.col) : null;
    d.target = near ? { r: p.row, c: p.col } : null;
    this.renderBoard();
  }

  dragEnd(e) {
    const d = this.drag;
    if (!d || (e.pointerId !== undefined && e.pointerId !== d.pointerId)) return;
    window.removeEventListener('pointermove', this.onMove); window.removeEventListener('pointerup', this.onUp); window.removeEventListener('pointercancel', this.onUp);
    const cancelled = e.type === 'pointercancel';
    let placed = false;
    if (!cancelled && d.target) {
      placed = !!this.tryPlace(d.slot, d.target.r, d.target.c);
      if (!placed && BlockForgeGame.canPlace(this.grid, d.shape, d.target.r, d.target.c) === false) this.rejectFeedback();
    }
    this.drag = null; this.preview = null;
    this.dragEl.classList.remove('on'); this.dragEl.style.transform = ''; this.dragEl.innerHTML = '';
    if (d.slotEl) d.slotEl.classList.remove('lifted');
    if (!placed) this.renderBoard();
  }

  cancelDrag() {
    if (!this.drag) return;
    window.removeEventListener('pointermove', this.onMove); window.removeEventListener('pointerup', this.onUp); window.removeEventListener('pointercancel', this.onUp);
    if (this.drag.slotEl) this.drag.slotEl.classList.remove('lifted');
    this.drag = null; this.preview = null;
    if (this.dragEl) { this.dragEl.classList.remove('on'); this.dragEl.innerHTML = ''; this.dragEl.style.transform = ''; }
  }

  rejectFeedback() {
    this.sfx.tone(200, { f2: 140, dur: 0.14, type: 'square', vol: 0.03 });
    if (!BF_KIT.reducedMotion()) { this.boardEl.classList.remove('bf-deny'); void this.boardEl.offsetWidth; this.boardEl.classList.add('bf-deny'); }
  }

  /* ---------- keyboard ---------- */
  handleKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const k = e.key;
    if (this.state === 'PAUSED') { if ((k === 'p' || k === 'P' || k === 'Escape') && !e.repeat) this.resume(); return; }
    if (this.state !== 'PLAYING') return;
    if (this.kb) {
      const sh = this.tray[this.kb.slot] && this.tray[this.kb.slot].shape;
      if (!sh) { this.kb = null; return; }
      const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], w: [-1, 0], s: [1, 0], a: [0, -1], d: [0, 1] }[k];
      if (mv) { e.preventDefault(); this.kb.r = Math.max(0, Math.min(BF_SIZE - sh.h, this.kb.r + mv[0])); this.kb.c = Math.max(0, Math.min(BF_SIZE - sh.w, this.kb.c + mv[1])); this.showKbGhost(); return; }
      if (k === 'Enter' || k === ' ') { e.preventDefault(); const kb = this.kb; if (!this.tryPlace(kb.slot, kb.r, kb.c)) { this.rejectFeedback(); BF_KIT.announce(this.live, 'That piece does not fit there.'); } return; }
      if (k === 'Escape') { e.preventDefault(); this.cancelKb(); return; }
    }
    if (/^[1-3]$/.test(k) && !e.repeat) { e.preventDefault(); this.pickSlot(+k - 1); return; }
    if (e.repeat) return;
    if (k === 'p' || k === 'P' || k === 'Escape') this.pause();
    else if (k === 'r' || k === 'R') this.start();
    else if ((k === 'Enter' || k === ' ') && e.target && e.target.classList && e.target.classList.contains('bf-slot')) { e.preventDefault(); this.pickSlot(+e.target.getAttribute('data-slot')); }
  }

  pickSlot(i) {
    const p = this.tray[i];
    if (!p) return;
    this.sfx.unlock();
    // start where the piece fits first, near the middle
    let best = null;
    for (let r = 0; r <= BF_SIZE - p.shape.h && !best; r++) for (let c = 0; c <= BF_SIZE - p.shape.w; c++) if (BlockForgeGame.canPlace(this.grid, p.shape, r, c)) { best = { r, c }; break; }
    const mid = { r: Math.floor((BF_SIZE - p.shape.h) / 2), c: Math.floor((BF_SIZE - p.shape.w) / 2) };
    const start = BlockForgeGame.canPlace(this.grid, p.shape, mid.r, mid.c) ? mid : (best || mid);
    this.kb = { slot: i, r: start.r, c: start.c };
    this.trayEl.querySelectorAll('.bf-slot').forEach((s, j) => s.classList.toggle('picked', j === i));
    this.showKbGhost();
    BF_KIT.announce(this.live, 'Piece ' + (i + 1) + ' selected. Arrow keys move it, Enter places it, Escape cancels.');
  }

  showKbGhost() {
    const kb = this.kb, sh = this.tray[kb.slot].shape;
    this.preview = this.makePreview(sh, kb.r, kb.c);
    kb.cursorCells = new Set();
    this.renderBoard();
    BF_KIT.announce(this.live, 'Row ' + (kb.r + 1) + ', column ' + (kb.c + 1) + (this.preview.ok ? '' : ', blocked'));
  }
  cancelKb() { this.kb = null; this.preview = null; this.trayEl.querySelectorAll('.bf-slot').forEach(s => s.classList.remove('picked')); this.renderBoard(); }

  /* ---------- overlays ---------- */
  show(html, focus) { this.overlay.innerHTML = html; BF_KIT.openDialog(this.overlay, focus || '.bf-go'); }
  sbox(l, v) { return '<div class="bf-sbox"><span>' + l + '</span><b>' + v + '</b></div>'; }

  showPanel(kind) {
    const E = BF_KIT.fmtNum, R = this.record;
    if (kind === 'intro') {
      this.show(`<div class="bf-panel"><p class="bf-kicker">Puzzle 04</p><h2 id="block-ov-title" class="bf-title">BlockForge</h2>
        <p class="bf-lede">Drag three pieces onto the board. Fill a row or column to melt it away, and chain clears for combos.</p>
        <div class="bf-sgrid">${this.sbox('Best score', E(this.highScore))}${this.sbox('Lines cleared', E(R.lines))}${this.sbox('Best combo', R.bestStreak || '-')}</div>
        <ul class="bf-ach">${BF_ACH.map(a => '<li class="' + (R.ach[a.id] ? 'on' : '') + '" title="' + BF_KIT.escapeHtml(a.text) + '">' + a.name + '</li>').join('')}</ul>
        <div class="bf-actions"><button id="block-btn-play" class="bf-go" data-act="play" type="button">Play</button><button class="bf-ghost" data-act="help" type="button">How to play</button><button class="bf-ghost" data-act="sound" type="button">${this.soundLabel()}</button></div>
        <button class="bf-link" id="block-btn-classic" data-act="classic" type="button">Looking for falling blocks? Play Classic Drop</button></div>`);
    } else if (kind === 'help') {
      this.show(`<div class="bf-panel"><p class="bf-kicker">How to play</p><h2 id="block-ov-title" class="bf-title sm">Forge the lines</h2>
        <ul class="bf-how"><li>Drag a piece from the tray onto the board. Pieces cannot rotate and must fit on empty cells.</li><li>Full rows and columns clear. Clearing on back-to-back pieces builds a combo.</li><li>Keyboard: press 1, 2 or 3 to pick a piece, arrows to move, Enter to place, Esc to cancel.</li><li>The game ends when none of the pieces left in the tray fits anywhere.</li></ul>
        <div class="bf-actions"><button class="bf-go" data-act="back" type="button">Got it</button></div></div>`);
    } else if (kind === 'pause') {
      this.show(`<div class="bf-panel"><p class="bf-kicker">Paused</p><h2 id="block-ov-title" class="bf-title sm">Take a breath</h2>
        <div class="bf-sgrid two">${this.sbox('Score', E(this.score))}${this.sbox('Best', E(this.highScore))}</div>
        <div class="bf-actions col"><button class="bf-go" data-act="resume" type="button">Resume</button><button class="bf-ghost" data-act="restart" type="button">Restart</button><button class="bf-ghost" data-act="help" type="button">Instructions</button><button class="bf-ghost" data-act="sound" type="button">${this.soundLabel()}</button><button class="bf-ghost" data-act="menu" type="button">Main menu</button></div></div>`);
    } else if (kind === 'over') {
      const isBest = this.score > 0 && this.score > this.bestAtStart;
      this.show(`<div class="bf-panel bf-over"><p class="bf-kicker">${isBest ? 'New personal best' : 'No piece fits'}</p><h2 id="block-ov-title" class="bf-title">Board locked</h2>
        <div class="bf-sgrid">${this.sbox('Final score', E(this.score))}${this.sbox('Best', E(this.highScore))}${this.sbox('Lines', this.lines)}</div>
        <p class="bf-extra">Best combo x${this.bestStreak || 0} · biggest clear ${this.bestClear || 0} line${this.bestClear === 1 ? '' : 's'} · ${this.moves} pieces placed</p>
        <div class="bf-actions"><button id="block-btn-again" class="bf-go" data-act="again" type="button">Play again</button><button class="bf-ghost" data-act="menu" type="button">Main menu</button></div></div>`);
    }
  }

  destroy() {
    this.destroyed = true;
    if (this.unwatchSound) this.unwatchSound();
    window.removeEventListener('keydown', this.onKeyDown);
    this.cancelDrag();
    if (this.tweenId) cancelAnimationFrame(this.tweenId);
    this.timers.forEach(t => clearTimeout(t)); this.timers.clear();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { BlockForgeGame, BF_SHAPES, BF_SIZE, BF_ACH };
}
