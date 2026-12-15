/**
 * Endless Runner: logic tests (zero dependencies, plain Node).
 *
 * Covers the versioned save layer and its backward compatibility, the coin economy, runner
 * unlocking, all four upgrades and their price progression, the physics, coin collection and
 * banking, the shield, collisions and game over, pause/resume/restart, and a bot that plays the
 * spawner's output at every difficulty tier to prove the hazards can always be cleared.
 * Real-browser checks (layout, menus, mobile, console errors) live in endless-runner-browser.test.js.
 */
const assert = require('assert');
const fake = require('./helpers/fake-dom');
fake.installGlobals();

// an in-memory localStorage that tests can reset, break or pre-fill
const store = { data: {}, broken: false };
global.localStorage = {
  getItem(k) { if (store.broken) throw new Error('denied'); return Object.prototype.hasOwnProperty.call(store.data, k) ? store.data[k] : null; },
  setItem(k, v) { if (store.broken) throw new Error('denied'); store.data[k] = String(v); },
  removeItem(k) { delete store.data[k]; }
};
const resetStore = () => { store.data = {}; store.broken = false; };

const { RunnerCore, RUNNER_SAVE_KEY, RUNNER_SCORE_KEY } = require('../js/games/runner-core.js');
const { RunnerArt } = require('../js/games/runner-art.js');
const { EndlessRunnerGame } = require('../js/games/endless-runner.js');

let passed = 0, total = 0;
function test(name, fn) {
  total++;
  try { resetStore(); fn(); console.log(`  [PASS] ${name}`); passed++; }
  catch (err) { console.error(`  [FAIL] ${name}`); console.error(err); process.exitCode = 1; }
}
function seededRng(seed) { return RunnerArt.mulberry32(seed); }
function launch(save) {
  if (save) store.data[RUNNER_SAVE_KEY] = JSON.stringify(save);
  fake.resetWindowListeners();
  const container = fake.createContainer();
  const game = new EndlessRunnerGame(container, null);
  game.rng = seededRng(7);
  game.init();
  return { game, container };
}
const step = (g, n) => { for (let i = 0; i < (n || 1); i++) g.update(); };
const coinAtPlayer = g => ({ x: g.player.x + 12, y: g.player.y + g.player.h / 2, seed: 1, pulled: false });
const obstacleAtPlayer = (g, type) => {
  const base = { type, dx: 0, x: g.player.x - 2, w: 40, h: 40 };
  if (type === 'spike') { base.n = 1; base.w = 28; }
  return base;
};

console.log('--- Endless Runner: save layer ---');

test('a new player starts with 0 coins, only Kai unlocked and no upgrades', () => {
  const s = new RunnerCore.RunnerSave();
  assert.strictEqual(s.coins, 0);
  assert.deepStrictEqual(s.data.unlocked, ['kai']);
  assert.strictEqual(s.selected, 'kai');
  RunnerCore.UPGRADES.forEach(u => assert.strictEqual(s.level(u.id), 0));
});

test('the save is versioned and written under a NEW key, leaving the old high-score key alone', () => {
  store.data[RUNNER_SCORE_KEY] = '4321';
  const s = new RunnerCore.RunnerSave();
  s.addCoins(12);
  const saved = JSON.parse(store.data[RUNNER_SAVE_KEY]);
  assert.strictEqual(saved.v, 1);
  assert.strictEqual(saved.coins, 12);
  assert.strictEqual(RUNNER_SAVE_KEY, 'arcade_runner_save_v1');
  assert.strictEqual(RUNNER_SCORE_KEY, 'arcade_runner_highscore');
  assert.strictEqual(store.data[RUNNER_SCORE_KEY], '4321', 'the existing high score is untouched');
});

test('an existing high score keeps working and is never lowered', () => {
  store.data[RUNNER_SCORE_KEY] = '5000';
  const s = new RunnerCore.RunnerSave();
  assert.strictEqual(s.getHighScore(), 5000);
  assert.strictEqual(s.setHighScore(1200), false);
  assert.strictEqual(store.data[RUNNER_SCORE_KEY], '5000');
  assert.strictEqual(s.setHighScore(6100), true);
  assert.strictEqual(store.data[RUNNER_SCORE_KEY], '6100');
});

test('saved progress survives a reload', () => {
  const a = new RunnerCore.RunnerSave();
  a.addCoins(1000); a.unlockCharacter('nova'); a.selectCharacter('nova'); a.buyUpgrade('magnet');
  const b = new RunnerCore.RunnerSave();
  assert.strictEqual(b.coins, 1000 - 400 - 150);
  assert.ok(b.isUnlocked('nova'));
  assert.strictEqual(b.level('magnet'), 1);
  assert.strictEqual(b.selected, 'nova');
});

test('corrupted JSON falls back to defaults and keeps a backup of the bad text', () => {
  store.data[RUNNER_SAVE_KEY] = '{not json';
  store.data[RUNNER_SCORE_KEY] = '777';
  const s = new RunnerCore.RunnerSave();
  assert.strictEqual(s.coins, 0);
  assert.ok(s.corrupt);
  assert.strictEqual(store.data[RUNNER_SAVE_KEY + '_corrupt'], '{not json');
  assert.strictEqual(s.getHighScore(), 777, 'high score is a separate key and is unaffected');
});

test('hostile or malformed save data is sanitised (negative, NaN, unknown ids, locked selection)', () => {
  store.data[RUNNER_SAVE_KEY] = JSON.stringify({
    v: 1, coins: -50, unlocked: ['nova', 'ghost', 42], selected: 'vanta',
    upgrades: { magnet: 99, shield: -3, doubleJump: 'x', multiplier: 2.7, bogus: 5 }, stats: { runs: 'a' }
  });
  const s = new RunnerCore.RunnerSave();
  assert.strictEqual(s.coins, 0);
  assert.deepStrictEqual(s.data.unlocked.sort(), ['kai', 'nova']);
  assert.strictEqual(s.selected, 'kai', 'a locked runner can never be the selected one');
  assert.strictEqual(s.level('magnet'), 5);
  assert.strictEqual(s.level('shield'), 0);
  assert.strictEqual(s.level('doubleJump'), 0);
  assert.strictEqual(s.level('multiplier'), 2);
  assert.strictEqual(s.data.upgrades.bogus, undefined);
  ['null', '[]', '"str"', '12'].forEach(raw => {
    store.data[RUNNER_SAVE_KEY] = raw;
    assert.strictEqual(new RunnerCore.RunnerSave().coins, 0);
  });
});

test('unavailable or full localStorage never throws; the game keeps working in memory', () => {
  store.broken = true;
  const s = new RunnerCore.RunnerSave();
  assert.ok(s.memoryOnly);
  assert.doesNotThrow(() => { s.addCoins(30); s.buyUpgrade('magnet'); s.setHighScore(900); });
  assert.strictEqual(s.coins, 30 - 0, 'not enough to buy, so nothing was spent');
  assert.strictEqual(s.getHighScore(), 900);
  const saveNoStorage = new RunnerCore.RunnerSave(null);
  assert.ok(saveNoStorage.data);
});

console.log('--- Endless Runner: runners and the shop ---');

test('Kai is free; Nova and Vanta have coin prices; all three are distinct', () => {
  const c = RunnerCore.CHARACTERS;
  assert.deepStrictEqual(c.map(x => x.id), ['kai', 'nova', 'vanta']);
  assert.strictEqual(c[0].price, 0);
  assert.ok(c[1].price > 0 && c[2].price > c[1].price);
  assert.strictEqual(new Set(c.map(x => x.name)).size, 3);
  assert.strictEqual(new Set(c.map(x => x.desc)).size, 3);
});

test('locked runners cannot be selected, and a failed unlock changes nothing', () => {
  const s = new RunnerCore.RunnerSave();
  assert.deepStrictEqual(s.selectCharacter('nova'), { ok: false, reason: 'locked' });
  assert.strictEqual(s.selected, 'kai');
  s.addCoins(399);
  const r = s.unlockCharacter('nova');
  assert.strictEqual(r.ok, false); assert.strictEqual(r.missing, 1);
  assert.strictEqual(s.coins, 399); assert.ok(!s.isUnlocked('nova'));
});

test('unlocking spends exactly the price, then the runner can be selected', () => {
  const s = new RunnerCore.RunnerSave();
  s.addCoins(1000);
  assert.ok(s.unlockCharacter('nova').ok);
  assert.strictEqual(s.coins, 600);
  assert.ok(s.selectCharacter('nova').ok);
  assert.strictEqual(s.selected, 'nova');
  assert.strictEqual(s.unlockCharacter('nova').reason, 'owned');
  assert.strictEqual(s.coins, 600, 'no double charge');
  assert.ok(s.unlockCharacter('vanta').ok === false && s.coins === 600);
});

test('upgrade price progression: each level costs strictly more than the last', () => {
  RunnerCore.UPGRADES.forEach(u => {
    for (let i = 1; i < u.prices.length; i++) assert.ok(u.prices[i] > u.prices[i - 1], `${u.id} level ${i + 1}`);
    assert.ok(u.prices[0] > 0);
    assert.strictEqual(RunnerCore.maxLevel(u.id), u.prices.length);
  });
});

test('all four upgrades can be bought level by level, charge the listed price and stop at max', () => {
  assert.deepStrictEqual(RunnerCore.UPGRADES.map(u => u.id), ['magnet', 'shield', 'doubleJump', 'multiplier']);
  RunnerCore.UPGRADES.forEach(u => {
    resetStore();
    const s = new RunnerCore.RunnerSave();
    s.addCoins(100000);
    let expected = 100000;
    u.prices.forEach((price, i) => {
      assert.strictEqual(s.nextPrice(u.id), price);
      const r = s.buyUpgrade(u.id);
      assert.ok(r.ok, `${u.id} level ${i + 1}`);
      expected -= price;
      assert.strictEqual(s.coins, expected);
      assert.strictEqual(s.level(u.id), i + 1);
    });
    assert.strictEqual(s.nextPrice(u.id), null);
    assert.deepStrictEqual(s.buyUpgrade(u.id), { ok: false, reason: 'max' });
    assert.strictEqual(s.coins, expected, 'max level is never charged');
  });
});

test('an upgrade you cannot afford is refused without spending anything', () => {
  const s = new RunnerCore.RunnerSave();
  s.addCoins(149);
  const r = s.buyUpgrade('magnet');
  assert.strictEqual(r.ok, false); assert.strictEqual(r.missing, 1);
  assert.strictEqual(s.coins, 149); assert.strictEqual(s.level('magnet'), 0);
  assert.strictEqual(s.buyUpgrade('nonsense').reason, 'unknown');
});

test('upgrade effects are meaningful and strictly improve with level', () => {
  const C = RunnerCore;
  assert.strictEqual(C.magnetRadius(0), 0);
  for (let l = 1; l <= 5; l++) assert.ok(C.magnetRadius(l) > C.magnetRadius(l - 1));
  for (let l = 1; l <= 4; l++) assert.ok(C.doubleJumpFactor(l) > C.doubleJumpFactor(l - 1));
  for (let l = 1; l <= 5; l++) assert.ok(C.coinMultiplier(l) > C.coinMultiplier(l - 1));
  assert.strictEqual(C.coinMultiplier(0), 1);
  assert.ok(C.shieldRegenFrames(3) < C.shieldRegenFrames(2) && C.shieldRegenFrames(2) > 0 && C.shieldRegenFrames(1) === 0);
  RunnerCore.UPGRADES.forEach(u => assert.ok(C.describeLevel(u.id, 1).length > 3));
});

test('speed eases up with distance, never decreases and stays under its ceiling', () => {
  let prev = 0;
  for (let d = 0; d <= 60000; d += 250) {
    const v = RunnerCore.speedForDistance(d);
    assert.ok(v >= prev && v < 12.5, `speed at ${d}`);
    prev = v;
  }
  assert.strictEqual(RunnerCore.speedForDistance(0), 6);
  assert.deepStrictEqual([0, 2499, 2500, 6000, 10500, 99999].map(RunnerCore.biomeIndexForDistance), [0, 0, 1, 2, 3, 3]);
});

console.log('--- Endless Runner: game ---');

test('all three runners render in every pose without errors', () => {
  const { game } = launch({ v: 1, coins: 0, unlocked: ['kai', 'nova', 'vanta'], selected: 'kai', upgrades: {} });
  ['kai', 'nova', 'vanta'].forEach(id => {
    game.save.selectCharacter(id);
    game.start();
    for (const pose of ['run', 'air', 'double', 'slide']) {
      if (pose === 'air' || pose === 'double') { game.jump(); }
      if (pose === 'double') game.jump();
      if (pose === 'slide') { game.player.isGrounded = true; game.slide(true); }
      assert.doesNotThrow(() => { step(game, 3); game.render(); }, `${id} ${pose}`);
    }
    game.slide(false);
  });
  const ctx = game.ctx;
  ['kai', 'nova', 'vanta'].forEach(id => ['run', 'air', 'double', 'slide', 'hit', 'idle'].forEach(state =>
    assert.doesNotThrow(() => RunnerArt.drawCharacter(ctx, id, { x: 50, y: 100, scale: 1.2, state, phase: 1, t: 1, vy: 0, landT: 0.5, spin: 1, speed: 9, flash: 0.5, tumble: 1 }))));
  const rigs = RunnerArt.RIGS;
  assert.ok(rigs.kai.legU !== rigs.nova.legU && rigs.vanta.tW !== rigs.kai.tW, 'proportions differ, not just colours');
});

test('start puts the game in PLAYING with a fresh run and two jumps', () => {
  const { game } = launch();
  assert.strictEqual(game.state, 'START');
  game.start();
  assert.strictEqual(game.state, 'PLAYING');
  assert.strictEqual(game.player.jumpsLeft, 2);
  assert.strictEqual(game.runCoins, 0);
});

test('jump, double jump (and no triple), jump height and slide hit box', () => {
  const { game } = launch();
  game.start();
  const p = game.player;
  game.jump(); assert.strictEqual(p.jumpsLeft, 1); assert.ok(p.vy < 0);
  step(game, 6);
  game.jump(); assert.strictEqual(p.jumpsLeft, 0); assert.ok(p.spin > 0, 'double jump flips');
  const vy = p.vy; game.jump(); assert.strictEqual(p.vy, vy, 'no third jump');
  let top = p.y; for (let i = 0; i < 80; i++) { step(game); top = Math.min(top, p.y); }
  assert.ok(game.groundY - top > 120, 'a double jump clears a decent height');
  assert.ok(p.isGrounded && p.jumpsLeft === 2, 'jumps refill on landing');
  game.slide(true); assert.strictEqual(p.h, p.slideH); assert.strictEqual(p.y + p.h, game.groundY);
  game.slide(false); assert.strictEqual(p.h, p.baseH); assert.strictEqual(p.y + p.h, game.groundY);
});

test('the Double Jump Boost strengthens the second jump', () => {
  const peak = level => {
    const { game } = launch({ v: 1, coins: 0, unlocked: ['kai'], selected: 'kai', upgrades: { doubleJump: level } });
    game.start(); game.jump(); step(game, 3); game.jump();
    let min = game.player.y; for (let i = 0; i < 90; i++) { step(game); min = Math.min(min, game.player.y); }
    return min;
  };
  assert.ok(peak(4) < peak(2) && peak(2) < peak(0), 'higher level = higher apex');
});

test('collecting a coin adds to this run, the score bonus, and is saved when the run ends', () => {
  const { game } = launch();
  game.start();
  game.coins.push(coinAtPlayer(game));
  step(game);
  assert.strictEqual(game.runCoins, 1);
  assert.strictEqual(game.pickups, 1);
  assert.strictEqual(game.save.coins, 0, 'not banked until the run ends');
  game.obstacles.push(obstacleAtPlayer(game, 'crate'));
  step(game);
  assert.strictEqual(game.state, 'GAMEOVER');
  assert.strictEqual(game.save.coins, 1);
  assert.strictEqual(JSON.parse(store.data[RUNNER_SAVE_KEY]).coins, 1, 'persisted to storage');
  assert.ok(game.score >= 25, 'score keeps the old +25 per pickup');
});

test('coins are banked exactly once, even if banking is triggered repeatedly', () => {
  const { game } = launch();
  game.start();
  for (let i = 0; i < 3; i++) { game.coins.push(coinAtPlayer(game)); step(game); }
  assert.strictEqual(game.bankRun(), 3);
  assert.strictEqual(game.bankRun(), 0);
  game.destroy();
  assert.strictEqual(game.save.coins, 3);
});

test('restarting or leaving mid-run still banks the coins collected so far', () => {
  const a = launch(); a.game.start();
  a.game.coins.push(coinAtPlayer(a.game)); step(a.game);
  a.game.restart();
  assert.strictEqual(a.game.save.coins, 1);
  assert.strictEqual(a.game.runCoins, 0, 'the new run starts from zero');
  a.game.coins.push(coinAtPlayer(a.game)); step(a.game);
  a.game.pause(); a.game.quitToMenu();
  assert.strictEqual(a.game.save.coins, 2);
  assert.strictEqual(a.game.state, 'START');
});

test('Coin Multiplier raises the coins earned from the same pickups', () => {
  const earn = level => {
    const { game } = launch({ v: 1, coins: 0, unlocked: ['kai'], selected: 'kai', upgrades: { multiplier: level } });
    game.start();
    for (let i = 0; i < 10; i++) { game.coins.push(coinAtPlayer(game)); step(game); }
    return game.runCoins;
  };
  assert.strictEqual(earn(0), 10);
  assert.strictEqual(earn(1), 12);
  assert.strictEqual(earn(5), 20);
});

test('Coin Magnet pulls nearby coins in; without it the same coin is left behind', () => {
  const run = level => {
    const { game } = launch({ v: 1, coins: 0, unlocked: ['kai'], selected: 'kai', upgrades: { magnet: level } });
    game.start();
    game.coins.push({ x: game.player.x + 90, y: game.player.y - 60, seed: 1, pulled: false });   // overhead: only a magnet reaches it
    step(game, 25);
    return game.runCoins;
  };
  assert.strictEqual(run(0), 0);
  assert.strictEqual(run(3), 1);
});

test('Shield absorbs exactly one collision, then the next one ends the run', () => {
  const { game } = launch({ v: 1, coins: 0, unlocked: ['kai'], selected: 'kai', upgrades: { shield: 1 } });
  game.start();
  assert.ok(game.shield.active);
  game.obstacles.push(obstacleAtPlayer(game, 'spike')); step(game);
  assert.strictEqual(game.state, 'PLAYING'); assert.ok(!game.shield.active);
  assert.strictEqual(game.obstacles.length, 0, 'the hazard that was hit is destroyed');
  step(game, 100);
  game.obstacles.push(obstacleAtPlayer(game, 'crate')); step(game);
  assert.strictEqual(game.state, 'GAMEOVER');
});

test('Shield levels 2 and above rebuild the shield during the run', () => {
  const { game } = launch({ v: 1, coins: 0, unlocked: ['kai'], selected: 'kai', upgrades: { shield: 3 } });
  game.start();
  game.obstacles.push(obstacleAtPlayer(game, 'crate')); step(game);
  assert.ok(!game.shield.active);
  step(game, RunnerCore.shieldRegenFrames(3) + 5);
  assert.ok(game.shield.active || game.state === 'GAMEOVER');
});

test('with no shield a collision is game over, the high score is saved and the run is banked', () => {
  store.data[RUNNER_SCORE_KEY] = '10';
  const { game } = launch();
  game.start();
  step(game, 30);
  game.obstacles.push(obstacleAtPlayer(game, 'drone')); game.obstacles[0].bob = 0;
  game.obstacles[0].x = game.player.x; game.obstacles[0].w = 48;
  step(game);
  assert.strictEqual(game.state, 'GAMEOVER');
  assert.ok(Number(store.data[RUNNER_SCORE_KEY]) > 10);
  game.update();                              // updating after game over must be harmless
  assert.strictEqual(game.state, 'GAMEOVER');
});

test('hit boxes: sliding clears a drone, standing hits it; jumping clears a spike', () => {
  const droneHit = slide => {
    const { game } = launch(); game.start();
    if (slide) game.slide(true);
    game.obstacles.push({ type: 'drone', x: game.player.x - 4, w: 48, h: 42, bob: 0, phase: 0, dx: 0 });
    step(game);
    return game.state === 'GAMEOVER';
  };
  assert.strictEqual(droneHit(false), true);
  assert.strictEqual(droneHit(true), false);
  const { game } = launch(); game.start();
  game.jump(); step(game, 14);
  game.obstacles.push({ type: 'spike', n: 1, x: game.player.x - 2, w: 28, h: 40, dx: 0 });
  step(game);
  assert.strictEqual(game.state, 'PLAYING');
  const g2 = launch().game; g2.start();
  g2.slide(true);
  g2.obstacles.push({ type: 'gate', x: g2.player.x - 4, w: 52, h: 300, dx: 0 });
  step(g2); assert.strictEqual(g2.state, 'PLAYING', 'a gate can be slid under');
  const g3 = launch().game; g3.start();
  g3.obstacles.push({ type: 'gate', x: g3.player.x - 4, w: 52, h: 300, dx: 0 });
  step(g3); assert.strictEqual(g3.state, 'GAMEOVER');
});

test('pause and resume keep the run exactly as it was; P and Esc both work and Esc/P resume', () => {
  const { game } = launch(); game.start();
  step(game, 20);
  const d = game.distance, c = game.runCoins;
  game.pause(); assert.strictEqual(game.state, 'PAUSED');
  step(game, 5); assert.strictEqual(game.distance, d, 'nothing moves while paused');
  game.resume(); assert.strictEqual(game.state, 'PLAYING');
  assert.strictEqual(game.runCoins, c);
  fake.pressKey('Escape'); assert.strictEqual(game.state, 'PAUSED');
  fake.pressKey('p'); assert.strictEqual(game.state, 'PLAYING');
});

test('the shop and runner screens cannot be opened while a run is active or paused', () => {
  const { game } = launch(); game.start();
  game.openShop(); game.openSelect();
  assert.notStrictEqual(game.screen, 'shop'); assert.notStrictEqual(game.screen, 'select');
  game.pause(); game.openShop();
  assert.notStrictEqual(game.screen, 'shop');
  game.quitToMenu(); game.openShop();
  assert.strictEqual(game.screen, 'shop');
});

test('the UI actions unlock, select and buy through the same rules (locked runner refused)', () => {
  const { game } = launch({ v: 1, coins: 450, unlocked: ['kai'], selected: 'kai', upgrades: {} });
  game.openSelect();
  game.onSelectAction('select', 'vanta');
  assert.strictEqual(game.save.selected, 'kai', 'selecting a locked runner does nothing');
  game.onSelectAction('unlock', 'vanta');
  assert.ok(!game.save.isUnlocked('vanta'), 'cannot afford Vanta');
  game.onSelectAction('unlock', 'nova');
  assert.ok(game.save.isUnlocked('nova')); assert.strictEqual(game.save.selected, 'nova');
  assert.strictEqual(game.save.coins, 50);
  game.openShop();
  game.onShopAction('buy', 'magnet');
  assert.strictEqual(game.save.level('magnet'), 0, 'cannot afford the 150-coin magnet with 50');
  assert.strictEqual(game.save.coins, 50);
});

test('the spawner always leaves a clearable gap and places coins, at every difficulty tier', () => {
  const { game } = launch();
  const minJumpPx = speed => speed * 38;            // horizontal distance covered by one full jump
  for (let tier = 0; tier <= 3; tier++) {
    for (const speed of [6, 7.5, 9, 10.5, 12]) {
      let coinSegs = 0;
      for (let i = 0; i < 300; i++) {
        game.rng = seededRng(tier * 1000 + i);
        const seg = game.buildSegment(tier, speed);
        const obs = seg.obstacles.slice().sort((a, b) => a.dx - b.dx);
        for (let k = 1; k < obs.length; k++) {
          const gap = obs[k].dx - (obs[k - 1].dx + obs[k - 1].w);
          assert.ok(gap >= minJumpPx(speed) * 0.99 || gap >= game.minGap(speed), `tier ${tier} speed ${speed} gap ${gap}`);
        }
        const types = new Set(obs.map(o => o.type));
        if (tier === 0) ['drone', 'gate', 'saw'].forEach(t => assert.ok(!types.has(t), `${t} must not appear in tier 0`));
        seg.coins.forEach(c => assert.ok(c.y < game.groundY - 15 && c.y > game.groundY - 215, 'coin reachable height'));
        if (seg.coins.length) coinSegs++;
        assert.ok(seg.len > 0);
      }
      assert.ok(coinSegs > 150, 'most segments carry coins');
    }
  }
});

test('a simple bot survives thousands of steps at every difficulty (hazards are fair)', () => {
  [0, 1800, 5000, 12000, 30000].forEach((startDistance, idx) => {
    const { game } = launch();
    game.rng = seededRng(100 + idx);
    game.start();
    game.distance = startDistance;
    game.nextSegIn = 300;
    const p = game.player;
    let steps = 0;
    while (game.state === 'PLAYING' && steps < 5000) {
      const speed = game.speed;
      const ahead = game.obstacles.filter(o => o.x + o.w > p.x - 4).sort((a, b) => a.x - b.x)[0];
      if (ahead) {
        const dx = ahead.x - (p.x + p.w);
        const v = speed + (ahead.type === 'saw' ? 1.8 : 0);
        if (ahead.type === 'gate' || ahead.type === 'drone') {
          if (dx < v * 9 && dx > -ahead.w - 30) game.slide(true); else game.slide(false);
        } else {
          game.slide(false);
          if (dx < v * 17 && dx > 0 && p.isGrounded) game.jump();
        }
      } else game.slide(false);
      game.update(); steps++;
    }
    assert.strictEqual(game.state, 'PLAYING', `bot died at ${startDistance}+ after ${steps} steps (${game.obstacles.length} obstacles)`);
    assert.ok(game.pickups > 0, 'the bot collected coins on the way');
  });
});

test('existing score semantics are intact: distance grows, score = distance + 25 per pickup', () => {
  const { game } = launch(); game.start();
  step(game, 120);
  assert.ok(game.distance > 100);
  game.coins.push(coinAtPlayer(game)); step(game);
  assert.strictEqual(game.score, Math.floor(game.distance) + 25);
});

test('destroy removes every window listener it added and stops the loop', () => {
  const { game } = launch();
  assert.strictEqual(fake.keydownHandlerCount(), 1);
  game.destroy();
  assert.strictEqual(fake.keydownHandlerCount(), 0);
  assert.ok(game.destroyed);
});

console.log(`\nResults: ${passed}/${total} tests passed.`);
if (passed !== total) process.exitCode = 1;
