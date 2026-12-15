/**
 * Endless Runner core: game data, balance maths and the versioned save layer.
 *
 * Pure logic only (no DOM, no canvas), so it can be unit-tested in plain Node.
 * Loaded before runner-art.js and endless-runner.js.
 *
 * Storage keys
 *   arcade_runner_highscore   the ORIGINAL high-score key. Format and meaning are unchanged,
 *                             so every score a player already has stays valid.
 *   arcade_runner_save_v1     NEW, versioned JSON: coins, unlocked runners, selected runner,
 *                             upgrade levels and a few lifetime counters.
 */
const RUNNER_SCORE_KEY = 'arcade_runner_highscore';
const RUNNER_SAVE_KEY = 'arcade_runner_save_v1';
const RUNNER_SAVE_VERSION = 1;

const RunnerCore = (() => {
  /* ------------------------------------------------------------------ runners */
  // Runners are cosmetic: all three share the same hitbox and physics so that
  // buying a runner never makes the game easier or harder. Only upgrades change gameplay.
  const CHARACTERS = [
    {
      id: 'kai', name: 'KAI', role: 'Street Courier', price: 0,
      tagline: 'Free starter',
      desc: 'A rooftop courier in a cropped neon bomber, visor shades and chunky sneakers. Quick on his feet and never off the clock.',
      accent: '#2de2e6', accent2: '#ff8a3d'
    },
    {
      id: 'nova', name: 'NOVA', role: 'Wind Sprinter', price: 400,
      tagline: 'Unlock with coins',
      desc: 'A track-trained sprinter with a streaming ponytail, glowing boots and a headband that never stays still.',
      accent: '#ff4fd8', accent2: '#9b7bff'
    },
    {
      id: 'vanta', name: 'VANTA', role: 'Plated Vanguard', price: 900,
      tagline: 'Unlock with coins',
      desc: 'Heavy techwear plating, a T-visor helmet and a jet pack that burns amber with every jump.',
      accent: '#ffb02e', accent2: '#5ad1ff'
    }
  ];
  const DEFAULT_CHARACTER = 'kai';

  /* ------------------------------------------------------------------ upgrades */
  // prices[i] is the cost of going from level i to level i + 1, so the array length is the max level.
  // Every array is strictly increasing: the next level always costs more than the last.
  const UPGRADES = [
    {
      id: 'magnet', name: 'Coin Magnet', icon: 'magnet', prices: [150, 300, 550, 900, 1400],
      desc: 'Pulls nearby coins toward you, so you can focus on the jumps.'
    },
    {
      id: 'shield', name: 'Shield', icon: 'shield', prices: [200, 450, 900],
      desc: 'Absorbs one collision. Higher levels rebuild it during the run.'
    },
    {
      id: 'doubleJump', name: 'Double Jump Boost', icon: 'jump', prices: [150, 300, 600, 1000],
      desc: 'Makes your second jump stronger, so high coin trails are easier to reach.'
    },
    {
      id: 'multiplier', name: 'Coin Multiplier', icon: 'multiplier', prices: [250, 500, 900, 1500, 2400],
      desc: 'Every coin you collect is worth more.'
    }
  ];

  const clampInt = (v, lo, hi) => {
    const n = Math.floor(Number(v));
    if (!Number.isFinite(n)) return lo;
    return Math.min(hi, Math.max(lo, n));
  };

  const characterById = id => CHARACTERS.find(c => c.id === id) || null;
  const upgradeById = id => UPGRADES.find(u => u.id === id) || null;
  const maxLevel = id => { const u = upgradeById(id); return u ? u.prices.length : 0; };
  /** Price of the NEXT level (from `level` to `level + 1`), or null at max level. */
  const upgradePrice = (id, level) => {
    const u = upgradeById(id);
    if (!u || level < 0 || level >= u.prices.length) return null;
    return u.prices[level];
  };

  /* ------------------------------------------------------------------ balance */
  // Magnet pull radius in logical pixels. 0 = no magnet.
  const magnetRadius = level => (level > 0 ? 60 + 36 * level : 0);
  // How strong the second jump is compared with the first. Level 0 is a touch weaker than the first jump.
  const doubleJumpFactor = level => Math.round((0.85 + 0.05 * level) * 100) / 100;
  // Coin value multiplier.
  const coinMultiplier = level => Math.round((1 + 0.2 * level) * 100) / 100;
  // Shield: starts every run once owned; frames until a broken shield rebuilds (60 frames = 1 second).
  const shieldRegenFrames = level => (level >= 3 ? 1500 : level === 2 ? 2400 : 0);

  /** Plain-English effect for a level, shown in the shop. */
  const describeLevel = (id, level) => {
    switch (id) {
      case 'magnet': return level > 0 ? `Pull radius ${magnetRadius(level)} px` : 'No magnet';
      case 'shield':
        if (level <= 0) return 'No shield';
        if (level === 1) return 'Starts each run with a shield';
        return `Shield rebuilds ${Math.round(shieldRegenFrames(level) / 60)}s after it breaks`;
      case 'doubleJump': return `Second jump at ${Math.round(doubleJumpFactor(level) * 100)}% power`;
      case 'multiplier': return `Coins worth x${coinMultiplier(level).toFixed(1)}`;
      default: return '';
    }
  };

  // Speed in logical pixels per 1/60 s step. Eases from 6 toward a 12.5 ceiling, never a cliff.
  const speedForDistance = d => 6 + 6.5 * (1 - Math.exp(-Math.max(0, d) / 9000));

  // Distance thresholds are in the same units as the score (distance), so they match the HUD.
  const BIOMES = [
    {
      id: 'downtown', name: 'Neon Downtown', from: 0,
      sky: ['#1a0b3d', '#4a1d73', '#c2418f', '#ff9d6b'], sun: '#ffd29a', stars: 0.25,
      far: '#2a1658', mid: '#1c1040', near: '#120a2c', ground: '#0e0a22', win: '#ffb36b', neon: '#2de2e6', neon2: '#ff4fd8', fog: 'rgba(255,120,160,0.16)'
    },
    {
      id: 'heights', name: 'Skyline Heights', from: 2500,
      sky: ['#040818', '#0a1a45', '#12427a', '#2f8fb5'], sun: '#cfe9ff', stars: 1,
      far: '#0b2150', mid: '#081838', near: '#050f26', ground: '#060f22', win: '#7fe3ff', neon: '#5ad1ff', neon2: '#9b7bff', fog: 'rgba(90,180,255,0.14)'
    },
    {
      id: 'reactor', name: 'Reactor District', from: 6000,
      sky: ['#1a0505', '#4a0f0a', '#a52a10', '#ff7a1f'], sun: '#ffd37a', stars: 0,
      far: '#3d0f0a', mid: '#2a0a08', near: '#1c0606', ground: '#150505', win: '#ffb347', neon: '#ff7a1f', neon2: '#ffd23d', fog: 'rgba(255,100,30,0.18)'
    },
    {
      id: 'orbital', name: 'Orbital Spire', from: 10500,
      sky: ['#02010a', '#120a3a', '#2b1a73', '#6a3fd0'], sun: '#e6d9ff', stars: 1,
      far: '#1a0f4a', mid: '#120a38', near: '#0a0526', ground: '#080420', win: '#c8b3ff', neon: '#b08cff', neon2: '#5affc9', fog: 'rgba(150,110,255,0.16)'
    }
  ];
  const biomeIndexForDistance = d => {
    let idx = 0;
    for (let i = 0; i < BIOMES.length; i++) if (d >= BIOMES[i].from) idx = i;
    return idx;
  };

  /* ------------------------------------------------------------------ save layer */
  const defaultSave = () => ({
    v: RUNNER_SAVE_VERSION,
    coins: 0,
    unlocked: [DEFAULT_CHARACTER],
    selected: DEFAULT_CHARACTER,
    upgrades: { magnet: 0, shield: 0, doubleJump: 0, multiplier: 0 },
    stats: { runs: 0, lifetimeCoins: 0 }
  });

  /** Turn ANY parsed value into a valid save. Unknown or bad fields fall back to safe defaults. */
  function sanitizeSave(raw) {
    const out = defaultSave();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    out.coins = clampInt(raw.coins, 0, 999999999);
    if (Array.isArray(raw.unlocked)) {
      const ids = raw.unlocked.filter(id => typeof id === 'string' && characterById(id));
      out.unlocked = Array.from(new Set([DEFAULT_CHARACTER].concat(ids)));
    }
    out.selected = (typeof raw.selected === 'string' && out.unlocked.includes(raw.selected)) ? raw.selected : DEFAULT_CHARACTER;
    if (raw.upgrades && typeof raw.upgrades === 'object') {
      UPGRADES.forEach(u => { out.upgrades[u.id] = clampInt(raw.upgrades[u.id], 0, u.prices.length); });
    }
    if (raw.stats && typeof raw.stats === 'object') {
      out.stats.runs = clampInt(raw.stats.runs, 0, 999999999);
      out.stats.lifetimeCoins = clampInt(raw.stats.lifetimeCoins, 0, 999999999999);
    }
    return out;
  }

  /** localStorage can be missing, blocked (private mode) or full. This wrapper never throws. */
  function safeStorage(explicit) {
    try {
      if (explicit) return explicit;
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
    } catch (e) { /* access denied */ }
    return null;
  }

  class RunnerSave {
    constructor(storage) {
      this.storage = safeStorage(storage);
      this.memoryOnly = !this.storage;
      this.lastError = null;
      this.corrupt = false;
      this.data = defaultSave();
      this._memoryScore = 0;
      this.load();
    }

    _read(key) {
      if (!this.storage) return null;
      try { return this.storage.getItem(key); } catch (e) { this.lastError = e; this.memoryOnly = true; return null; }
    }
    _write(key, value) {
      if (!this.storage) return false;
      try { this.storage.setItem(key, value); return true; } catch (e) { this.lastError = e; this.memoryOnly = true; return false; }
    }

    load() {
      const raw = this._read(RUNNER_SAVE_KEY);
      this.corrupt = false;
      if (raw === null || raw === undefined) { this.data = defaultSave(); return this.data; }
      try {
        this.data = sanitizeSave(JSON.parse(raw));
      } catch (e) {
        // Keep the unreadable text under a backup key instead of silently destroying it.
        this.corrupt = true;
        this._write(RUNNER_SAVE_KEY + '_corrupt', String(raw).slice(0, 4000));
        this.data = defaultSave();
      }
      return this.data;
    }

    save() {
      this.data = sanitizeSave(this.data);
      return this._write(RUNNER_SAVE_KEY, JSON.stringify(this.data));
    }

    /* ----- coins ----- */
    get coins() { return this.data.coins; }
    addCoins(n) {
      const amount = clampInt(n, 0, 999999999);
      if (amount <= 0) return 0;
      this.data.coins = clampInt(this.data.coins + amount, 0, 999999999);
      this.data.stats.lifetimeCoins = clampInt(this.data.stats.lifetimeCoins + amount, 0, 999999999999);
      this.save();
      return amount;
    }
    countRun() { this.data.stats.runs = clampInt(this.data.stats.runs + 1, 0, 999999999); this.save(); }

    /* ----- runners ----- */
    isUnlocked(id) { return this.data.unlocked.includes(id); }
    get selected() { return this.data.selected; }
    unlockCharacter(id) {
      const c = characterById(id);
      if (!c) return { ok: false, reason: 'unknown' };
      if (this.isUnlocked(id)) return { ok: false, reason: 'owned' };
      if (this.data.coins < c.price) return { ok: false, reason: 'coins', missing: c.price - this.data.coins };
      this.data.coins -= c.price;
      this.data.unlocked.push(id);
      this.save();
      return { ok: true, price: c.price };
    }
    selectCharacter(id) {
      if (!characterById(id)) return { ok: false, reason: 'unknown' };
      if (!this.isUnlocked(id)) return { ok: false, reason: 'locked' };   // a locked runner can never be selected
      this.data.selected = id;
      this.save();
      return { ok: true };
    }

    /* ----- upgrades ----- */
    level(id) { return this.data.upgrades[id] || 0; }
    nextPrice(id) { return upgradePrice(id, this.level(id)); }
    buyUpgrade(id) {
      const u = upgradeById(id);
      if (!u) return { ok: false, reason: 'unknown' };
      const level = this.level(id);
      const price = upgradePrice(id, level);
      if (price === null) return { ok: false, reason: 'max' };
      if (this.data.coins < price) return { ok: false, reason: 'coins', missing: price - this.data.coins };
      this.data.coins -= price;
      this.data.upgrades[id] = level + 1;
      this.save();
      return { ok: true, price, level: level + 1 };
    }

    /* ----- high score: the original key, written exactly as before ----- */
    getHighScore() {
      const raw = this._read(RUNNER_SCORE_KEY);
      const n = parseInt(raw === null ? '0' : raw, 10);
      return Math.max(Number.isFinite(n) ? n : 0, this._memoryScore);
    }
    setHighScore(score) {
      const s = clampInt(score, 0, 999999999);
      if (s <= this.getHighScore()) return false;
      this._memoryScore = s;
      this._write(RUNNER_SCORE_KEY, String(s));
      return true;
    }
  }

  return {
    CHARACTERS, UPGRADES, BIOMES, DEFAULT_CHARACTER,
    characterById, upgradeById, maxLevel, upgradePrice,
    magnetRadius, doubleJumpFactor, coinMultiplier, shieldRegenFrames, describeLevel,
    speedForDistance, biomeIndexForDistance,
    defaultSave, sanitizeSave, RunnerSave
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { RunnerCore, RUNNER_SCORE_KEY, RUNNER_SAVE_KEY, RUNNER_SAVE_VERSION };
}
