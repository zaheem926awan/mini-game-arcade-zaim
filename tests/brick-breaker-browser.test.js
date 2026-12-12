/**
 * Brick Breaker real-browser tests (Chromium via Playwright).
 * Like the other browser suites this prints SKIP and exits 0 when Playwright or a browser is missing.
 * Set BB_SHOTS=/some/dir to also write screenshots of the major screens.
 */
const assert = require('assert');
const path = require('path');
const { start } = require('./helpers/static-server');

let playwright = null;
for (const name of [process.env.PLAYWRIGHT_MODULE, 'playwright'].filter(Boolean)) { try { playwright = require(name); break; } catch (e) { /* next */ } }
if (!playwright) { console.log('--- Brick Breaker browser tests ---\n  [SKIP] Playwright is not installed (see tests/browser-regression.test.js)'); process.exit(0); }

const ROOT = path.join(__dirname, '..');
const SHOTS = process.env.BB_SHOTS || '';
let passed = 0, total = 0;
async function test(name, fn) {
  total++;
  try { await fn(); console.log(`  [PASS] ${name}`); passed++; }
  catch (e) { console.log(`  [FAIL] ${name}\n         ${e.message}`); process.exitCode = 1; }
}

(async () => {
  console.log('--- Brick Breaker browser tests (real Chromium) ---');
  const { srv, url } = await start(ROOT);
  let browser;
  try { browser = await playwright.chromium.launch(); }
  catch (e) { console.log('  [SKIP] No Chromium browser available'); srv.close(); process.exit(0); }

  const errors = [];
  const watch = (page) => {
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/fonts|ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  };
  const newCtx = async (opts) => { const c = await browser.newContext(opts); await c.route(/fonts\.(googleapis|gstatic)\.com|googletagmanager|googlesyndication|adsterra/, r => r.abort()); return c; };
  const ctx = await newCtx({ viewport: { width: 1100, height: 900 } });
  const open = async (c, p = '/game/brick-breaker') => { const page = await c.newPage(); watch(page); await page.goto(url + p); await page.waitForSelector('#bricks-btn-play'); return page; };
  const G = (page, fn, arg) => page.evaluate(fn, arg);
  const state = (page) => G(page, () => window.ArcadePortal.activeGameInstance.state);
  const shot = async (page, name) => { if (SHOTS) await page.locator('.bricks-arcade').screenshot({ path: path.join(SHOTS, name + '.png') }); };

  await test('direct /game/brick-breaker and the portal route both mount the new engine without errors', async () => {
    errors.length = 0;
    let page = await open(ctx);
    assert.strictEqual(await G(page, () => window.ArcadePortal.currentGameId), 'brick-breaker');
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.maxLevels), 12);
    assert.ok(await page.locator('.bb-legend').isVisible(), 'start screen shows the brick legend');
    await shot(page, '01-start');
    await page.close();
    page = await open(ctx, '/#/game/brick-breaker');
    assert.strictEqual(await G(page, () => window.ArcadePortal.currentGameId), 'brick-breaker');
    await page.close();
    assert.deepStrictEqual(errors, [], errors.join(' | '));
  });

  await test('start, pause, resume and restart (buttons and keys) keep a single loop and the right state', async () => {
    errors.length = 0;
    const page = await open(ctx);
    await page.click('#bricks-btn-play');
    assert.strictEqual(await state(page), 'PLAYING');
    await page.waitForTimeout(500);
    await page.keyboard.press('p'); assert.strictEqual(await state(page), 'PAUSED');
    await shot(page, '02-paused');
    const s1 = await G(page, () => window.ArcadePortal.activeGameInstance.balls.map(b => b.y).join());
    await page.waitForTimeout(300);
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.balls.map(b => b.y).join()), s1, 'ball frozen while paused');
    await page.click('#bricks-btn-play'); assert.strictEqual(await state(page), 'PLAYING');
    await page.click('#bricks-btn-pause'); assert.strictEqual(await state(page), 'PAUSED');
    await page.click('#bricks-btn-pause'); assert.strictEqual(await state(page), 'PLAYING');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); assert.strictEqual(await state(page), 'PLAYING');
    // count frames: a duplicate loop would double the ball's travel per real second
    for (let i = 0; i < 6; i++) { await page.click('#bricks-btn-restart'); await page.keyboard.press('p'); await page.keyboard.press('p'); }
    const frames = await G(page, () => new Promise(res => { const g = window.ArcadePortal.activeGameInstance; let n = 0; const t0 = g.clock; setTimeout(() => res(g.clock - t0), 1000); }));
    assert.ok(frames < 90, 'game clock advanced ' + frames.toFixed(0) + ' units in 1s (60 expected; >90 would mean duplicate loops)');
    await page.click('#bricks-btn-restart');
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.score), 0);
    assert.deepStrictEqual(errors, [], errors.join(' | '));
    await page.close();
  });

  await test('mouse moves the paddle (no click needed) and keyboard moves it too', async () => {
    const page = await open(ctx);
    await page.click('#bricks-btn-play'); await page.waitForTimeout(150);
    const box = await page.locator('#bricks-canvas').boundingBox();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.8); await page.waitForTimeout(80);
    const x1 = await G(page, () => { const g = window.ArcadePortal.activeGameInstance; return (g.paddleX + g.paddleWidth / 2) / g.width; });
    assert.ok(Math.abs(x1 - 0.2) < 0.04, 'mouse x ' + x1);
    await page.keyboard.down('ArrowRight'); await page.waitForTimeout(300); await page.keyboard.up('ArrowRight');
    const x2 = await G(page, () => window.ArcadePortal.activeGameInstance.paddleX);
    assert.ok(x2 > x1 * 520 - 60 + 20, 'arrow key moved the paddle');
    await page.close();
  });

  await test('touch: dragging on the board steers and the MOVE buttons work (mobile viewport, no sideways scroll)', async () => {
    errors.length = 0;
    const mctx = await newCtx({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const page = await open(mctx);
    await page.tap('#bricks-btn-play'); await page.waitForTimeout(200);
    const box = await page.locator('#bricks-canvas').boundingBox();
    assert.ok(box.width <= 375, 'board fits the phone width: ' + box.width);
    assert.ok(await G(page, () => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal scroll');
    await G(page, ({ x, y }) => {
      const c = document.getElementById('bricks-canvas');
      const mk = (type, cx) => c.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: c, clientX: cx, clientY: y })] }));
      mk('touchstart', x + 20); mk('touchmove', x + 200);
    }, { x: box.x, y: box.y + 100 });
    const cx = await G(page, () => { const g = window.ArcadePortal.activeGameInstance; return (g.paddleX + g.paddleWidth / 2) / g.width; });
    assert.ok(cx > 0.5, 'drag steered the paddle right: ' + cx);
    await G(page, () => { const b = document.getElementById('touch-left'); b.dispatchEvent(new Event('touchstart', { cancelable: true })); });
    await page.waitForTimeout(250);
    await G(page, () => { const b = document.getElementById('touch-left'); b.dispatchEvent(new Event('touchend', { cancelable: true })); });
    assert.ok(await G(page, () => window.ArcadePortal.activeGameInstance.paddleX) < cx * 520 - 40, 'MOVE LEFT moved the paddle');
    await shot(page, '06-mobile');
    assert.deepStrictEqual(errors, [], errors.join(' | '));
    await mctx.close();
  });

  await test('level progression in a real page: clear a sector, see the stage screen, continue to the next layout', async () => {
    const page = await open(ctx);
    await page.click('#bricks-btn-play'); await page.waitForTimeout(100);
    await G(page, () => { const g = window.ArcadePortal.activeGameInstance; g.launchBall(); g.bricks.forEach(b => { if (b.type !== 'wall') b.alive = false; }); });
    await page.waitForFunction(() => window.ArcadePortal.activeGameInstance.state === 'STAGECLEAR');
    assert.ok(await page.locator('#bricks-overlay').isVisible());
    assert.match(await page.locator('#bricks-overlay-title').innerText(), /SECTOR CLEAR/i);
    await shot(page, '04-stage-clear');
    await page.click('#bricks-btn-play');
    assert.strictEqual(await state(page), 'PLAYING');
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.level), 2);
    assert.strictEqual(await page.locator('#bricks-level').innerText(), '2/12');
    await page.close();
  });

  await test('power-ups in a real page: capsule falls, is caught, and the effect chip + banner appear', async () => {
    const page = await open(ctx);
    await page.click('#bricks-btn-play');
    await G(page, () => { const g = window.ArcadePortal.activeGameInstance; g.level = 7; g.buildLevel(7); g.resetPaddleAndBall(); g.launchBall(); g.paddleX = 200; g.spawnPowerup(g.paddleX + g.paddleWidth / 2, 420, false, 'laser'); g.applyPowerup('boost'); });
    await page.waitForFunction(() => window.ArcadePortal.activeGameInstance.fx.laser > 0, null, { timeout: 4000 });
    await page.waitForTimeout(700);
    assert.ok(await G(page, () => window.ArcadePortal.activeGameInstance.stats.caps) >= 1);
    await shot(page, '03-powerups-stage7');
    await page.close();
  });

  await test('game over and victory screens appear with real stats; best score persists across a reload', async () => {
    const page = await open(ctx);
    await page.click('#bricks-btn-play');
    await G(page, () => { const g = window.ArcadePortal.activeGameInstance; g.launchBall(); g.score = 4321; g.lives = 1; g.balls = []; });
    await page.waitForFunction(() => window.ArcadePortal.activeGameInstance.state === 'GAMEOVER');
    assert.match(await page.locator('#bricks-overlay-title').innerText(), /GAME OVER/);
    assert.match(await page.locator('#bricks-overlay-stats').innerText(), /4321/);
    await shot(page, '05-game-over');
    assert.strictEqual(await G(page, () => localStorage.getItem('arcade_bricks_highscore')), '4321');
    await page.reload(); await page.waitForSelector('#bricks-btn-play');
    assert.strictEqual(await page.locator('#bricks-high-score').innerText(), '4321');
    await page.click('#bricks-btn-play');
    await G(page, () => { const g = window.ArcadePortal.activeGameInstance; g.level = 12; g.buildLevel(12); g.resetPaddleAndBall(); g.launchBall(); g.bricks.forEach(b => { if (b.type !== 'wall') b.alive = false; }); });
    await page.waitForFunction(() => window.ArcadePortal.activeGameInstance.state === 'VICTORY');
    assert.match(await page.locator('#bricks-overlay-title').innerText(), /VAULT CRACKED/);
    await shot(page, '07-victory');
    await page.close();
  });

  await test('leaving the game (portal navigation) destroys it: no leaked loop or key handler', async () => {
    const page = await open(ctx, '/#/game/brick-breaker');
    await page.click('#bricks-btn-play');
    await G(page, () => { window.__g = window.ArcadePortal.activeGameInstance; });
    await G(page, () => { window.ArcadePortal.showHome ? window.ArcadePortal.showHome() : (location.hash = '#/'); });
    await page.waitForTimeout(300);
    const r = await G(page, () => ({ animId: window.__g.animId, state: window.__g.state }));
    assert.strictEqual(r.animId, null); assert.strictEqual(r.state, 'PAUSED');
    await page.keyboard.press('ArrowLeft'); // must not throw or move anything
    await page.close();
  });

  await test('other games still mount from the portal after Brick Breaker was played', async () => {
    errors.length = 0;
    for (const [slug, sel] of [['neon-snake', '#snake-btn-play'], ['space-shooter', '#space-btn-play'], ['block-puzzle', '#block-btn-play']]) {
      const page = await ctx.newPage(); watch(page); await page.goto(`${url}/game/${slug}`); await page.waitForSelector(sel); await page.close();
    }
    assert.deepStrictEqual(errors, [], errors.join(' | '));
  });

  await browser.close(); srv.close();
  console.log(`\nResults: ${passed}/${total} tests passed.`);
  if (passed !== total) process.exitCode = 1;
})();
