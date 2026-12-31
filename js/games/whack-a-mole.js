/**
 * Whack-a-Mole Arcade Game (Cyber Mole)
 * 3x3 vault grid, normal & golden moles, hazard bombs, hammer impact,
 * combo streaks, 30-second timer, accuracy calculation, and touch controls.
 */

// Original inline SVG characters: three fur variants, a gold mole and a fused bomb.
function moleArt(type, v = 0) {
  const id = `m${type}${v % 3}`;
  if (type === 'bomb') {
    return `<svg viewBox="0 0 100 100" aria-label="bomb"><defs><radialGradient id="${id}" cx=".35" cy=".3"><stop stop-color="#7b8494"/><stop offset=".5" stop-color="#20242e"/><stop offset="1" stop-color="#05060a"/></radialGradient></defs><path d="M62 28q6-20 24-16" fill="none" stroke="#c9a36a" stroke-width="4"/><circle class="mole-spark" cx="86" cy="12" r="8" fill="#ffd32a"/><rect x="50" y="22" width="20" height="14" rx="3" transform="rotate(30 60 29)" fill="#555d6b"/><circle cx="48" cy="62" r="34" fill="url(#${id})" stroke="#ff4757" stroke-width="3"/><path d="M36 50l24 24M60 50L36 74" stroke="#ff4757" stroke-width="7" stroke-linecap="round"/></svg>`;
  }
  const [hi, mid, low] = type === 'gold' ? ['#fff6b0', '#f4b81f', '#8a5a00'] : [['#b08366', '#74503c', '#3b261c'], ['#9a9298', '#5f5860', '#2e2a32'], ['#c4976a', '#8b5e38', '#48301c']][v % 3];
  let fur = '';
  for (let i = 0; i < 46; i++) {
    const x = 24 + (i * 37) % 53, y = 22 + (i * 23) % 70;
    fur += `M${x} ${y}l${(x - 50) / 12} 5`;
  }
  const eye = (x) => `<g class="mole-eye"><ellipse cx="${x}" cy="42" rx="6" ry="7" fill="#120b08"/><circle cx="${x - 2}" cy="39" r="2.2" fill="#fff"/></g>`;
  const paw = (x) => `<g transform="translate(${x} 86)"><ellipse rx="13" ry="9" fill="#e7a596"/><path d="M-7 3v7M0 4v8M7 3v7" stroke="#f6e3d3" stroke-width="3" stroke-linecap="round"/></g>`;
  return `<svg viewBox="0 0 100 100" aria-label="${type} mole"><defs><radialGradient id="${id}" cx=".38" cy=".25" r=".85"><stop stop-color="${hi}"/><stop offset=".5" stop-color="${mid}"/><stop offset="1" stop-color="${low}"/></radialGradient></defs><circle cx="23" cy="30" r="9" fill="${mid}"/><circle cx="77" cy="30" r="9" fill="${mid}"/><path d="M14 100V52C14 22 30 9 50 9s36 13 36 43v48z" fill="url(#${id})"/><path d="${fur}" stroke="${hi}" stroke-width=".9" opacity=".65"/>${eye(35)}${eye(65)}<ellipse cx="50" cy="63" rx="20" ry="15" fill="#e9c4a8"/><ellipse cx="50" cy="55" rx="10" ry="7" fill="#e5737f"/><ellipse cx="47" cy="53" rx="3" ry="2" fill="#ffd3d8"/><path d="M44 71q6 5 12 0" fill="none" stroke="#5a2b22" stroke-width="2"/><path d="M46 73h8v6h-8z" fill="#fff"/><path d="M34 62L8 56M34 66L9 69M66 62l26-6M66 66l25 3" stroke="#fff" opacity=".7"/>${paw(24)}${paw(76)}</svg>`;
}

class WhackAMoleGame {
  constructor(container, sound) {
    this.container = container;
    this.sound = sound;
    this.storageKey = 'arcade_mole_highscore';
    this.highScore = parseInt(localStorage.getItem(this.storageKey) || '0', 10);

    this.timer = 30;
    this.timerInterval = null;
    this.spawnInterval = null;

    this.score = 0;
    this.whacks = 0;
    this.hits = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.bombsHit = 0;

    this.holes = [];
    this.activeMoles = Array(9).fill(null); // null or { type: 'mole'|'gold'|'bomb', timeout: id }

    this.state = 'START';
    this.keyHandler = this.handleKeyDown.bind(this);
  }

  init() {
    this.container.innerHTML = `
      <div class="game-wrapper mole-arcade">
        <div class="game-hud">
          <div class="hud-stat"><span class="icon">🎯</span><span class="lbl">SCORE</span><span id="mole-score" class="val">0</span></div>
          <div class="hud-stat"><span class="icon">⏱️</span><span class="lbl">TIME</span><span id="mole-time" class="val">30s</span></div>
          <div class="hud-stat"><span class="icon">⚡</span><span class="lbl">COMBO</span><span id="mole-combo" class="val">0x</span></div>
          <div class="hud-stat"><span class="icon">🏆</span><span class="lbl">BEST</span><span id="mole-best" class="val">${this.highScore}</span></div>
          <div class="hud-controls-bar">
            <button id="mole-btn-pause" class="arcade-hud-btn" title="Pause Game (P)">⏸️</button>
            <button id="mole-btn-restart" class="arcade-hud-btn" title="Restart Game">🔄</button>
          </div>
        </div>

        <div class="mole-board-wrapper">
          <div id="mole-board" class="mole-grid"></div>
          <div id="mole-overlay" class="game-overlay">
            <div class="overlay-modal">
              <h2 id="mole-overlay-title" class="neon-title">CYBER MOLE</h2>
              <p id="mole-overlay-desc">Whack pop-up cyber moles before they submerge! Hunt golden bonus moles (+30 pts) and DODGE ticking skull bombs (-15 pts)!</p>
              <div id="mole-overlay-stats" class="modal-stats hidden"></div>
              <button id="mole-btn-play" class="arcade-btn-primary"><span>🔨</span> START WHACKING</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.boardEl = this.container.querySelector('#mole-board');
    this.scoreEl = this.container.querySelector('#mole-score');
    this.timeEl = this.container.querySelector('#mole-time');
    this.comboEl = this.container.querySelector('#mole-combo');
    this.bestEl = this.container.querySelector('#mole-best');
    this.overlay = this.container.querySelector('#mole-overlay');
    this.overlayTitle = this.container.querySelector('#mole-overlay-title');
    this.overlayDesc = this.container.querySelector('#mole-overlay-desc');
    this.overlayStats = this.container.querySelector('#mole-overlay-stats');
    this.btnPlay = this.container.querySelector('#mole-btn-play');
    this.btnPause = this.container.querySelector('#mole-btn-pause');
    this.btnRestart = this.container.querySelector('#mole-btn-restart');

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

    this.btnRestart.addEventListener('click', () => {
      this.sound?.playClick();
      this.restart();
    });

    window.addEventListener('keydown', this.keyHandler);

    this.buildGrid();
  }

  /** P / Esc pause and resume, matching every other pausable game. */
  handleKeyDown(e) {
    if (e.key !== 'p' && e.key !== 'P' && e.key !== 'Escape') return;
    if (e.repeat) return;
    if (this.state === 'PLAYING') this.pause();
    else if (this.state === 'PAUSED') this.resume();
  }

  buildGrid() {
    this.boardEl.innerHTML = '';
    this.holes = [];

    for (let i = 0; i < 9; i++) {
      const hole = document.createElement('div');
      hole.className = 'mole-hole';
      hole.innerHTML = `
        <div class="mole-chamber">
          <div class="mole-creature" data-hole="${i}">
            <div class="mole-sprite">${moleArt('mole', i)}</div>
          </div>
        </div>
        <div class="mole-rim"></div>
      `;

      const creature = hole.querySelector('.mole-creature');
      creature.addEventListener('touchstart', (e) => {
        e.preventDefault();
        this.whack(i);
      }, { passive: false });
      creature.addEventListener('mousedown', () => this.whack(i));

      hole.addEventListener?.('pointerdown', (e) => {
        this.swingHammer(hole, e);
        this.whack(i); // the whole hole is the target, so hits register during the pop-up animation
      });
      this.boardEl.appendChild(hole);
      this.holes.push(hole);
    }
  }

  start() {
    this.boardEl.classList?.remove('mole-frozen');
    this.clearAllMoles();
    clearInterval(this.timerInterval);
    clearInterval(this.spawnInterval);

    this.timer = 30;
    this.score = 0;
    this.whacks = 0;
    this.hits = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.bombsHit = 0;

    this.state = 'PLAYING';
    this.overlay.classList.add('hidden');
    this.updateHUD();

    // Timer countdown
    this.timerInterval = setInterval(() => {
      if (this.state !== 'PLAYING') return;

      this.timer--;
      if (this.timer <= 5) {
        this.sound?.playHit(600);
      }
      this.updateHUD();

      if (this.timer <= 0) {
        this.gameOver();
      }
    }, 1000);

    // Spawner loop
    this.sound?.playArcade?.('start');
    this.scheduleNextSpawn();
  }

  pause() {
    if (this.state !== 'PLAYING') return;
    this.state = 'PAUSED';
    this.boardEl.classList?.add('mole-frozen');
    this.overlayTitle.textContent = 'PAUSED';
    this.overlayDesc.textContent = 'Mallets down. Press RESUME or P to jump back into the cyber vault.';
    this.overlayStats.classList.add('hidden');
    this.btnPlay.innerHTML = '<span>▶️</span> RESUME';
    this.overlay.classList.remove('hidden');
  }

  resume() {
    this.boardEl.classList?.remove('mole-frozen');
    if (this.state !== 'PAUSED') return;
    this.state = 'PLAYING';
    this.overlay.classList.add('hidden');
    this.scheduleNextSpawn();
  }

  restart() {
    this.start();
  }

  scheduleNextSpawn() {
    clearTimeout(this.spawnTimeout); // keep exactly one spawn chain alive across pause/resume
    if (this.state !== 'PLAYING') return;
    // Spawns quicken steadily over the 30-second round
    const progress = (30 - this.timer) / 30;
    const delay = (450 + Math.random() * 450) * (1.15 - 0.4 * progress);
    this.spawnTimeout = setTimeout(() => {
      this.popMole();
      this.scheduleNextSpawn();
    }, delay);
  }

  popMole() {
    if (this.state !== 'PLAYING') return;

    // Pick random available hole
    const available = [];
    for (let i = 0; i < 9; i++) {
      if (!this.activeMoles[i]) available.push(i);
    }
    if (available.length === 0) return;

    const idx = available[Math.floor(Math.random() * available.length)];
    const roll = Math.random();

    let type = 'mole';
    let duration = 900 + Math.random() * 400;

    if (roll < 0.22) {
      type = 'gold';
      duration = 750; // faster
    } else if (roll < 0.42) {
      type = 'bomb';
      duration = 1100;
    }

    duration *= 1.12 - 0.27 * ((30 - this.timer) / 30);

    const creature = this.holes[idx]?.querySelector('.mole-creature');
    if (!creature) return;
    this.sound?.playArcade?.(type === 'bomb' ? 'warn' : type === 'gold' ? 'gold' : 'pop');
    if (type === 'gold') this.burst(idx, 'gold', '★');
    const sprite = creature.querySelector?.('.mole-sprite');
    if (sprite) sprite.innerHTML = moleArt(type, Math.floor(Math.random() * 3));

    creature.className = `mole-creature active type-${type}`;

    const timeout = setTimeout(() => {
      this.hideMole(idx);
    }, duration);

    this.activeMoles[idx] = { type, timeout };
  }

  hideMole(idx) {
    if (!this.activeMoles[idx]) return;
    clearTimeout(this.activeMoles[idx].timeout);
    this.activeMoles[idx] = null;

    const creature = this.holes[idx].querySelector('.mole-creature');
    creature.classList.remove('active', 'whacked', 'type-mole', 'type-gold', 'type-bomb');
  }

  swingHammer(hole, e) {
    if (this.state !== 'PLAYING' || !hole.getBoundingClientRect) return;
    this.sound?.playArcade?.('swing');
    const box = hole.getBoundingClientRect();
    const hammer = document.createElement('i');
    hammer.className = 'mole-hammer';
    hammer.style.left = `${((e.clientX - box.left) / box.width) * 100}%`;
    hammer.style.top = `${((e.clientY - box.top) / box.height) * 100}%`;
    hole.appendChild(hammer);
    setTimeout(() => hammer.remove(), 260);
  }

  // Debris and floating score at the struck hole
  burst(idx, kind, label) {
    const hole = this.holes[idx];
    if (!hole?.getBoundingClientRect) return;
    const fx = document.createElement('span');
    fx.className = `mole-fx fx-${kind}`;
    const lite = typeof navigator !== 'undefined' && navigator.hardwareConcurrency <= 4;
    const n = (kind === 'mole' ? 8 : 16) / (lite ? 2 : 1);
    for (let i = 0; i < n; i++) {
      const bit = document.createElement('i');
      const a = (i / n) * Math.PI * 2, d = 45 + (i % 3) * 18;
      bit.style.setProperty('--x', `${Math.cos(a) * d}px`);
      bit.style.setProperty('--y', `${Math.sin(a) * d}px`);
      fx.appendChild(bit);
    }
    const text = document.createElement('b');
    text.textContent = label;
    fx.appendChild(text);
    hole.appendChild(fx);
    setTimeout(() => fx.remove(), 650);
  }

  clearAllMoles() {
    for (let i = 0; i < 9; i++) {
      this.hideMole(i);
    }
    clearTimeout(this.spawnTimeout);
  }

  whack(idx) {
    if (this.state !== 'PLAYING') return;
    const mole = this.activeMoles[idx];
    if (!mole || mole.hit) return;
    mole.hit = true; // one mole scores once

    this.whacks++;
    const creature = this.holes[idx].querySelector('.mole-creature');
    creature.classList.add('whacked');

    if (mole.type === 'bomb') {
      // Hit bomb
      this.bombsHit++;
      this.combo = 0;
      this.score = Math.max(0, this.score - 15);
      this.sound?.playBombExplosion();
      this.burst(idx, 'boom', '-15');
      this.boardEl.classList?.add('quake');
      setTimeout(() => this.boardEl.classList?.remove('quake'), 350);

      // Shake hole
      this.holes[idx].classList.add('shake');
      setTimeout(() => this.holes[idx].classList.remove('shake'), 400);
    } else {
      // Hit mole
      this.hits++;
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      const pts = mole.type === 'gold' ? 30 : 10;
      const multiplier = this.combo >= 4 ? 2 : (this.combo >= 2 ? 1.5 : 1);
      const earned = Math.floor(pts * multiplier);

      this.score += earned;
      this.burst(idx, mole.type, `+${earned}`);
      this.sound?.playArcade?.('thud');
      if (this.combo === 2 || this.combo % 4 === 0) this.sound?.playArcade?.('combo');

      if (mole.type === 'gold') {
        this.sound?.playPowerup();
      } else {
        this.sound?.playHit(480 + this.combo * 20);
      }
    }

    if (this.score > this.highScore) {
      this.highScore = this.score;
      localStorage.setItem(this.storageKey, this.highScore.toString());
    }

    this.updateHUD();
    setTimeout(() => this.hideMole(idx), 200);
  }

  gameOver() {
    this.state = 'GAMEOVER';
    this.clearAllMoles();
    clearInterval(this.timerInterval);
    this.sound?.playGameOver();

    const accuracy = this.whacks > 0 ? Math.round((this.hits / this.whacks) * 100) : 0;

    this.overlayTitle.textContent = "TIME'S UP!";
    this.overlayDesc.textContent = 'All cyber moles have burrowed away. Outstanding reflex performance!';
    this.overlayStats.innerHTML = `
      <div class="stat-box"><span class="lbl">FINAL SCORE</span><span class="num">${this.score}</span></div>
      <div class="stat-box"><span class="lbl">MAX COMBO</span><span class="num">${this.maxCombo}x</span></div>
      <div class="stat-box"><span class="lbl">ACCURACY</span><span class="num">${accuracy}%</span></div>
      <div class="stat-box"><span class="lbl">BEST</span><span class="num">${this.highScore}</span></div>
    `;
    this.overlayStats.classList.remove('hidden');
    this.btnPlay.innerHTML = '<span>🔄</span> WHACK AGAIN';
    this.overlay.classList.remove('hidden');
  }

  updateHUD() {
    if (this.scoreEl) this.scoreEl.textContent = this.score;
    if (this.timeEl) this.timeEl.textContent = `${this.timer}s`;
    if (this.comboEl) this.comboEl.textContent = `${this.combo}x`;
    if (this.bestEl) this.bestEl.textContent = this.highScore;
  }

  destroy() {
    window.removeEventListener('keydown', this.keyHandler);
    this.clearAllMoles();
    clearInterval(this.timerInterval);
    clearInterval(this.spawnInterval);
    this.state = 'PAUSED';
    this.boardEl.classList?.add('mole-frozen');
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { WhackAMoleGame };
}
