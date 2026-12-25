/**
 * Tic-Tac-Toe: Neon Arena
 *
 * Pure rules + AI are static methods (no DOM, injectable rng) so they can be tested exhaustively:
 *   TicTacToeGame.winnerOf / isFull / chooseMove / bestMoves
 *
 * Three AI levels with genuinely different behaviour:
 *   easy   : random legal move; only 30% of the time does it even take a win that is on the board.
 *            It never blocks, so it loses to any simple two-in-a-row threat.
 *   medium : wins when it can, blocks when it must, prefers centre / corners, but it does not
 *            look ahead (a fork beats it) and slips to a random move 12% of the time.
 *   hard   : full minimax over the whole game tree (memoised). It never loses.
 *
 * Storage: arcade_ttt_v2  { v:1, vs:{easy|medium|hard:{w,l,d}}, duels, bestStreak, ach:{} }
 */
const TT_KIT = (typeof module !== 'undefined' && module.exports) ? require('./puzzle-kit.js') : window.PuzzleKit;

const TTT_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const TTT_ACH = [
  { id: 'first', name: 'First Blood', text: 'Win a round against the AI' },
  { id: 'medium', name: 'Arena Regular', text: 'Beat the Medium AI' },
  { id: 'wall', name: 'The Wall', text: 'Draw a round against the Hard AI' },
  { id: 'streak', name: 'Hat Trick', text: 'Win 3 rounds in a row against the AI' }
];
const TTT_DIFFS = {
  easy: { label: 'Easy', note: 'Plays at random. A relaxed warm-up.' },
  medium: { label: 'Medium', note: 'Blocks and attacks, but misses forks.' },
  hard: { label: 'Hard', note: 'Perfect play. It cannot be beaten.' }
};

class TicTacToeGame {
  /* ===================== pure rules + AI ===================== */
  static winnerOf(board) {
    for (const line of TTT_LINES) {
      const [a, b, c] = line;
      if (board[a] && board[a] === board[b] && board[a] === board[c]) return { winner: board[a], line: line.slice() };
    }
    return null;
  }
  static isFull(board) { return board.every(c => c !== null); }
  static empties(board) { const o = []; board.forEach((c, i) => { if (c === null) o.push(i); }); return o; }
  static other(p) { return p === 'X' ? 'O' : 'X'; }

  /** Value of `board` for `me`: positive = me winning, faster wins score higher. Memoised. */
  static solve(board, player, me, memo) {
    const w = TicTacToeGame.winnerOf(board);
    const left = board.filter(c => c === null).length;
    if (w) return w.winner === me ? 1 + left : -(1 + left);
    if (left === 0) return 0;
    const key = board.map(c => c || '-').join('') + player;   // null must not collapse to ''
    if (memo.has(key)) return memo.get(key);
    const opp = TicTacToeGame.other(player);
    let best = player === me ? -Infinity : Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i] !== null) continue;
      board[i] = player;
      const s = TicTacToeGame.solve(board, opp, me, memo);
      board[i] = null;
      if (player === me ? s > best : s < best) best = s;
    }
    memo.set(key, best);
    return best;
  }

  /** All optimal moves for `player` (perfect play). */
  static bestMoves(board, player) {
    const b = board.slice(), memo = new Map(), opp = TicTacToeGame.other(player);
    let best = -Infinity, moves = [];
    for (let i = 0; i < 9; i++) {
      if (b[i] !== null) continue;
      b[i] = player;
      const s = TicTacToeGame.solve(b, opp, player, memo);
      b[i] = null;
      if (s > best) { best = s; moves = [i]; } else if (s === best) moves.push(i);
    }
    return { score: best, moves };
  }

  /** A square where `player` completes a line right now, or -1. */
  static findWin(board, player) {
    for (const [a, b, c] of TTT_LINES) {
      const cells = [a, b, c], mine = cells.filter(i => board[i] === player).length, empty = cells.filter(i => board[i] === null);
      if (mine === 2 && empty.length === 1) return empty[0];
    }
    return -1;
  }

  /** Pick a move for `player` at `difficulty`. rng is injectable for tests. */
  static chooseMove(board, player, difficulty, rng) {
    rng = rng || Math.random;
    const empty = TicTacToeGame.empties(board);
    if (!empty.length) return -1;
    const pick = arr => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
    const opp = TicTacToeGame.other(player);
    if (difficulty === 'easy') {
      const win = TicTacToeGame.findWin(board, player);
      if (win !== -1 && rng() < 0.3) return win;
      return pick(empty);
    }
    if (difficulty === 'medium') {
      if (rng() < 0.12) return pick(empty);                  // occasional slip
      const win = TicTacToeGame.findWin(board, player); if (win !== -1) return win;
      const block = TicTacToeGame.findWin(board, opp); if (block !== -1) return block;
      if (board[4] === null) return 4;
      const corners = [0, 2, 6, 8].filter(i => board[i] === null); if (corners.length) return pick(corners);
      return pick(empty);
    }
    return pick(TicTacToeGame.bestMoves(board, player).moves);   // hard: perfect play
  }

  /* ===================== game ===================== */
  constructor(container, sound) {
    this.container = container;
    this.sound = sound;
    this.sfx = new TT_KIT.Sfx(sound);
    this.recordKey = 'arcade_ttt_v2';
    this.record = TT_KIT.readRecord(this.recordKey, 1, { vs: { easy: { w: 0, l: 0, d: 0 }, medium: { w: 0, l: 0, d: 0 }, hard: { w: 0, l: 0, d: 0 } }, duels: 0, bestStreak: 0, ach: {} });

    this.board = Array(9).fill(null);
    this.currentPlayer = 'X';
    this.starter = 'X';
    this.mode = 'ai';             // 'ai' | '2p'
    this.difficulty = 'hard';     // 'easy' | 'medium' | 'hard'
    this.gameOver = false;
    this.winningCombo = null;
    this.winningCombos = TTT_LINES;
    this.state = 'LOBBY';         // LOBBY | PLAYING | PAUSED | OVER
    this.stats = { xWins: 0, oWins: 0, ties: 0 };
    this.history = [];
    this.round = 1;
    this.streak = 0;
    this.rng = Math.random;
    this.aiDelay = 420;
    this.aiTimer = null;
    this.aiDeferred = false;
    this.roundId = 0;
    this.timers = new Set();
    this.destroyed = false;
    this.keyHandler = this.onKey.bind(this);
  }

  later(fn, ms) {
    const t = setTimeout(() => { this.timers.delete(t); if (!this.destroyed) fn(); }, ms);
    this.timers.add(t);
    return t;
  }

  /* ---------- DOM ---------- */
  init() {
    const I = TT_KIT.icon;
    this.container.innerHTML = `
      <div class="ttt-root" data-state="LOBBY" data-turn="X">
        <div class="ttt-bg" aria-hidden="true"></div>
        <header class="ttt-top">
          <div class="ttt-brand"><span class="ttt-brand-mark" aria-hidden="true"><i></i><b></b></span><span>NEON ARENA</span></div>
          <div class="ttt-top-btns">
            <button id="ttt-btn-sound" class="ttt-ibtn" type="button"></button>
            <button id="ttt-btn-menu" class="ttt-ibtn" type="button" aria-label="Open menu" title="Menu (Esc)">${I('pause', 18)}</button>
          </div>
        </header>
        <section class="ttt-score" aria-label="Scoreboard">
          <div class="ttt-pcard x" id="ttt-card-x"><span class="ttt-sym">${this.symbolSvg('X', 'sm')}</span><span class="ttt-pname" id="ttt-name-x">Player X</span><span id="ttt-x-score" class="ttt-pscore">0</span></div>
          <div class="ttt-mid"><span class="ttt-round" id="ttt-round">ROUND 1</span><span class="ttt-ties">DRAWS <b id="ttt-ties-score">0</b></span></div>
          <div class="ttt-pcard o" id="ttt-card-o"><span class="ttt-sym">${this.symbolSvg('O', 'sm')}</span><span class="ttt-pname" id="ttt-name-o">Player O</span><span id="ttt-o-score" class="ttt-pscore">0</span></div>
        </section>
        <div class="ttt-status" role="status" aria-live="polite"><span id="ttt-status-text">PLAYER X'S TURN</span></div>
        <div class="ttt-frame">
          <i class="ttt-corner tl"></i><i class="ttt-corner tr"></i><i class="ttt-corner bl"></i><i class="ttt-corner br"></i>
          <div id="ttt-board" class="ttt-board" role="grid" aria-label="Tic-tac-toe board. Arrow keys move, Enter places, or press 1 to 9."></div>
          <svg id="ttt-winline" class="ttt-winline" viewBox="0 0 300 300" aria-hidden="true"><line x1="0" y1="0" x2="0" y2="0" pathLength="1"/></svg>
        </div>
        <div class="ttt-dock">
          <div class="ttt-hist" id="ttt-history" aria-label="Session history"></div>
          <div class="ttt-actions" id="ttt-actions">
            <button id="ttt-btn-reset" class="ttt-btn" type="button" title="Restart this round (R)">${I('restart', 18)}<span>Restart round</span></button>
          </div>
        </div>
        <div id="ttt-overlay" class="ttt-overlay" role="dialog" aria-modal="true" aria-labelledby="ttt-ov-title"></div>
      </div>`;
    const q = s => this.container.querySelector(s);
    this.root = q('.ttt-root');
    this.boardEl = q('#ttt-board');
    this.statusEl = q('#ttt-status-text');
    this.overlay = q('#ttt-overlay');
    this.winSvg = q('#ttt-winline');
    this.histEl = q('#ttt-history');
    this.actionsEl = q('#ttt-actions');
    this.btnSound = q('#ttt-btn-sound');

    for (let i = 0; i < 9; i++) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ttt-cell'; b.setAttribute('data-index', i); b.setAttribute('role', 'gridcell');
      b.tabIndex = i === 4 ? 0 : -1;
      this.boardEl.appendChild(b);
    }
    this.cells = Array.from(this.boardEl.children);
    this.boardEl.addEventListener('click', e => {
      const c = e.target.closest && e.target.closest('.ttt-cell');
      if (c) { this.sfx.unlock(); this.makeMove(+c.getAttribute('data-index'), true); }
    });
    q('#ttt-btn-reset').addEventListener('click', () => { this.sfx.unlock(); this.start(); });
    q('#ttt-btn-menu').addEventListener('click', () => this.openMenu());
    this.btnSound.addEventListener('click', () => this.toggleSound());
    TT_KIT.paintSoundButton(this.btnSound, this.sound ? !!this.sound.enabled : true);
    this.unwatchSound = TT_KIT.watchSound(this.btnSound, this.sound, () => { const b = this.overlay.querySelector('[data-act="sound"]'); if (b) b.textContent = this.soundLabel(); });
    this.overlay.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-act]');
      if (!b) return;
      this.onAction(b.getAttribute('data-act'), b);
    });
    this.actionsEl.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-act]');
      if (b) this.onAction(b.getAttribute('data-act'), b);
    });
    window.addEventListener('keydown', this.keyHandler);
    this.resetBoardState();
    this.render();
    this.showLobby();
  }

  symbolSvg(p, size) {
    if (p === 'X') return '<svg class="ttt-svg ' + (size || '') + '" viewBox="0 0 100 100" aria-hidden="true"><path class="s1" pathLength="1" d="M23 23 77 77"/><path class="s2" pathLength="1" d="M77 23 23 77"/></svg>';
    return '<svg class="ttt-svg ' + (size || '') + '" viewBox="0 0 100 100" aria-hidden="true"><circle class="s1" pathLength="1" cx="50" cy="50" r="29"/></svg>';
  }

  toggleSound() {
    TT_KIT.toggleSharedSound(this.sound);
    TT_KIT.paintSoundButton(this.btnSound, this.sound ? !!this.sound.enabled : true);
    this.sfx.unlock(); this.sfx.tone(520, { dur: 0.08 });
    const b = this.overlay.querySelector('[data-act="sound"]');
    if (b) b.textContent = this.soundLabel();
  }
  soundLabel() { return this.sound && !this.sound.enabled ? 'Sound: off' : 'Sound: on'; }

  /* ---------- input ---------- */
  onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const k = e.key;
    if (this.state === 'PLAYING' || this.state === 'OVER') {
      if (/^[1-9]$/.test(k) && this.state === 'PLAYING') { e.preventDefault(); this.sfx.unlock(); this.makeMove(+k - 1, true); return; }
      const inBoard = e.target && e.target.classList && e.target.classList.contains('ttt-cell');
      if (inBoard && k.indexOf('Arrow') === 0) {
        e.preventDefault();
        const i = +e.target.getAttribute('data-index');
        let r = Math.floor(i / 3), c = i % 3;
        if (k === 'ArrowUp') r = (r + 2) % 3; else if (k === 'ArrowDown') r = (r + 1) % 3; else if (k === 'ArrowLeft') c = (c + 2) % 3; else c = (c + 1) % 3;
        this.focusCell(r * 3 + c);
        return;
      }
      if (e.repeat) return;
      if (k === 'r' || k === 'R') this.start();
      else if ((k === 'n' || k === 'N') && this.state === 'OVER') this.nextRound();
      else if (k === 'Escape' || k === 'p' || k === 'P') this.openMenu();
    } else if (this.state === 'PAUSED' && (k === 'Escape' || k === 'p' || k === 'P') && !e.repeat) {
      this.onAction('resume');
    }
  }

  focusCell(i) {
    this.cells.forEach((c, j) => { c.tabIndex = j === i ? 0 : -1; });
    try { this.cells[i].focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }

  onAction(act, el) {
    this.sfx.unlock();
    if (act !== 'sound') this.sfx.tone(470, { dur: 0.05, vol: 0.04, type: 'triangle' });
    switch (act) {
      case 'mode-ai': this.lobbyFocus = '#ttt-mode-ai'; this.setMode('ai'); break;
      case 'mode-2p': this.lobbyFocus = '#ttt-mode-2p'; this.setMode('2p'); break;
      case 'diff': this.lobbyFocus = '.ttt-diff.on'; this.setDifficulty(el.getAttribute('data-diff')); break;
      case 'enter': this.enterArena(); break;
      case 'resume': this.resume(); break;
      case 'next': this.nextRound(); break;
      case 'restart-round': this.hideOverlay(false); this.setState('PLAYING'); this.start(); break;
      case 'restart-match': this.restartMatch(); break;
      case 'reset-scores': this.resetScores(); break;
      case 'help': this.showHelp(); break;
      case 'back': this.state === 'LOBBY' ? this.showLobby() : this.openMenu(true); break;
      case 'lobby': this.cancelPendingAiMove(); this.setState('LOBBY'); this.showLobby(); break;
      case 'sound': this.toggleSound(); break;
      default: break;
    }
  }

  setState(s) { this.state = s; if (this.root) this.root.setAttribute('data-state', s); }

  setMode(m) {
    if (m !== 'ai' && m !== '2p') return;
    this.cancelPendingAiMode();
    this.mode = m;
    if (this.state === 'LOBBY') this.showLobby(true);
  }
  cancelPendingAiMode() { this.cancelPendingAiMove(); }
  setDifficulty(d) {
    if (!TTT_DIFFS[d]) return;
    this.cancelPendingAiMove();
    this.difficulty = d;
    if (this.state === 'LOBBY') this.showLobby(true);
  }

  enterArena() {
    this.resetScoresQuiet();
    this.history = [];
    this.round = 1;
    this.starter = 'X';
    this.streak = 0;
    this.hideOverlay(false);
    this.setState('PLAYING');
    this.start();
    if (this.mode === '2p') { this.record.duels++; this.saveRecord(); }
    this.sfx.seq([[330, 0, 0.1, 'triangle'], [495, 0.08, 0.1, 'triangle'], [660, 0.16, 0.18, 'sine']]);
  }

  /* ---------- rounds ---------- */
  cancelPendingAiMove() {
    if (this.aiTimer) { clearTimeout(this.aiTimer); this.timers.delete(this.aiTimer); this.aiTimer = null; }
    this.aiDeferred = false;
    this.roundId++;
  }

  resetBoardState() {
    this.board = Array(9).fill(null);
    this.gameOver = false;
    this.winningCombo = null;
    this.currentPlayer = this.starter;
  }

  /** Restart the current round (starter unchanged). */
  start() {
    this.cancelPendingAiMove();
    this.resetBoardState();
    if (this.state === 'OVER' || this.state === 'LOBBY') this.setState('PLAYING');
    this.hideOverlay(false);
    this.render();
    this.setActions('play');
    this.scheduleAiIfNeeded();
    this.focusCell(4);
  }

  /** After a finished round: swap who starts, new board, same match. */
  nextRound() {
    this.starter = TicTacToeGame.other(this.starter);
    this.round++;
    this.setState('PLAYING');
    this.start();
  }

  resetScoresQuiet() { this.stats = { xWins: 0, oWins: 0, ties: 0 }; this.streak = 0; }
  resetScores() {
    this.resetScoresQuiet(); this.history = []; this.round = 1;
    this.render();
    this.openMenu(true);
  }
  restartMatch() {
    this.resetScoresQuiet(); this.history = []; this.round = 1; this.starter = 'X';
    this.setState('PLAYING');
    this.start();
  }

  scheduleAiIfNeeded() {
    if (this.mode !== 'ai' || this.gameOver || this.currentPlayer !== 'O' || this.state !== 'PLAYING') return;
    const id = this.roundId;
    this.aiTimer = this.later(() => {
      this.aiTimer = null;
      if (id !== this.roundId) return;
      this.makeAiMove();
    }, this.aiDelay);
  }

  makeAiMove() {
    if (this.gameOver || this.mode !== 'ai' || this.currentPlayer !== 'O') return;
    const move = TicTacToeGame.chooseMove(this.board, 'O', this.difficulty, this.rng);
    if (move !== -1 && move !== null) this.makeMove(move, false);
  }

  /* Instance wrappers kept from the original API */
  getRandomMove() { const e = TicTacToeGame.empties(this.board); return e.length ? e[Math.floor(this.rng() * e.length)] : -1; }
  getBestMove(player) { const r = TicTacToeGame.bestMoves(this.board, player || 'O'); return r.moves.length ? r.moves[0] : -1; }
  minimax(board, depth, isMax) { return TicTacToeGame.solve(board.slice(), isMax ? 'O' : 'X', 'O', new Map()); }
  getWinningCombo(board) { const w = TicTacToeGame.winnerOf(board || this.board); return w ? w.line : null; }
  checkWinner(board) { const w = TicTacToeGame.winnerOf(board || this.board); return w ? w.winner : null; }
  isBoardFull(board) { return TicTacToeGame.isFull(board || this.board); }

  makeMove(index, byHuman) {
    if (this.state !== 'PLAYING' || this.gameOver || this.board[index] !== null) return false;
    // humans cannot play the computer's turn
    if (byHuman && this.mode === 'ai' && this.currentPlayer !== 'X') return false;
    const p = this.currentPlayer;
    this.board[index] = p;
    this.placedIndex = index;
    this.playPlace(p);

    const w = TicTacToeGame.winnerOf(this.board);
    if (w) { this.winningCombo = w.line; this.gameOver = true; this.render(); this.handleGameEnd(p); return true; }
    if (TicTacToeGame.isFull(this.board)) { this.gameOver = true; this.render(); this.handleGameEnd('draw'); return true; }
    this.currentPlayer = TicTacToeGame.other(p);
    this.render();
    this.sfx.tone(this.currentPlayer === 'X' ? 740 : 620, { dur: 0.04, vol: 0.025, delay: 0.05 });
    this.scheduleAiIfNeeded();
    return true;
  }

  handleGameEnd(result) {
    this.setState('OVER');
    this.cancelPendingAiMoveKeepRound();
    if (result === 'X') this.stats.xWins++; else if (result === 'O') this.stats.oWins++; else this.stats.ties++;
    this.history.push({ r: this.round, res: result === 'draw' ? 'D' : result });
    const unlocked = this.updateRecord(result);
    this.render();
    this.setActions('over', result);
    this.playResult(result);
    if (result !== 'draw') this.celebrate(result);
    unlocked.forEach((a, i) => this.later(() => this.toast(a), 900 + i * 900));
    return unlocked;
  }
  cancelPendingAiMoveKeepRound() { if (this.aiTimer) { clearTimeout(this.aiTimer); this.timers.delete(this.aiTimer); this.aiTimer = null; } }

  /* ---------- progression ---------- */
  updateRecord(result) {
    const fresh = [];
    const grant = id => { if (!this.record.ach[id]) { this.record.ach[id] = true; fresh.push(TTT_ACH.find(a => a.id === id)); } };
    if (this.mode === 'ai') {
      const v = this.record.vs[this.difficulty];
      if (result === 'X') { v.w++; this.streak++; grant('first'); if (this.difficulty === 'medium' || this.difficulty === 'hard') grant('medium'); }
      else if (result === 'O') { v.l++; this.streak = 0; }
      else { v.d++; this.streak = 0; if (this.difficulty === 'hard') grant('wall'); }
      if (this.streak >= 3) grant('streak');
      if (this.streak > this.record.bestStreak) this.record.bestStreak = this.streak;
    }
    this.saveRecord();
    return fresh;
  }
  saveRecord() { TT_KIT.writeRecord(this.recordKey, 1, this.record); }

  /* ---------- sound ---------- */
  playPlace(p) {
    if (p === 'X') { this.sfx.tone(880, { f2: 620, dur: 0.07, type: 'square', vol: 0.035 }); this.sfx.noise({ dur: 0.04, freq: 4000, vol: 0.02 }); }
    else { this.sfx.tone(360, { f2: 280, dur: 0.1, type: 'sine', vol: 0.07 }); this.sfx.tone(720, { dur: 0.05, delay: 0.01, vol: 0.02 }); }
  }
  playResult(result) {
    const humanWon = this.mode === '2p' || result === 'X';
    if (result === 'draw') this.sfx.seq([[392, 0, 0.16, 'triangle'], [392, 0.18, 0.2, 'triangle']]);
    else if (humanWon) this.sfx.seq([[523, 0, 0.12, 'triangle'], [659, 0.1, 0.12, 'triangle'], [784, 0.2, 0.12, 'triangle'], [1047, 0.3, 0.35, 'sine']]);
    else this.sfx.seq([[330, 0, 0.18, 'triangle'], [294, 0.16, 0.18, 'triangle'], [247, 0.32, 0.35, 'sine']]);
  }

  celebrate(winner) {
    const host = this.container.querySelector('.ttt-frame');
    if (!host || !this.winningCombo) return;
    const w = host.getBoundingClientRect();
    const mid = this.winningCombo[1];
    const x = ((mid % 3) + 0.5) / 3 * w.width, y = (Math.floor(mid / 3) + 0.5) / 3 * w.height;
    TT_KIT.burst(host, x, y, { count: 14, spread: 80, colors: winner === 'X' ? ['#5ee7ff', '#8aa4ff', '#e8fbff'] : ['#ffb86b', '#ff8a5c', '#fff0d9'] });
  }

  toast(a) {
    if (!a) return;
    const el = document.createElement('div');
    el.className = 'ttt-toast';
    el.innerHTML = '<span>ACHIEVEMENT</span><strong>' + TT_KIT.escapeHtml(a.name) + '</strong><em>' + TT_KIT.escapeHtml(a.text) + '</em>';
    this.root.appendChild(el);
    this.later(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 3200);
  }

  /* ---------- rendering ---------- */
  names() {
    return this.mode === 'ai'
      ? { X: 'You', O: 'AI · ' + TTT_DIFFS[this.difficulty].label }
      : { X: 'Player 1', O: 'Player 2' };
  }

  statusText() {
    if (this.gameOver) {
      if (!this.winningCombo) return 'DRAW!';
      const w = this.board[this.winningCombo[0]];
      return w + ' WINS!';
    }
    if (this.mode === 'ai' && this.currentPlayer === 'O') return 'COMPUTER THINKING...';
    return "PLAYER " + this.currentPlayer + "'S TURN";
  }

  render() {
    if (!this.cells) return;
    const nm = this.names();
    const set = (id, v) => { const e = this.container.querySelector(id); if (e) e.textContent = v; };
    set('#ttt-name-x', nm.X); set('#ttt-name-o', nm.O);
    set('#ttt-x-score', this.stats.xWins); set('#ttt-o-score', this.stats.oWins); set('#ttt-ties-score', this.stats.ties);
    set('#ttt-round', 'ROUND ' + this.round);
    this.root.setAttribute('data-turn', this.gameOver ? 'none' : this.currentPlayer);
    this.root.setAttribute('data-mode', this.mode);
    this.container.querySelector('#ttt-card-x').classList.toggle('active', !this.gameOver && this.currentPlayer === 'X');
    this.container.querySelector('#ttt-card-o').classList.toggle('active', !this.gameOver && this.currentPlayer === 'O');
    const win = this.winningCombo || [];
    const wp = win.length ? this.board[win[0]] : null;
    this.container.querySelector('#ttt-card-x').classList.toggle('won', wp === 'X');
    this.container.querySelector('#ttt-card-o').classList.toggle('won', wp === 'O');

    this.cells.forEach((c, i) => {
      const v = this.board[i];
      const key = (v || '-');
      if (c.getAttribute('data-mark') !== key) {
        c.setAttribute('data-mark', key);
        c.innerHTML = v
          ? this.symbolSvg(v) + '<span class="ttt-sr">' + v + '</span>'
          : '<span class="ttt-preview">' + (this.gameOver ? '' : this.symbolSvg(this.currentPlayer)) + '</span>';
        if (v && i === this.placedIndex) { c.classList.add('placed'); this.later(() => c.classList.remove('placed'), 520); }
      } else if (!v) {
        const g = c.querySelector('.ttt-preview');
        if (g) g.innerHTML = this.gameOver ? '' : this.symbolSvg(this.currentPlayer);
      }
      c.classList.toggle('winner', win.indexOf(i) !== -1);
      c.classList.toggle('dim', this.gameOver && win.length > 0 && win.indexOf(i) === -1);
      const rc = 'Row ' + (Math.floor(i / 3) + 1) + ', column ' + (i % 3 + 1);
      c.setAttribute('aria-label', rc + ', ' + (v ? v : 'empty'));
      const off = !!v || this.gameOver || this.state !== 'PLAYING' || (this.mode === 'ai' && this.currentPlayer === 'O');
      c.setAttribute('aria-disabled', off ? 'true' : 'false');   // not `disabled`, so keyboard focus is never dropped
      c.classList.toggle('is-off', off);
    });
    this.statusEl.textContent = this.state === 'LOBBY' ? 'CHOOSE YOUR MATCH' : this.statusText();
    this.statusEl.parentNode.setAttribute('data-kind', this.gameOver ? (this.winningCombo ? 'win' : 'draw') : 'turn');
    this.renderWinLine();
    this.renderHistory();
  }

  renderWinLine() {
    const line = this.winSvg.querySelector('line');
    if (!this.winningCombo) { this.winSvg.classList.remove('on'); this.winSvg.removeAttribute('data-p'); return; }
    const [a, , c] = this.winningCombo;
    const pt = i => [(i % 3) * 100 + 50, Math.floor(i / 3) * 100 + 50];
    let [x1, y1] = pt(a), [x2, y2] = pt(c);
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, ext = 22;
    x1 -= dx / len * ext; y1 -= dy / len * ext; x2 += dx / len * ext; y2 += dy / len * ext;
    line.setAttribute('x1', x1.toFixed(1)); line.setAttribute('y1', y1.toFixed(1));
    line.setAttribute('x2', x2.toFixed(1)); line.setAttribute('y2', y2.toFixed(1));
    this.winSvg.setAttribute('data-p', this.board[a]);
    this.winSvg.classList.remove('on'); void this.winSvg.getBoundingClientRect(); this.winSvg.classList.add('on');
  }

  renderHistory() {
    if (!this.histEl) return;
    const last = this.history.slice(-10);
    this.histEl.innerHTML = last.length
      ? '<span class="ttt-hist-l">HISTORY</span>' + last.map(h => '<span class="ttt-chip ' + h.res + '" title="Round ' + h.r + ': ' + (h.res === 'D' ? 'draw' : h.res + ' won') + '">' + (h.res === 'D' ? '<i></i>' : this.symbolSvg(h.res, 'chip')) + '</span>').join('')
      : '<span class="ttt-hist-l">Session history appears here</span>';
  }

  setActions(kind, result) {
    const I = TT_KIT.icon;
    if (kind === 'over') {
      const msg = result === 'draw' ? 'Draw' : (this.mode === 'ai' ? (result === 'X' ? 'You win' : 'AI wins') : (result === 'X' ? 'Player 1 wins' : 'Player 2 wins'));
      this.actionsEl.innerHTML = '<span class="ttt-result" data-r="' + result + '">' + msg + '</span>' +
        '<button class="ttt-btn primary" id="ttt-btn-next" data-act="next" type="button" title="Next round (N)">' + I('play', 16) + '<span>Next round</span></button>' +
        '<button class="ttt-btn" id="ttt-btn-reset" type="button" title="Replay this round (R)">' + I('restart', 18) + '<span>Replay</span></button>';
      const r = this.actionsEl.querySelector('#ttt-btn-reset'); r.addEventListener('click', () => { this.sfx.unlock(); this.start(); });
      const n = this.actionsEl.querySelector('#ttt-btn-next'); try { n.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    } else {
      this.actionsEl.innerHTML = '<button id="ttt-btn-reset" class="ttt-btn" type="button" title="Restart this round (R)">' + I('restart', 18) + '<span>Restart round</span></button>';
      this.actionsEl.querySelector('#ttt-btn-reset').addEventListener('click', () => { this.sfx.unlock(); this.start(); });
    }
  }

  /* ---------- overlays ---------- */
  hideOverlay(restore) { TT_KIT.closeDialog(this.overlay, restore !== false); }
  showOverlay(html, focus) { this.overlay.innerHTML = html; TT_KIT.openDialog(this.overlay, focus || '.ttt-go'); }

  showLobby(keepFocus) {
    const r = this.record, tot = ['easy', 'medium', 'hard'].reduce((a, d) => ({ w: a.w + r.vs[d].w, l: a.l + r.vs[d].l, d: a.d + r.vs[d].d }), { w: 0, l: 0, d: 0 });
    const ai = this.mode === 'ai';
    const html = `<div class="ttt-panel ttt-lobby">
      <p class="ttt-kicker">Puzzle 02</p>
      <h2 id="ttt-ov-title" class="ttt-title">Neon Arena</h2>
      <p class="ttt-lede">Three in a row wins the round. Choose your opponent and step in.</p>
      <div class="ttt-modes" role="group" aria-label="Game mode">
        <button id="ttt-mode-ai" class="ttt-mode ${ai ? 'on' : ''}" data-act="mode-ai" aria-pressed="${ai}" type="button">${TT_KIT.icon('cpu', 26)}<b>Vs Computer</b><span>Solo challenge</span></button>
        <button id="ttt-mode-2p" class="ttt-mode ${!ai ? 'on' : ''}" data-act="mode-2p" aria-pressed="${!ai}" type="button">${TT_KIT.icon('users', 26)}<b>Two players</b><span>Same device</span></button>
      </div>
      <div class="ttt-diffs ${ai ? '' : 'off'}" role="group" aria-label="AI difficulty">
        ${Object.keys(TTT_DIFFS).map(d => `<button class="ttt-diff ${this.difficulty === d ? 'on' : ''}" data-act="diff" data-diff="${d}" aria-pressed="${this.difficulty === d}" type="button">${TTT_DIFFS[d].label}</button>`).join('')}
        <p class="ttt-diff-note">${TTT_DIFFS[this.difficulty].note}</p>
      </div>
      <p class="ttt-life">${ai ? 'Your record vs AI: <b>' + tot.w + '</b> W · <b>' + tot.l + '</b> L · <b>' + tot.d + '</b> D' + (r.bestStreak ? ' · best streak <b>' + r.bestStreak + '</b>' : '') : 'Local duels played: <b>' + r.duels + '</b>'}</p>
      <ul class="ttt-ach">${TTT_ACH.map(a => '<li class="' + (r.ach[a.id] ? 'on' : '') + '" title="' + TT_KIT.escapeHtml(a.text) + '">' + TT_KIT.escapeHtml(a.name) + '</li>').join('')}</ul>
      <div class="ttt-ov-actions"><button id="ttt-btn-play" class="ttt-go" data-act="enter" type="button">Enter the arena</button>
      <button class="ttt-ghost" data-act="help" type="button">How to play</button><button class="ttt-ghost" data-act="sound" type="button">${this.soundLabel()}</button></div></div>`;
    this.showOverlay(html, keepFocus ? (this.lobbyFocus || '.ttt-mode.on') : '.ttt-go');
  }

  showHelp() {
    this.helpFrom = this.state;
    this.showOverlay(`<div class="ttt-panel"><p class="ttt-kicker">How to play</p><h2 id="ttt-ov-title" class="ttt-title sm">The rules</h2>
      <ul class="ttt-how"><li>Take turns placing X and O. First to line up three wins the round, across, down or diagonally.</li><li>Click or tap a square, use the arrow keys and Enter, or press 1 to 9.</li><li>Rounds alternate who starts. Scores and history last for this session.</li><li>Hard never loses: the best you can do is draw.</li></ul>
      <div class="ttt-ov-actions"><button class="ttt-go" data-act="back" type="button">Got it</button></div></div>`);
  }

  openMenu(force) {
    if (this.state === 'LOBBY') return;
    if (this.state === 'PLAYING' || force) {
      if (this.state === 'PLAYING' && this.aiTimer) { this.cancelPendingAiMoveKeepRound(); this.aiDeferred = true; }
      if (this.state === 'PLAYING') this.setState('PAUSED');
    }
    if (this.state !== 'PAUSED' && this.state !== 'OVER') return;
    this.render();
    this.showOverlay(`<div class="ttt-panel"><p class="ttt-kicker">${this.state === 'OVER' ? 'Round finished' : 'Paused'}</p><h2 id="ttt-ov-title" class="ttt-title sm">Arena menu</h2>
      <div class="ttt-ov-actions col"><button class="ttt-go" data-act="resume" type="button">${this.state === 'OVER' ? 'Close' : 'Resume'}</button>
      <button class="ttt-ghost" data-act="restart-round" type="button">Restart round</button>
      <button class="ttt-ghost" data-act="restart-match" type="button">Restart match</button>
      <button class="ttt-ghost" data-act="reset-scores" type="button">Reset scores</button>
      <button class="ttt-ghost" data-act="help" type="button">Instructions</button>
      <button class="ttt-ghost" data-act="sound" type="button">${this.soundLabel()}</button>
      <button class="ttt-ghost" data-act="lobby" type="button">Change mode</button></div></div>`);
  }

  resume() {
    this.hideOverlay();
    if (this.state === 'PAUSED') {
      this.setState('PLAYING');
      this.render();
      if (this.aiDeferred) { this.aiDeferred = false; this.scheduleAiIfNeeded(); }
    }
  }

  destroy() {
    this.destroyed = true;
    if (this.unwatchSound) this.unwatchSound();
    window.removeEventListener('keydown', this.keyHandler);
    this.cancelPendingAiMove();
    this.timers.forEach(t => clearTimeout(t)); this.timers.clear();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { TicTacToeGame, TTT_LINES, TTT_ACH };
}
