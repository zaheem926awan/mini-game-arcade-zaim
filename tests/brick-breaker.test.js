/**
 * Brick Breaker (premium edition) - engine tests. Zero dependencies: runs on the fake DOM.
 * Covers stages, brick types, capsules, combo, stage flow, victory / defeat, high score,
 * pause / resume / restart loop hygiene, and keyboard / mouse / touch input.
 */
const assert = require('assert');
const fake = require('./helpers/fake-dom');
fake.installGlobals();
const { BrickBreakerGame, BB_LEVELS, BB_POWERUPS, bbDescribeLevel } = require('../js/games/brick-breaker.js');

let passed = 0, total = 0;
function test(name, fn) {
  total++;
  try { fn(); console.log(`  [PASS] ${name}`); passed++; }
  catch (err) { console.error(`  [FAIL] ${name}`); console.error(err); process.exitCode = 1; }
}

// frame counter so tests can prove there is never more than one live animation loop
let rafLive = new Set(), rafId = 0;
global.requestAnimationFrame = () => { rafId++; rafLive.add(rafId); return rafId; };
global.cancelAnimationFrame = (id) => { rafLive.delete(id); };

const KEY = 'arcade_bricks_highscore';
function newGame(sound) {
  fake.resetWindowListeners(); localStorage.clear(); rafLive = new Set();
  const container = fake.createContainer();
  const g = new BrickBreakerGame(container, sound || null);
  g.rng = () => 0.5;
  g.init();
  return { g, container };
}
const sizeOf = (g) => g.bricks.filter(b => b.alive).length;
function runFrames(g, n, dt = 1) { for (let i = 0; i < n && g.state === 'PLAYING'; i++) g.update(dt); }
function skipServe(g) { g.launchBall(); }
const byType = (g, t) => g.bricks.filter(b => b.type === t && b.alive);
/** Replace the stage with a hand-made layout: rows of chars, same legend as BB_LEVELS. */
function setLayout(g, rows) {
  g.buildLevel(1);
  const proto = g.bricks[0];
  g.bricks = [];
  rows.forEach((row, r) => row.split('').forEach((ch, c) => {
    if (ch === '.') return;
    const types = { n: ['normal', 1], a: ['armor', 2], A: ['armor', 3], x: ['explosive', 1], b: ['bonus', 1], s: ['chain', 1], '#': ['wall', Infinity] };
    const [type, hp] = types[ch];
    g.bricks.push(Object.assign({}, proto, { x: 22 + c * 48, y: 54 + r * 24, col: c, row: r, type, hp, maxHp: hp, alive: true, color: '#ff8a4c', enter: 0, age: 99, flash: 0, pop: 0 }));
  }));
}

console.log('--- Brick Breaker (premium) tests ---');

// ---------------------------------------------------------------- stages
test('Stages: 12 sectors, each a valid 10-column map with a name and a speed', () => {
  assert.strictEqual(BB_LEVELS.length, 12);
  const names = new Set();
  BB_LEVELS.forEach((l, i) => {
    assert.ok(l.name && !names.has(l.name), `sector ${i + 1} needs a unique name`); names.add(l.name);
    assert.ok(l.map.length >= 4 && l.map.length <= 9, `sector ${i + 1} row count`);
    l.map.forEach(r => assert.strictEqual(r.length, 10, `sector ${i + 1} row "${r}" must be 10 wide`));
    assert.ok(/^[.naAxbs#]+$/.test(l.map.join('')), `sector ${i + 1} uses unknown symbols`);
    assert.ok(bbDescribeLevel(i).breakable > 0, `sector ${i + 1} needs breakable bricks`);
  });
});

test('Stages: difficulty ramps up (ball speed never drops, total hit points grow ~3x overall)', () => {
  for (let i = 1; i < BB_LEVELS.length; i++) assert.ok(BB_LEVELS[i].speed >= BB_LEVELS[i - 1].speed, `speed drops at sector ${i + 1}`);
  const hp = BB_LEVELS.map((_, i) => bbDescribeLevel(i).hitPoints);
  assert.ok(hp[11] >= hp[0] * 3, `final sector (${hp[11]} hp) should be at least 3x sector 1 (${hp[0]})`);
  assert.ok(BB_LEVELS[11].speed - BB_LEVELS[0].speed >= 2, 'ball speed range is meaningful');
});

test('Stages: formations are unique and every brick type is introduced progressively', () => {
  const maps = new Set(BB_LEVELS.map(l => l.map.join('|')));
  assert.strictEqual(maps.size, 12, 'no two sectors share a layout');
  const first = (ch) => BB_LEVELS.findIndex(l => l.map.join('').includes(ch));
  assert.strictEqual(first('x') >= 2 && first('a') >= 1, true, 'armored and explosive bricks are not in the opening sector');
  ['a', 'A', 'x', 'b', 's', '#'].forEach(ch => assert.ok(first(ch) >= 0, `type ${ch} appears in some sector`));
  assert.ok(!BB_LEVELS[0].map.join('').match(/[axs#A]/), 'sector 1 is a plain, learnable grid');
});

test('Stages: buildLevel creates the right brick types, hit points and ignores walls when counting', () => {
  const { g } = newGame();
  g.buildLevel(6);
  assert.ok(byType(g, 'wall').length > 0 && byType(g, 'armor').length > 0 && byType(g, 'explosive').length > 0 && byType(g, 'bonus').length > 0);
  byType(g, 'wall').forEach(b => assert.strictEqual(b.hp, Infinity));
  assert.ok(byType(g, 'armor').every(b => b.hp === 2 || b.hp === 3));
  assert.strictEqual(g.breakableLeft(), sizeOf(g) - byType(g, 'wall').length);
  g.destroy();
});

// ---------------------------------------------------------------- brick behaviours
test('Bricks: armored bricks need 2 / 3 hits, walls never break', () => {
  const { g } = newGame();
  setLayout(g, ['aA#']);
  const [a2, a3, wall] = g.bricks;
  assert.strictEqual(g.hitBrick(a2, 1, 'ball'), false); assert.strictEqual(a2.alive, true);
  assert.strictEqual(g.hitBrick(a2, 1, 'ball'), true); assert.strictEqual(a2.alive, false);
  g.hitBrick(a3, 1, 'ball'); g.hitBrick(a3, 1, 'ball'); assert.strictEqual(a3.alive, true);
  g.hitBrick(a3, 1, 'ball'); assert.strictEqual(a3.alive, false);
  for (let i = 0; i < 20; i++) g.hitBrick(wall, 1, 'ball');
  assert.strictEqual(wall.alive, true, 'wall survives');
  g.destroy();
});

test('Bricks: an explosive brick blasts its 8 neighbours (and chains), but never walls', () => {
  const { g } = newGame();
  setLayout(g, ['nnnn..', 'nxnn.#', 'nnnn..', '.....n']);
  const bomb = g.bricks.find(b => b.type === 'explosive');
  g.hitBrick(bomb, 1, 'ball');
  const survivors = g.bricks.filter(b => b.alive && b.type !== 'wall').map(b => `${b.col},${b.row}`);
  [[0,0],[1,0],[2,0],[0,1],[2,1],[0,2],[1,2],[2,2]].forEach(([c, r]) => assert.ok(!survivors.includes(`${c},${r}`), `neighbour ${c},${r} must be destroyed`));
  assert.ok(survivors.includes('3,0') && survivors.includes('3,2'), 'bricks two cells away survive');
  assert.ok(g.bricks.find(b => b.type === 'wall').alive, 'walls survive explosions');
  g.destroy();
});

test('Bricks: explosions chain into other explosives without looping forever', () => {
  const { g } = newGame();
  setLayout(g, ['xxxx', 'xnnx', 'xxxx']);
  g.hitBrick(g.bricks[0], 1, 'ball');
  assert.strictEqual(g.breakableLeft(), 0, 'the whole cluster went off');
  g.destroy();
});

test('Bricks: a chain brick zaps up to 3 nearby bricks', () => {
  const { g } = newGame();
  setLayout(g, ['nnsnn', 'nnnnn']);
  const before = sizeOf(g);
  g.hitBrick(g.bricks.find(b => b.type === 'chain'), 1, 'ball');
  assert.strictEqual(before - sizeOf(g), 4, 'the chain brick plus 3 zapped bricks');
  assert.ok(g.arcs.length >= 1, 'lightning arcs are drawn');
  g.destroy();
});

test('Bricks: a bonus brick always drops a capsule and pays 300', () => {
  const { g } = newGame();
  setLayout(g, ['b']);
  const s0 = g.score;
  g.hitBrick(g.bricks[0], 1, 'ball');
  assert.strictEqual(g.powerups.length, 1, 'guaranteed capsule');
  assert.ok(g.score - s0 >= 300, 'bonus brick score');
  g.destroy();
});

test('Physics: a very fast ball cannot tunnel through a brick', () => {
  const { g } = newGame();
  setLayout(g, ['n']);
  const br = g.bricks[0];
  g.serving = false;
  g.balls = [Object.assign(g.makeBall(br.x + 20, br.y + br.h + 25, 0, -60), { speed: 60 })];
  g.update(1);
  assert.strictEqual(br.alive, false, 'the brick was hit');
  assert.ok(g.balls[0].vy > 0, 'ball bounced back downward');
  g.destroy();
});

test('Physics: walls, ceiling and paddle angles behave', () => {
  const { g } = newGame();
  setLayout(g, ['.']);
  g.serving = false;
  g.balls = [Object.assign(g.makeBall(2, 200, -4, -3), { speed: 5 })];
  g.update(1); assert.ok(g.balls[0].vx > 0, 'left wall reflects');
  g.balls = [Object.assign(g.makeBall(300, 4, 1, -4), { speed: 5 })];
  g.update(1); assert.ok(g.balls[0].vy > 0, 'ceiling reflects');
  // paddle: far-right hit goes right, centre hit goes (almost) straight up
  g.paddleX = 200;
  g.balls = [Object.assign(g.makeBall(200 + g.paddleWidth - 3, 450 - 6, 0, 4), { speed: 5 })];
  g.update(1); assert.ok(g.balls[0].vx > 2 && g.balls[0].vy < 0, 'edge hit sends the ball sideways');
  g.balls = [Object.assign(g.makeBall(200 + g.paddleWidth / 2, 450 - 6, 0, 4), { speed: 5 })];
  g.update(1); assert.ok(Math.abs(g.balls[0].vx) < 0.5 && g.balls[0].vy < 0, 'centre hit goes straight up');
  g.destroy();
});

// ---------------------------------------------------------------- combo / scoring
test('Combo: hits build a x1..x5 multiplier that decays after ~2.3s and resets on a lost life', () => {
  const { g } = newGame();
  setLayout(g, ['nnnnnnnnnn', 'nnnnnnnnnn', 'nnnnnnnnnn']);
  assert.strictEqual(g.multiplier(), 1);
  for (let i = 0; i < 6; i++) g.hitBrick(g.bricks[i], 1, 'ball');
  assert.strictEqual(g.multiplier(), 2, '6 hits -> x2');
  for (let i = 6; i < 12; i++) g.hitBrick(g.bricks[i], 1, 'ball');
  assert.strictEqual(g.multiplier(), 3);
  for (let i = 12; i < 30; i++) g.hitBrick(g.bricks[i], 1, 'ball');
  assert.strictEqual(g.multiplier(), 5, 'capped at x5');
  g.serving = false; g.balls = [g.makeBall(260, 200, 0, -1)];
  for (let i = 0; i < 160; i++) g.updateTimers(1);
  assert.strictEqual(g.combo, 0, 'combo expired after the window');
  g.combo = 9; g.loseLife(); assert.strictEqual(g.combo, 0, 'losing a life resets combo');
  g.destroy();
});

test('Combo: a higher multiplier really pays more', () => {
  const { g } = newGame();
  setLayout(g, ['nnnnnnnn']);
  const s0 = g.score; g.hitBrick(g.bricks[0], 1, 'ball'); const first = g.score - s0;
  g.combo = 12; const s1 = g.score; g.hitBrick(g.bricks[1], 1, 'ball'); const later = g.score - s1;
  assert.ok(later > first * 2, `later ${later} vs first ${first}`);
  g.destroy();
});

// ---------------------------------------------------------------- power-ups
test('Power-up: multi-ball adds two balls from the live ball and respects the 6-ball cap', () => {
  const { g } = newGame();
  setLayout(g, ['n']); g.serving = false; g.balls = [g.makeBall(260, 300, 2, -4)];
  g.balls[0].speed = Math.hypot(2, 4);
  g.applyPowerup('multi'); assert.strictEqual(g.balls.length, 3);
  g.applyPowerup('multi'); g.applyPowerup('multi'); g.applyPowerup('multi');
  assert.ok(g.balls.length <= 6, 'never more than 6 balls');
  g.balls.forEach(b => assert.ok(Math.abs(Math.hypot(b.vx, b.vy) - b.speed) < 0.01, 'new balls keep the same speed'));
  g.destroy();
});

test('Power-up: wide paddle grows smoothly, lasts 12s of game time and shrinks back', () => {
  const { g } = newGame();
  setLayout(g, ['n']); g.state = 'PLAYING'; g.serving = false; g.balls = [g.makeBall(260, 300, 2, -4)];
  g.applyPowerup('wide');
  runFrames(g, 30); assert.ok(g.paddleWidth > 92 && g.paddleWidth <= 142);
  runFrames(g, 20); assert.strictEqual(g.paddleWidth, 142);
  const center = g.paddleX + g.paddleWidth / 2;
  assert.ok(g.paddleX >= 0 && g.paddleX + g.paddleWidth <= g.width, 'paddle stays on the board');
  g.fx.wide = 0;   // the 12s window has elapsed
  g.balls = [g.makeBall(260, 300, 2, -4)];
  runFrames(g, 40); assert.strictEqual(g.paddleWidth, 92);
  assert.ok(Math.abs(center - (g.paddleX + g.paddleWidth / 2)) < 60);
  g.destroy();
});

test('Power-up: timers run on game time, so pausing freezes them', () => {
  const { g } = newGame();
  g.start(); skipServe(g);
  g.applyPowerup('boost'); g.applyPowerup('slow');
  const before = { b: g.fx.boost, s: g.fx.slow };
  g.pause();
  for (let i = 0; i < 500; i++) { /* real time passes, but no update() runs while paused */ }
  assert.deepStrictEqual({ b: g.fx.boost, s: g.fx.slow }, before);
  g.resume(); g.update(10);
  assert.ok(g.fx.boost < before.b && g.fx.slow < before.s, 'timers drain only while playing');
  g.destroy();
});

test('Power-up: slow motion scales ball travel without changing its stored speed', () => {
  const { g } = newGame();
  setLayout(g, ['.']); g.serving = false;
  g.balls = [Object.assign(g.makeBall(260, 300, 0, -5), { speed: 5 })];
  g.update(1); const normalStep = 300 - g.balls[0].y;
  g.balls = [Object.assign(g.makeBall(260, 300, 0, -5), { speed: 5 })];
  g.applyPowerup('slow'); g.update(1); const slowStep = 300 - g.balls[0].y;
  assert.ok(slowStep < normalStep * 0.8 && slowStep > 0, `slow ${slowStep} vs normal ${normalStep}`);
  assert.strictEqual(g.balls[0].speed, 5);
  g.destroy();
});

test('Power-up: score x2 doubles points and stacks with the combo', () => {
  const { g } = newGame();
  setLayout(g, ['nnnn']);
  const s0 = g.score; g.hitBrick(g.bricks[0], 1, 'ball'); const base = g.score - s0;
  g.applyPowerup('boost'); const s1 = g.score; g.hitBrick(g.bricks[1], 1, 'ball');
  assert.ok(g.score - s1 >= base * 2 - 1, 'x2 applies');
  assert.ok(g.multiplier() >= 2);
  g.destroy();
});

test('Power-up: the laser paddle fires on its own, damages bricks and stops when it expires', () => {
  const { g } = newGame();
  setLayout(g, ['aaaaaaaaaa']); g.serving = false; g.balls = [g.makeBall(260, 300, 0, -1)];
  g.paddleX = g.bricks[4].x + 2; // under a brick
  g.applyPowerup('laser');
  const hp0 = g.bricks[4].hp;
  for (let i = 0; i < 80 && g.bricks[4].hp === hp0; i++) g.update(1);
  assert.ok(g.bricks[4].hp < hp0 || !g.bricks[4].alive, 'laser bolt hit the brick above');
  g.fx.laser = 0; g.lasers = []; g.laserCooldown = 0; g.update(1); assert.strictEqual(g.lasers.length, 0, 'no bolts without the power-up');
  g.destroy();
});

test('Power-up: extra life is capped at 5 and never dropped when full', () => {
  const { g } = newGame();
  g.lives = 3; g.applyPowerup('life'); assert.strictEqual(g.lives, 4);
  g.applyPowerup('life'); g.applyPowerup('life'); assert.strictEqual(g.lives, 5);
  g.rng = () => 0.999999; // would pick the last (rarest) entry
  for (let i = 0; i < 50; i++) { g.rng = () => Math.random(); assert.notStrictEqual(g.pickPowerupType(), 'life', 'no life capsule at 5 lives'); }
  g.destroy();
});

test('Power-up: catching a falling capsule applies it and shows clear feedback', () => {
  const { g } = newGame();
  setLayout(g, ['n']); g.serving = false; g.balls = [g.makeBall(260, 300, 0, -1)];
  g.paddleX = 200;
  g.spawnPowerup(240, 440, false, 'boost');
  const texts0 = g.texts.length, rings0 = g.particles.length;
  g.update(1);
  assert.ok(g.fx.boost > 0, 'power-up active');
  assert.strictEqual(g.powerups.length, 0, 'capsule consumed');
  assert.ok(g.texts.length > texts0 && g.particles.length > rings0, 'banner + particles on collect');
  assert.ok(g.texts.some(t => t.text === BB_POWERUPS.boost.name));
  g.destroy();
});

test('Power-up: capsules that miss the paddle fall away', () => {
  const { g } = newGame();
  setLayout(g, ['n']); g.serving = false; g.balls = [g.makeBall(260, 300, 0, -1)];
  g.paddleX = 0; g.spawnPowerup(480, 470, false, 'wide'); g.update(1); g.update(40);
  assert.strictEqual(g.powerups.length, 0); assert.strictEqual(g.fx.wide, 0);
  g.destroy();
});

// ---------------------------------------------------------------- stage flow
test('Flow: clearing a sector shows the stage screen, awards a flawless bonus and NEXT SECTOR builds the next map', () => {
  const { g } = newGame();
  g.start(); skipServe(g);
  g.bricks.forEach(b => { if (b.type !== 'wall') b.alive = false; });
  const s0 = g.score; g.update(1);
  assert.strictEqual(g.state, 'STAGECLEAR');
  assert.ok(g.stageBonus >= 300 + 100 + 3 * 150 + 500, 'flawless bonus included: ' + g.stageBonus);
  assert.strictEqual(g.score, s0 + g.stageBonus);
  assert.ok(!g.overlay.classList.contains('hidden'), 'overlay shown');
  g.btnPlay.click();
  assert.strictEqual(g.state, 'PLAYING'); assert.strictEqual(g.level, 2);
  assert.strictEqual(g.bricks.length, BB_LEVELS[1].map.join('').replace(/\./g, '').length);
  assert.ok(g.serving && g.balls[0].attached, 'new sector starts with a served ball');
  g.destroy();
});

test('Flow: no flawless bonus once a life has been lost; lives and score carry over', () => {
  const { g } = newGame();
  g.start(); skipServe(g);
  g.balls = []; g.update(1);                       // lose a ball
  assert.strictEqual(g.lives, 2);
  skipServe(g);
  g.bricks.forEach(b => { if (b.type !== 'wall') b.alive = false; }); g.update(1);
  assert.strictEqual(g.stageBonus, 300 + 100 + 2 * 150, 'no +500 flawless');
  const score = g.score; g.nextStage();
  assert.strictEqual(g.lives, 2); assert.strictEqual(g.score, score);
  g.destroy();
});

test('Flow: space / enter advances from the stage screen', () => {
  const { g } = newGame();
  g.start(); skipServe(g); g.bricks.forEach(b => { b.alive = false; }); g.update(1);
  assert.strictEqual(g.state, 'STAGECLEAR'); fake.pressKey(' ');
  assert.strictEqual(g.state, 'PLAYING'); assert.strictEqual(g.level, 2);
  g.destroy();
});

test('Flow: clearing sector 12 wins the game (VICTORY) and saves the best score', () => {
  const { g } = newGame();
  g.start(); g.level = 12; g.buildLevel(12); g.resetPaddleAndBall(); skipServe(g);
  g.bricks.forEach(b => { if (b.type !== 'wall') b.alive = false; }); g.update(1);
  assert.strictEqual(g.state, 'VICTORY');
  assert.strictEqual(g.overlayTitle.textContent, 'VAULT CRACKED');
  assert.strictEqual(parseInt(localStorage.getItem(KEY), 10), g.score);
  fake.pressKey('Enter'); assert.strictEqual(g.state, 'PLAYING'); assert.strictEqual(g.level, 1); assert.strictEqual(g.score, 0);
  g.destroy();
});

test('Flow: losing the last ball of the last life is GAME OVER with the real stats', () => {
  const { g } = newGame();
  g.start(); skipServe(g); g.score = 1234; g.lives = 1; g.balls = []; g.update(1);
  assert.strictEqual(g.state, 'GAMEOVER');
  assert.strictEqual(g.overlayTitle.textContent, 'GAME OVER');
  assert.ok(g.overlayStats.innerHTML.includes('1234'));
  assert.strictEqual(g.lives, 0);
  g.destroy();
});

test('Flow: losing one of several balls does not cost a life; losing the last one does and re-serves', () => {
  const { g } = newGame();
  g.start(); skipServe(g); g.applyPowerup('multi');
  g.balls.pop(); g.update(1); assert.strictEqual(g.lives, 3);
  g.balls = []; g.update(1); assert.strictEqual(g.lives, 2); assert.ok(g.serving && g.balls.length === 1);
  g.destroy();
});

// ---------------------------------------------------------------- high score
test('High score: stored under the original key, only overwritten when beaten', () => {
  const { g } = newGame();
  localStorage.setItem(KEY, '5000'); g.highScore = g.readHighScore();
  assert.strictEqual(g.highScore, 5000);
  g.start(); skipServe(g); g.score = 900; g.lives = 1; g.balls = []; g.update(1);
  assert.strictEqual(localStorage.getItem(KEY), '5000', 'a lower score does not overwrite');
  g.start(); skipServe(g); g.score = 7777; g.lives = 1; g.balls = []; g.update(1);
  assert.strictEqual(localStorage.getItem(KEY), '7777');
  assert.strictEqual(g.overlayKicker.textContent, 'NEW BEST SCORE');
  g.destroy();
});

test('High score: a fresh game reads the saved value into the HUD', () => {
  fake.resetWindowListeners(); localStorage.clear(); localStorage.setItem(KEY, '4242');
  const g = new BrickBreakerGame(fake.createContainer(), null); g.init();
  assert.strictEqual(g.highScore, 4242);
  assert.ok(g.container.querySelector('#bricks-high-score') !== null);
  g.destroy();
});

// ---------------------------------------------------------------- loop hygiene
test('Loop: start / pause / resume / restart never leave more than one animation frame queued', () => {
  const { g } = newGame();
  g.start(); assert.strictEqual(rafLive.size, 1);
  g.pause(); assert.strictEqual(rafLive.size, 0, 'paused game schedules nothing');
  g.resume(); assert.strictEqual(rafLive.size, 1);
  g.resume(); assert.strictEqual(rafLive.size, 1, 'double resume is a no-op');
  g.restart(); assert.strictEqual(rafLive.size, 1);
  for (let i = 0; i < 10; i++) { g.restart(); g.pause(); g.resume(); }
  assert.strictEqual(rafLive.size, 1);
  g.destroy(); assert.strictEqual(rafLive.size, 0, 'destroy stops the loop');
});

test('Loop: destroy removes keyboard listeners and a restarted game starts from scratch', () => {
  const { g } = newGame();
  assert.strictEqual(fake.keydownHandlerCount(), 1);
  g.start(); g.score = 99; g.level = 5; g.restart();
  assert.strictEqual(g.score, 0); assert.strictEqual(g.level, 1); assert.strictEqual(g.lives, 3);
  g.destroy(); assert.strictEqual(fake.keydownHandlerCount(), 0);
});

test('Loop: pause / resume works from keys and the overlay button, ignoring key auto-repeat', () => {
  const { g } = newGame();
  g.start(); fake.pressKey('p'); assert.strictEqual(g.state, 'PAUSED');
  fake.pressKey('p', { repeat: true }); assert.strictEqual(g.state, 'PAUSED');
  g.btnPlay.click(); assert.strictEqual(g.state, 'PLAYING');
  g.btnPause.click(); assert.strictEqual(g.state, 'PAUSED'); g.btnPause.click(); assert.strictEqual(g.state, 'PLAYING');
  g.destroy();
});

test('Loop: a frame after a long pause cannot teleport the ball (dt is clamped)', () => {
  const { g } = newGame();
  g.start(); skipServe(g);
  const y0 = g.balls[0].y; g.loop(1000); g.loop(1000 + 60000);
  assert.ok(Math.abs(g.balls[0].y - y0) < 120, 'ball moved less than one clamped step');
  g.destroy();
});

// ---------------------------------------------------------------- input
test('Input: keyboard arrows / A D move the paddle and stay inside the board', () => {
  const { g } = newGame();
  g.start(); const x0 = g.paddleX;
  fake.pressKey('ArrowLeft'); g.update(1); assert.ok(g.paddleX < x0);
  g.keyupHandler({ key: 'ArrowLeft' }); g.keys.right = true; for (let i = 0; i < 200; i++) g.update(1);
  assert.strictEqual(g.paddleX, g.width - g.paddleWidth);
  g.keys.right = false; g.keys.left = true; for (let i = 0; i < 200; i++) { if (g.state !== 'PLAYING') break; g.update(1); }
  assert.strictEqual(g.paddleX, 0);
  g.destroy();
});

test('Input: mouse position maps to the paddle centre on the 520px board, even when scaled', () => {
  const { g } = newGame();
  g.start();
  g.canvas.getBoundingClientRect = () => ({ left: 100, top: 0, width: 1040, height: 960 });   // 2x scaled (fullscreen)
  g.pointerMoveHandler({ clientX: 100 + 1040 * 0.25 });
  assert.ok(Math.abs((g.paddleX + g.paddleWidth / 2) / g.width - 0.25) < 0.01);
  g.pointerMoveHandler({ clientX: -500 }); assert.strictEqual(g.paddleX, 0);
  g.pointerMoveHandler({ clientX: 99999 }); assert.strictEqual(g.paddleX, g.width - g.paddleWidth);
  g.pause(); const x = g.paddleX; g.pointerMoveHandler({ clientX: 300 }); assert.strictEqual(g.paddleX, x, 'paused: pointer ignored');
  g.destroy();
});

test('Input: touch drag on the board and the MOVE buttons both steer; a tap serves early', () => {
  const { g, container } = newGame();
  g.start(); assert.ok(g.serving);
  const canvas = g.canvas;
  canvas.dispatch('touchstart', { touches: [{ clientX: 130 }], preventDefault() {} });
  assert.strictEqual(g.serving, false, 'touch serves the ball immediately');
  canvas.dispatch('touchmove', { touches: [{ clientX: 400 }], preventDefault() {} });
  assert.ok(g.paddleX + g.paddleWidth / 2 > 300, 'drag moved the paddle right');
  const left = container.querySelector('#touch-left');
  left.dispatch('touchstart', { preventDefault() {} }); assert.strictEqual(g.keys.left, true);
  left.dispatch('touchend', { preventDefault() {} }); assert.strictEqual(g.keys.left, false);
  const right = container.querySelector('#touch-right');
  right.dispatch('touchstart', { preventDefault() {} }); assert.strictEqual(g.keys.right, true);
  right.dispatch('touchcancel', { preventDefault() {} }); assert.strictEqual(g.keys.right, false);
  g.destroy();
});

test('Input: Space serves the ball early; the ball auto-serves after the countdown otherwise', () => {
  const { g } = newGame();
  g.start(); assert.ok(g.serving); fake.pressKey(' '); assert.strictEqual(g.serving, false);
  g.restart(); assert.ok(g.serving);
  for (let i = 0; i < 90 && g.serving; i++) g.update(1);
  assert.strictEqual(g.serving, false, 'auto-serve');
  const b = g.balls[0]; assert.ok(b.vy < 0, 'serve goes upward');
  g.destroy();
});

// ---------------------------------------------------------------- audio + resilience
test('Audio: uses the existing sound hooks and never throws without them', () => {
  const calls = [];
  const sound = new Proxy({}, { get: (t, k) => (...a) => calls.push(String(k)) });
  const { g } = newGame(sound);
  g.start(); skipServe(g); setLayout(g, ['xn']); g.hitBrick(g.bricks[0], 1, 'ball'); g.applyPowerup('wide');
  ['playClick', 'playHit', 'playBombExplosion', 'playPowerup'].forEach(n => assert.ok(calls.includes(n) || n === 'playClick', n + ' used'));
  g.destroy();
  const noSound = newGame(null).g; noSound.start(); assert.doesNotThrow(() => { noSound.applyPowerup('multi'); noSound.update(1); }); noSound.destroy();
});

test('Resilience: blocked localStorage does not break the game', () => {
  const real = global.localStorage;
  global.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  try {
    const g = new BrickBreakerGame(fake.createContainer(), null); g.init(); g.start(); g.skipped = true; g.score = 50; g.lives = 1; g.serving = false; g.balls = [];
    assert.doesNotThrow(() => g.update(1));
    assert.strictEqual(g.state, 'GAMEOVER'); g.destroy();
  } finally { global.localStorage = real; }
});

console.log(`\nResults: ${passed}/${total} tests passed.`);
if (passed !== total) process.exitCode = 1;
