/**
 * Block Puzzle shell. Hosts the two block games under the one portal entry:
 *   forge   : BlockForge, the three-piece placement puzzle (default, js/games/block-forge.js)
 *   classic : Classic Drop, the original falling-block game (js/games/block-classic.js, unchanged)
 *
 * The shell exposes the same surface the portal expects of any game (init, destroy, state,
 * pause, resume, restart) and forwards it to whichever mode is active.
 */
const BP_FORGE = (typeof module !== 'undefined' && module.exports) ? require('./block-forge.js').BlockForgeGame : BlockForgeGame;
const BP_CLASSIC = (typeof module !== 'undefined' && module.exports) ? require('./block-classic.js').BlockClassicGame : BlockClassicGame;
const BP_KIT = (typeof module !== 'undefined' && module.exports) ? require('./puzzle-kit.js') : window.PuzzleKit;

class BlockPuzzleGame {
  constructor(container, sound) {
    this.container = container;
    this.sound = sound;
    this.mode = 'forge';
    this.game = null;
    this.stage = null;
  }

  init() { this.mount('forge'); }

  mount(mode) {
    if (this.game && this.game.destroy) this.game.destroy();
    this.game = null;
    this.mode = mode;
    this.container.innerHTML = '<div class="bp-shell" data-mode="' + mode + '"><div class="bp-stage"></div></div>';
    this.stage = this.container.querySelector('.bp-stage');
    if (mode === 'classic') {
      this.game = new BP_CLASSIC(this.stage, this.sound);
      this.game.init();
      const back = document.createElement('button');
      back.type = 'button'; back.id = 'block-btn-modes'; back.className = 'bp-modes-btn';
      back.innerHTML = BP_KIT.icon('left', 16) + '<span>BlockForge</span>';
      back.setAttribute('aria-label', 'Back to BlockForge');
      back.addEventListener('click', () => this.switchMode('forge'));
      this.container.querySelector('.bp-shell').insertBefore(back, this.stage);
    } else {
      this.game = new BP_FORGE(this.stage, this.sound, this);
      this.game.init();
    }
  }

  switchMode(mode) { if (mode !== this.mode) this.mount(mode); }

  get state() { return this.game ? this.game.state : 'MENU'; }
  set state(v) { /* owned by the active mode */ }
  pause() { if (this.game && this.game.pause) this.game.pause(); }
  resume() { if (this.game && this.game.resume) this.game.resume(); }
  restart() { if (this.game && this.game.restart) this.game.restart(); else if (this.game && this.game.start) this.game.start(); }

  destroy() {
    if (this.game && this.game.destroy) this.game.destroy();
    this.game = null;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { BlockPuzzleGame };
}
