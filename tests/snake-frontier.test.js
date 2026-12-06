/**
 * SNAKE: NEON FRONTIER, rules tests (zero dependencies, plain Node).
 * The game is driven by hand: tick() moves one cell, update(ms) advances game-time systems.
 * Real-browser coverage (menus, touch, fullscreen, every mode x arena) is in snake-frontier-browser.test.js.
 */
const assert = require('assert');
const fake = require('./helpers/fake-dom');
fake.installGlobals();
const S = require('../js/games/snake.js');
const { NeonSnakeGame, NF_KEY, NF_LEGACY_BEST_KEY, NF_ARENAS, NF_CHALLENGES, NF_ACHIEVEMENTS, nfRankForXp } = S;

let passed = 0, total = 0;
function test(name, fn) {
  total++;
  try { fn(); console.log(`  [PASS] ${name}`); passed++; }
  catch (err) { console.error(`  [FAIL] ${name}`); console.error(err); process.exitCode = 1; }
}
const K = (x, y) => y * 22 + x;

/** A running game in a chosen configuration, head at (10,11) moving right unless told otherwise. */
function mk(cfg = {}) {
  fake.resetWindowListeners();
  if (cfg.fresh !== false) localStorage.clear();
  if (cfg.store) localStorage.setItem(NF_KEY, JSON.stringify(cfg.store));
  const container = fake.createContainer();
  const g = new NeonSnakeGame(container, null);
  g.init();
  if (cfg.mode) g.mode = cfg.mode;
  if (cfg.arena) g.arenaId = cfg.arena;
  if (cfg.difficulty) g.difficulty = cfg.difficulty;
  if (cfg.level) g.levelNo = cfg.level;
  g.start();
  g.acc = 0;
  g.food = { x: 0, y: 0 };        // park the apple out of the way unless a test places it
  g.items = [];
  return g;
}
function put(g, cells, dir) {
  g.snake = cells.map(([x, y]) => ({ x, y }));
  g.prevSnake = g.snake.map((s) => ({ x: s.x, y: s.y }));
  if (dir) { g.direction = { ...dir }; g.nextDirection = { ...dir }; g.queue = []; }
}
const R = { x: 1, y: 0 }, L = { x: -1, y: 0 }, U = { x: 0, y: -1 }, D = { x: 0, y: 1 };
function eatInFront(g) { const h = g.snake[0]; g.food = { x: h.x + g.direction.x, y: h.y + g.direction.y }; g.tick(); }

console.log('--- Core rules ---');
test('Classic: an apple grows the snake by one and scores 10 at the first pickup', () => {
  const g = mk(); const len = g.snake.length; eatInFront(g);
  assert.strictEqual(g.snake.length, len + 1); assert.strictEqual(g.score, 10); g.destroy();
});
test('Classic: speed ramps 4ms every 3 apples down to a floor of 65ms (original curve preserved)', () => {
  const g = mk(); assert.strictEqual(g.speed, 120);
  for (let i = 0; i < 3; i++) { put(g, [[2, 5], [1, 5], [0, 5]], R); eatInFront(g); }
  assert.strictEqual(g.speed, 116);
  g.applesEaten = 60; g.applesEaten = 59; put(g, [[2, 5], [1, 5], [0, 5]], R); eatInFront(g);
  assert.strictEqual(g.speed, 65); g.destroy();
});
test('walls and the snake\'s own body are fatal', () => {
  let g = mk(); put(g, [[21, 5], [20, 5], [19, 5]], R); g.tick();
  assert.strictEqual(g.state, 'GAMEOVER'); assert.match(g.result.reason, /boundary wall/); g.destroy();
  g = mk(); put(g, [[5, 5], [4, 5], [4, 6], [5, 6], [6, 6], [6, 5], [6, 4]], R); g.tick();
  assert.strictEqual(g.state, 'GAMEOVER'); assert.match(g.result.reason, /yourself/); g.destroy();
});
test('input: a U-turn is ignored and two quick turns are both applied in order', () => {
  const g = mk(); g.handleDirectionInput('left'); g.tick();
  assert.deepStrictEqual(g.direction, R, 'U-turn must be ignored');
  g.handleDirectionInput('up'); g.handleDirectionInput('left');
  g.tick(); assert.deepStrictEqual(g.direction, U);
  g.tick(); assert.deepStrictEqual(g.direction, L, 'the buffered second turn runs on the next step');
  g.destroy();
});
test('combo: the multiplier steps up with the chain and the chain expires after 3.5s', () => {
  const g = mk();
  for (let i = 0; i < 3; i++) g.touchCombo();
  assert.strictEqual(g.multiplier(), 2);
  for (let i = 0; i < 4; i++) g.touchCombo();
  assert.strictEqual(g.multiplier(), 4);
  g.update(3600); assert.strictEqual(g.chain, 0); g.destroy();
});
test('pause freezes game-time: nothing expires or advances while paused', () => {
  const g = mk(); g.items = [{ type: 'orb', x: 3, y: 3, ttl: 5000, max: 5000 }];
  g.pause(); const t = g.clock; g.loop(performance.now() + 5000);
  assert.strictEqual(g.clock, t); assert.strictEqual(g.items[0].ttl, 5000);
  g.resume(); assert.strictEqual(g.state, 'PLAYING'); g.destroy();
});
test('score breakdown always adds up to the score', () => {
  const g = mk(); eatInFront(g); g.touchCombo(); g.touchCombo(); put(g, [[2, 5], [1, 5], [0, 5]], R); eatInFront(g);
  g.award('stars', 50, true); g.award('objectives', 100, false);
  const b = g.bd; assert.strictEqual(b.apples + b.stars + b.orbs + b.phase + b.objectives + b.multiplier, g.score); g.destroy();
});

console.log('--- Collectibles ---');
test('energy orb: +30 energy, 15 points, no growth', () => {
  const g = mk(); g.energy = 10; const len = g.snake.length; const h = g.snake[0];
  g.items = [{ type: 'orb', x: h.x + 1, y: h.y, ttl: 9000, max: 9000 }]; g.tick();
  assert.strictEqual(Math.round(g.energy), 40); assert.strictEqual(g.score, 15); assert.strictEqual(g.snake.length, len); g.destroy();
});
test('golden star: 50 points and it expires after 6s', () => {
  const g = mk(); const h = g.snake[0];
  g.items = [{ type: 'star', x: h.x + 1, y: h.y, ttl: 6000, max: 6000 }]; g.tick(); assert.strictEqual(g.score, 50);
  g.items = [{ type: 'star', x: 3, y: 3, ttl: 6000, max: 6000 }]; g.update(6100); assert.strictEqual(g.items.length, 0); g.destroy();
});
test('Slow-mo lengthens the step, Surge doubles points, Shed trims the tail but never below 3', () => {
  let g = mk(); const base = g.stepMs(); g.buffs.chrono = 6000; assert(g.stepMs() > base * 1.3); g.update(6100); assert.strictEqual(g.stepMs(), base); g.destroy();
  g = mk(); g.buffs.surge = 8000; eatInFront(g); assert.strictEqual(g.score, 20); g.destroy();
  g = mk(); put(g, [[10, 5], [9, 5], [8, 5], [7, 5], [6, 5], [5, 5], [4, 5], [3, 5]], R); const h = g.snake[0];
  g.items = [{ type: 'shed', x: h.x + 1, y: h.y, ttl: 8000, max: 8000 }]; g.tick(); assert.strictEqual(g.snake.length, 5);
  put(g, [[10, 5], [9, 5], [8, 5]], R); g.items = [{ type: 'shed', x: 11, y: 5, ttl: 8000, max: 8000 }]; g.tick(); assert.strictEqual(g.snake.length, 3, 'never below 3'); g.destroy();
});
test('spawned pickups never land on walls, the snake, a vent, or an unreachable cell', () => {
  for (const cfg of [{ arena: 'garden' }, { arena: 'volcanic' }, { mode: 'challenge', level: 2 }, { mode: 'challenge', level: 4 }, { mode: 'challenge', level: 5 }]) {
    const g = mk(cfg);
    for (let i = 0; i < 250; i++) {
      assert(g.spawnFood(), 'food found');
      const f = g.food;
      assert.strictEqual(g.grid[K(f.x, f.y)], 0, 'not in a wall');
      assert(!g.snake.some((s) => s.x === f.x && s.y === f.y), 'not on the snake');
      assert(!g.vents.some((v) => v.x === f.x && v.y === f.y), 'not on a vent');
      if (g.level() && g.level().noRight) assert(f.x < 10, 'Phase Gate apples stay on the start side');
    }
    g.destroy();
  }
});

console.log('--- Energy Shift ---');
test('needs 30 energy, drains while active, ends at zero, then cools down', () => {
  let g = mk(); g.energy = 29; g.toggleShift(); assert.strictEqual(g.shift.active, false, 'below the threshold');
  g.energy = 50; g.toggleShift(); assert.strictEqual(g.shift.active, true);
  g.update(1000); assert(Math.abs(g.energy - 28) < 0.5, 'drained ~22/s, got ' + g.energy);
  g.update(2000); assert.strictEqual(g.shift.active, false, 'ends when energy is gone'); assert(g.shift.cd > 0);
  g.energy = 90; g.toggleShift(); assert.strictEqual(g.shift.active, false, 'cooldown blocks an immediate re-activation');
  g.update(1300); g.toggleShift(); assert.strictEqual(g.shift.active, true); g.destroy();
});
test('it is not invincibility: the outer wall is still solid while shifted', () => {
  const g = mk(); g.energy = 100; g.toggleShift(); put(g, [[21, 5], [20, 5], [19, 5]], R); g.tick();
  assert.strictEqual(g.state, 'GAMEOVER'); g.destroy();
});
test('shifted, you pass through your own body; unshifted it is fatal', () => {
  const g = mk(); g.energy = 100; g.toggleShift();
  put(g, [[5, 5], [4, 5], [4, 6], [5, 6], [6, 6], [6, 5], [6, 4]], R); g.tick();
  assert.strictEqual(g.state, 'PLAYING'); assert.deepStrictEqual(g.snake[0], { x: 6, y: 5 }); g.destroy();
});
test('shifted, you cannot collect anything: the apple stays where it is', () => {
  const g = mk(); g.energy = 100; g.toggleShift(); const h = g.snake[0]; const len = g.snake.length;
  g.food = { x: h.x + 1, y: h.y }; g.items = [{ type: 'orb', x: h.x + 2, y: h.y, ttl: 9000, max: 9000 }];
  g.tick(); g.tick();
  assert.strictEqual(g.score, 0); assert.strictEqual(g.snake.length, len); assert.strictEqual(g.items.length, 1); g.destroy();
});
test('shifted, you cross obstacles; a clean exit pays a Phase Run bonus', () => {
  const g = mk(); g.energy = 100; g.grid[K(11, 11)] = 1; g.kind[K(11, 11)] = 4;
  g.toggleShift(); g.tick(); g.tick(); assert.strictEqual(g.state, 'PLAYING'); assert.strictEqual(g.shift.crossings, 1);
  g.endShift(); assert.strictEqual(g.state, 'PLAYING'); assert.strictEqual(g.score, 20); assert.strictEqual(g.bd.phase, 20); g.destroy();
});
test('ending the shift while still inside an obstacle is a crash (clearly the rule, never a surprise)', () => {
  const g = mk(); g.energy = 100; g.grid[K(11, 11)] = 1; g.kind[K(11, 11)] = 4;
  g.toggleShift(); g.tick(); assert.deepStrictEqual(g.snake[0], { x: 11, y: 11 }); g.endShift();
  assert.strictEqual(g.state, 'GAMEOVER'); assert.match(g.result.reason, /Phase collapse/); g.destroy();
});
test('unshifted obstacles are fatal', () => {
  const g = mk({ arena: 'garden' }); put(g, [[8, 7], [7, 7], [6, 7]], R); g.tick();
  assert.strictEqual(g.state, 'PLAYING'); g.tick(); assert.strictEqual(g.state, 'GAMEOVER'); assert.match(g.result.reason, /hedge/); g.destroy();
});

console.log('--- Arena hazards ---');
test('lava vents: dormant and warning are safe, only the eruption kills, and it is telegraphed first', () => {
  const g = mk(); g.addVent(12, 11, 0);
  g.update(5); assert.strictEqual(g.vents[0].state, 'warn');
  g.tick(); g.tick(); assert.strictEqual(g.state, 'PLAYING', 'walking over a warning vent is allowed');
  g.vents[0].state = 'erupt'; put(g, [[11, 11], [10, 11], [9, 11]], R); g.tick();
  assert.strictEqual(g.state, 'GAMEOVER'); assert.match(g.result.reason, /lava vent/); g.destroy();
});
test('lava vents: erupt on their own timer after a 1.5s warning', () => {
  const g = mk(); g.addVent(3, 3, 0); g.update(5); assert.strictEqual(g.vents[0].state, 'warn');
  g.update(1600); assert.strictEqual(g.vents[0].state, 'erupt'); g.update(1300); assert.strictEqual(g.vents[0].state, 'dormant'); g.destroy();
});
test('sentry drones patrol a fixed beat and are fatal on contact', () => {
  const g = mk(); g.addDrone({ axis: 'x', fixed: 11, lo: 14, hi: 18 }); assert.strictEqual(g.drones[0].x, 14);
  g.tick(); g.tick(); assert.strictEqual(g.drones[0].x, 15, 'moves one cell every 2 ticks');
  put(g, [[13, 11], [12, 11], [11, 11]], R); g.drones[0].x = 14; g.drones[0].px = 14; g.drones[0].pos = 14; g.drones[0].n = 0; g.tick();
  assert.strictEqual(g.state, 'GAMEOVER'); assert.match(g.result.reason, /sentry/); g.destroy();
});
test('crystals: they flicker for 2.5s before they are solid, dissolve later, and never grow under the snake', () => {
  const g = mk({ arena: 'crystal' }); g.crystals = []; g.crystalTimer = 0; g.crystalCfg = { max: 3, every: 99999, life: 4000 };
  g.update(10); assert.strictEqual(g.crystals.length, 1); const c = g.crystals[0];
  assert.strictEqual(c.state, 'grow'); assert.strictEqual(g.grid[K(c.x, c.y)], 0, 'telegraph is not deadly');
  g.update(2600); assert.strictEqual(c.state, 'solid'); assert.strictEqual(g.grid[K(c.x, c.y)], 1);
  g.update(4100); assert.strictEqual(c.state, 'fade'); assert.strictEqual(g.grid[K(c.x, c.y)], 0);
  const h = g.snake[0]; g.crystals = [{ x: h.x, y: h.y, state: 'grow', t: 0, life: 4000 }]; g.update(10);
  assert.strictEqual(g.crystals[0].state, 'grow', 'postponed while the snake is on the cell'); g.destroy();
});
test('the closing frontier: warned for 4s, then deadly; the head caught inside it dies', () => {
  let g = mk({ mode: 'survival' }); g.closing = { ring: 0, state: 'warn', t: 10 }; g.update(20);
  assert.strictEqual(g.state, 'PLAYING'); assert.strictEqual(g.grid[K(0, 5)], 1); assert.strictEqual(g.kind[K(0, 5)], 3); g.destroy();
  g = mk({ mode: 'survival' }); put(g, [[0, 5], [0, 6], [0, 7]], U); g.closing = { ring: 0, state: 'warn', t: 10 }; g.update(20);
  assert.strictEqual(g.state, 'GAMEOVER'); assert.match(g.result.reason, /closing frontier/); g.destroy();
});

console.log('--- Modes ---');
test('Survival: a wave every 25s speeds the game up and reaching wave 12 is a victory', () => {
  const g = mk({ mode: 'survival' }); const s0 = g.speed;
  g.waveLeft = 10; g.update(20); assert.strictEqual(g.wave, 2); assert.strictEqual(g.speed, s0 - 6);
  for (let i = 0; i < 11 && g.state === 'PLAYING'; i++) { g.waveLeft = 1; g.update(5); }
  assert.strictEqual(g.state, 'GAMEOVER'); assert.strictEqual(g.result.kind, 'victory'); g.destroy();
});
test('Survival: apples do not speed the game up (time does)', () => {
  const g = mk({ mode: 'survival' }); const s0 = g.speed; eatInFront(g); assert.strictEqual(g.speed, s0); g.destroy();
});
test('Time Attack: the clock runs out into TIME UP, and objectives buy time', () => {
  let g = mk({ mode: 'timeattack' }); assert.strictEqual(g.timeLeft, 90000);
  g.update(89000); assert.strictEqual(g.state, 'PLAYING'); g.update(1100); assert.strictEqual(g.state, 'GAMEOVER'); assert.strictEqual(g.result.kind, 'timeup'); g.destroy();
  g = mk({ mode: 'timeattack' });
  for (let i = 0; i < 5; i++) { put(g, [[2, 5], [1, 5], [0, 5]], R); eatInFront(g); }
  assert.strictEqual(g.goalIdx, 1, 'first objective (5 apples) done'); assert(g.timeLeft > 96000, 'bonus time added'); assert(g.score >= 150); g.destroy();
});
test('Time Attack: completing all eight objectives wins and adds a time bonus', () => {
  const g = mk({ mode: 'timeattack' });
  for (let i = 0; i < 8; i++) {
    const t = g.goals[g.goalIdx].type;
    if (t === 'chain') { g.chain = 4; g.comboLeft = 3000; }
    else if (t === 'length') put(g, [[10, 5], [9, 5], [8, 5], [7, 5], [6, 5], [5, 5], [4, 5], [3, 5], [2, 5]], R);
    else if (t === 'shift') { g.energy = 90; g.toggleShift(); g.endShift(); g.shift.cd = 0; g.goalProg = 1; }
    else g.goalProg = g.goals[g.goalIdx].n;
    g.checkGoal();
  }
  assert.strictEqual(g.state, 'GAMEOVER'); assert.strictEqual(g.result.kind, 'victory'); assert.strictEqual(g.result.goals, 8); g.destroy();
});
test('Challenge: clearing a level wins, awards stars by par time, and unlocks the next level', () => {
  const g = mk({ mode: 'challenge', level: 1 });
  for (let i = 0; i < 10; i++) eatInFront(g);
  assert.strictEqual(g.state, 'GAMEOVER'); assert.strictEqual(g.result.kind, 'victory'); assert.strictEqual(g.result.stars, 3);
  assert.strictEqual(g.store.levelUnlocked(2), true); assert.strictEqual(g.store.levelUnlocked(3), false);
  assert(g.store.data.ach.perfect, 'three stars earns Perfect Run'); g.destroy();
});
test('Challenge: Phase Gate is a real puzzle: the barrier kills a plain snake and yields to Energy Shift', () => {
  let g = mk({ mode: 'challenge', level: 4 }); assert.strictEqual(g.energy, 70);
  for (let i = 0; i < 7; i++) g.tick();
  assert.strictEqual(g.state, 'GAMEOVER'); assert.match(g.result.reason, /phase barrier/); g.destroy();
  g = mk({ mode: 'challenge', level: 4 }); g.toggleShift();
  NF_CHALLENGES[3].relays.forEach((r) => g.items.push({ type: 'relay', x: r[0], y: r[1], ttl: Infinity, max: Infinity }));   // mk() clears the board
  for (let i = 0; i < 8; i++) g.tick();
  assert.strictEqual(g.state, 'PLAYING'); assert(g.snake[0].x >= 11, 'crossed into the far side');
  g.tick(); g.tick(); g.endShift(); assert.strictEqual(g.state, 'PLAYING', 'ended the shift on free ground');
  for (const r of NF_CHALLENGES[3].relays) { put(g, [[r[0] - 1, r[1]], [r[0] - 2, r[1]], [r[0] - 3, r[1]]], R); g.tick(); }
  assert.strictEqual(g.result.kind, 'victory'); g.destroy();
});
test('every Challenge level starts on a safe, empty lane', () => {
  NF_CHALLENGES.forEach((lv) => {
    const g = mk({ mode: 'challenge', level: lv.id });
    for (const s of g.snake) assert.strictEqual(g.grid[K(s.x, s.y)], 0, `level ${lv.id} start cell free`);
    const h = g.snake[0]; for (let i = 1; i <= 3; i++) assert.strictEqual(g.grid[K(h.x + i, h.y)], 0, `level ${lv.id} first cells ahead free`);
    g.destroy();
  });
});

console.log('--- Progress and saved data ---');
test('the original best-score key is still written and never lowered', () => {
  const s = new NeonSnakeGame(fake.createContainer(), null); localStorage.clear(); localStorage.setItem(NF_LEGACY_BEST_KEY, '5000');
  const g = mk({ fresh: false }); assert.strictEqual(g.highScore, 5000); eatInFront(g); assert.strictEqual(localStorage.getItem(NF_LEGACY_BEST_KEY), '5000');
  g.award('stars', 6000, false); assert.strictEqual(localStorage.getItem(NF_LEGACY_BEST_KEY), '6010'); g.destroy();
});
test('a finished run is stored (XP, per-arena best, stats) and survives a reload', () => {
  let g = mk(); for (let i = 0; i < 3; i++) { put(g, [[2, 5], [1, 5], [0, 5]], R); eatInFront(g); }
  g.crash('test'); const xp = g.store.data.xp; assert(xp > 0); g.destroy();
  g = mk({ fresh: false }); assert.strictEqual(g.store.data.xp, xp); assert.strictEqual(g.store.data.stats.runs, 1);
  assert(g.store.data.bests['classic|grid|normal'] > 0); g.destroy();
});
test('damaged saved data is ignored safely and the original text is kept as a backup', () => {
  localStorage.clear(); localStorage.setItem(NF_KEY, '{not json');
  const g = mk({ fresh: false }); assert.strictEqual(g.store.damaged, true); assert.strictEqual(g.store.rank, 1);
  assert.strictEqual(localStorage.getItem(NF_KEY + '_damaged_backup'), '{not json', 'nothing destroyed'); g.destroy();
});
test('rank maths, arena unlocks and skin unlocks follow XP', () => {
  assert.strictEqual(nfRankForXp(0), 1); assert.strictEqual(nfRankForXp(100), 2); assert.strictEqual(nfRankForXp(300), 3); assert.strictEqual(nfRankForXp(1500), 6);
  let g = mk(); assert(g.store.arenaUnlocked('grid')); assert(!g.store.arenaUnlocked('garden')); assert(!g.store.skinUnlocked('aurora')); g.destroy();
  g = mk({ store: { xp: 300 } }); assert(g.store.arenaUnlocked('garden')); assert(!g.store.arenaUnlocked('crystal')); assert(g.store.skinUnlocked('aurora')); g.destroy();
  g = mk({ store: { xp: 1500 } }); Object.keys(NF_ARENAS).forEach((a) => assert(g.store.arenaUnlocked(a), a)); g.destroy();
});
test('a locked arena or level cannot be selected from the menu', () => {
  const g = mk(); g.quitToMenu();
  const click = (act, v) => g.onPanelClick({ target: { closest: () => ({ disabled: false, getAttribute: (k) => ({ 'data-act': act, 'data-v': v }[k]) }) } });
  click('arena', 'volcanic'); assert.strictEqual(g.arenaId, 'grid'); click('level', '3'); assert.strictEqual(g.levelNo, 1);
  click('mode', 'survival'); assert.strictEqual(g.mode, 'survival'); g.destroy();
});
test('achievements are granted once, award XP, and the list is complete', () => {
  assert.strictEqual(NF_ACHIEVEMENTS.length, 11);
  const g = mk(); g.maxMult = 4; g.run.maxEnergy = 100; g.crash('x'); const first = g.store.data.xp; assert(g.store.data.ach.chain && g.store.data.ach.overcharged);
  const g2 = mk({ fresh: false }); g2.maxMult = 4; g2.crash('x'); assert(g2.store.data.xp - first < 40, 'not granted a second time'); g.destroy(); g2.destroy();
});
test('quitting a run in progress still counts it; a zero-score run is not committed twice', () => {
  const g = mk(); eatInFront(g); g.quitToMenu(); assert.strictEqual(g.store.data.stats.runs, 1); g.quitToMenu(); assert.strictEqual(g.store.data.stats.runs, 1); g.destroy();
});
test('destroy() removes the keyboard listener and stops the loop', () => {
  const g = mk(); assert(fake.keydownHandlerCount() >= 1); g.destroy(); assert.strictEqual(fake.keydownHandlerCount(), 0);
});

console.log(`\nResults: ${passed}/${total} tests passed.`);
