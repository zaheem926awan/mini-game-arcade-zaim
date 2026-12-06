/**
 * Shared display system tests: Fit screen + Fullscreen (js/game-display.js).
 *
 *  Part 1  pure scale maths (always runs, no browser needed)
 *  Part 2  real Chromium: every game, desktop + phone, touch + mouse, real Fullscreen API,
 *          the no-Fullscreen-API fallback, browser-initiated exit, resize, pointer accuracy.
 *
 * Like browser-regression.test.js, Part 2 prints SKIP and exits 0 when Playwright or a browser
 * is not installed, so `npm test` keeps working everywhere.
 */
const assert = require('assert');
const path = require('path');
const { computeDisplayScale } = require('../js/game-display.js');

let passed = 0, total = 0;
async function test(name, fn) {
  total++;
  try { await fn(); console.log(`  [PASS] ${name}`); passed++; }
  catch (e) { console.log(`  [FAIL] ${name}\n         ${e.message}`); process.exitCode = 1; }
}

(async () => {
  console.log('--- Display system: scale maths ---');
  await test('scale: fits by the tighter side and never distorts (one uniform number)', () => {
    assert.strictEqual(computeDisplayScale({ natW: 600, natH: 800, availW: 1200, availH: 400 }), 0.5);
    assert.strictEqual(computeDisplayScale({ natW: 600, natH: 800, availW: 300, availH: 4000 }), 0.5);
  });
  await test('scale: max caps enlargement, min caps shrinking', () => {
    assert.strictEqual(computeDisplayScale({ natW: 100, natH: 100, availW: 1000, availH: 1000, max: 1 }), 1);
    assert.strictEqual(computeDisplayScale({ natW: 100, natH: 1000, availW: 1000, availH: 100, min: 0.6 }), 0.6);
  });
  await test('scale: unusable measurements fall back to 1 so the game is never hidden', () => {
    [{ natW: 0, natH: 10, availW: 10, availH: 10 }, { natW: 10, natH: 10, availW: 0, availH: 10 },
      { natW: NaN, natH: 10, availW: 10, availH: 10 }, null].forEach(o => assert.strictEqual(computeDisplayScale(o), 1));
  });

  let playwright = null;
  for (const name of [process.env.PLAYWRIGHT_MODULE, 'playwright'].filter(Boolean)) {
    try { playwright = require(name); break; } catch (e) { /* next */ }
  }
  if (!playwright) {
    console.log('  [SKIP] Playwright is not installed: browser part of the display tests skipped');
    console.log(`\nResults: ${passed}/${total} tests passed.`);
    return;
  }
  const { start } = require('./helpers/static-server');
  const ROOT = path.join(__dirname, '..');
  const { srv, url } = await start(ROOT);
  let browser;
  try { browser = await playwright.chromium.launch(); }
  catch (e) {
    console.log('  [SKIP] No Chromium browser available');
    srv.close(); console.log(`\nResults: ${passed}/${total} tests passed.`); return;
  }

  const GAMES = {
    'fruit-slice': '#gameCanvas', 'neon-snake': '#snake-btn-play', 'brick-breaker': '#bricks-btn-play',
    'space-shooter': '#space-btn-play', '2048-puzzle': '#p2048-btn-undo', 'tic-tac-toe': '#ttt-board',
    'memory-match': '#mem-btn-restart', 'endless-runner': '#run-btn-play', 'block-puzzle': '#block-btn-play',
    'whack-a-mole': '#mole-btn-play'
  };
  const PROFILES = {
    'laptop 1366x650': { viewport: { width: 1366, height: 650 } },
    'phone portrait 390x664 (touch)': { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true },
    'phone landscape 760x340 (touch)': { viewport: { width: 760, height: 340 }, hasTouch: true, isMobile: true }
  };

  async function open(ctx, slug, errors) {
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/fonts|ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await page.goto(`${url}/game/${slug}`);
    await page.waitForSelector(GAMES[slug], { timeout: 4000 });
    await page.evaluate(() => { const b = document.querySelector('[data-consent-action=reject]'); if (b) b.click(); });
    await page.waitForSelector('.gd-shell');
    return page;
  }
  const measure = (page) => page.evaluate(() => {
    const sh = document.querySelector('.gd-shell'), vp = document.getElementById('game-viewport'), r = vp.firstElementChild.getBoundingClientRect();
    const cv = [...vp.querySelectorAll('canvas')].map(c => ({ b: c.getBoundingClientRect(), c })).filter(o => o.b.width > 150)
      .map(o => ({ id: o.c.id, ratio: o.b.width / o.b.height, intrinsic: o.c.width / o.c.height }));
    return {
      mode: sh.dataset.gdMode, fsIsShell: document.fullscreenElement === sh, scale: window.ArcadePortal.display.scale,
      inside: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
      hScroll: document.documentElement.scrollWidth > innerWidth + 1, cv
    };
  });

  for (const [pname, prof] of Object.entries(PROFILES)) {
    const ctx = await browser.newContext(prof);
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    for (const slug of Object.keys(GAMES)) {
      await test(`[${pname}] ${slug}: Fit screen + real Fullscreen keep the whole game, its ratio and an exit`, async () => {
        const errors = [];
        const page = await open(ctx, slug, errors);
        assert.strictEqual(await page.locator('.gd-btn[data-gd=fit]').count(), 1, 'Fit screen button');
        assert.strictEqual(await page.locator('.gd-btn[data-gd=fullscreen]').count(), 1, 'Fullscreen button');
        const fit = await measure(page);
        assert.strictEqual(fit.hScroll, false, 'no sideways scroll in Fit mode');
        await page.click('.gd-btn[data-gd=fullscreen]');
        await page.waitForTimeout(450);
        const fs = await measure(page);
        assert.strictEqual(fs.fsIsShell, true, 'document.fullscreenElement must be the game shell (real Fullscreen API)');
        assert.strictEqual(fs.mode, 'fullscreen');
        assert.strictEqual(fs.inside, true, 'game fully inside the screen: nothing cropped');
        [...fit.cv, ...fs.cv].forEach(c => assert(Math.abs(c.ratio - c.intrinsic) < 0.02, `canvas ${c.id} distorted: ${c.ratio} vs ${c.intrinsic}`));
        assert.strictEqual(await page.locator('.gd-btn[data-gd=exit]').isVisible(), true, 'clear Exit control');
        assert.strictEqual(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1 || getComputedStyle(document.querySelector('.gd-shell')).overflow !== 'scroll'), true);
        await page.click('.gd-btn[data-gd=exit]');
        await page.waitForTimeout(250);
        const back = await measure(page);
        assert.strictEqual(back.mode, 'standard'); assert.strictEqual(back.fsIsShell, false);
        assert.deepStrictEqual(errors, [], errors.join(' | '));
        await page.close();
      });
    }
    await ctx.close();
  }

  const ctx = await browser.newContext({ viewport: { width: 1366, height: 650 } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());

  await test('browser-initiated exit (Esc / system gesture) returns to the page and pauses a live run', async () => {
    const errors = []; const page = await open(ctx, 'brick-breaker', errors);
    await page.click('.gd-btn[data-gd=fullscreen]'); await page.waitForTimeout(300);
    await page.click('#bricks-btn-play');
    assert.strictEqual(await page.evaluate(() => window.ArcadePortal.activeGameInstance.state), 'PLAYING');
    await page.evaluate(() => document.exitFullscreen());     // what the browser does on Esc
    await page.waitForTimeout(300);
    assert.strictEqual((await measure(page)).mode, 'standard');
    assert.strictEqual(await page.evaluate(() => window.ArcadePortal.activeGameInstance.state), 'PAUSED', 'run must be paused, not lost');
    assert.deepStrictEqual(errors, [], errors.join(' | '));
    await page.close();
  });

  await test('fullscreen bar: Pause / Resume work and the game keeps its state', async () => {
    const page = await open(ctx, 'brick-breaker', []);
    await page.click('.gd-btn[data-gd=fullscreen]'); await page.waitForTimeout(300);
    assert.strictEqual(await page.locator('.gd-btn[data-gd=pause]').isDisabled(), true, 'nothing to pause on the title screen');
    await page.click('#bricks-btn-play');
    await page.waitForTimeout(450);
    await page.click('.gd-btn[data-gd=pause]');
    assert.strictEqual(await page.evaluate(() => window.ArcadePortal.activeGameInstance.state), 'PAUSED');
    await page.click('.gd-btn[data-gd=pause]');
    assert.strictEqual(await page.evaluate(() => window.ArcadePortal.activeGameInstance.state), 'PLAYING');
    await page.close();
  });

  await test('keyboard keeps working in fullscreen (arrow keys steer, P pauses) and Space does not re-trigger the button', async () => {
    const page = await open(ctx, 'neon-snake', []);
    await page.click('.gd-btn[data-gd=fullscreen]'); await page.waitForTimeout(300);
    await page.click('#snake-btn-play');
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(800);   // Snake takes its first step after a short ready-go beat
    const dir = await page.evaluate(() => window.ArcadePortal.activeGameInstance.direction);
    assert.deepStrictEqual({ x: dir.x, y: dir.y }, { x: 0, y: 1 }, 'ArrowDown steered the snake in fullscreen');
    await page.keyboard.press('Space');   // in Snake this is Energy Shift
    assert.strictEqual((await measure(page)).mode, 'fullscreen', 'Space must not press the Fullscreen/Exit button');
    await page.keyboard.press('p');
    assert.strictEqual(await page.evaluate(() => window.ArcadePortal.activeGameInstance.state), 'PAUSED');
    await page.close();
  });

  await test('resize / orientation change while fullscreen re-fits the game without cropping', async () => {
    // Playwright cannot resize a genuinely fullscreen window, so this runs the full-window mode,
    // which uses the identical layout code and the same resize / orientation listeners.
    const c2 = await browser.newContext({ viewport: { width: 1000, height: 700 } });
    await c2.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await c2.addInitScript(() => { Element.prototype.requestFullscreen = undefined; Element.prototype.webkitRequestFullscreen = undefined; });
    const page = await open(c2, 'block-puzzle', []);
    await page.click('.gd-btn[data-gd=fullscreen]'); await page.waitForTimeout(300);
    for (const vp of [{ width: 640, height: 360 }, { width: 360, height: 640 }, { width: 1280, height: 720 }]) {
      await page.setViewportSize(vp); await page.waitForTimeout(350);
      const m = await measure(page);
      assert.strictEqual(m.mode, 'window');
      assert.strictEqual(m.inside, true, `inside at ${vp.width}x${vp.height}`);
      m.cv.forEach(c => assert(Math.abs(c.ratio - c.intrinsic) < 0.02, 'ratio kept after resize'));
    }
    await c2.close();
  });

  await test('mouse position stays accurate on a scaled game (Brick Breaker paddle follows the pointer in fullscreen)', async () => {
    const page = await open(ctx, 'brick-breaker', []);
    await page.click('.gd-btn[data-gd=fullscreen]'); await page.waitForTimeout(350);
    await page.click('#bricks-btn-play');
    const box = await page.locator('#bricks-canvas').boundingBox();
    assert(Math.abs(box.width - 520) > 15, 'fullscreen scaled the canvas (' + box.width + 'px vs 520 natural)');
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.6);
    await page.waitForTimeout(80);
    const r = await page.evaluate(() => { const g = window.ArcadePortal.activeGameInstance; return (g.paddleX + g.paddleWidth / 2) / g.width; });
    assert(Math.abs(r - 0.25) < 0.04, 'paddle centre at ' + r.toFixed(3) + ' of the board, expected 0.25');
    await page.close();
  });

  await test('Fruit Slice (fluid canvas) fills the fullscreen stage and resizes its own canvas', async () => {
    const page = await open(ctx, 'fruit-slice', []);
    await page.click('.gd-btn[data-gd=fullscreen]'); await page.waitForTimeout(500);
    const r = await page.evaluate(() => {
      const c = document.getElementById('game-container').getBoundingClientRect(), s = document.querySelector('.gd-stage').getBoundingClientRect();
      return { dw: Math.abs(c.width - s.width), dh: Math.abs(c.height - s.height), cw: document.getElementById('gameCanvas').width };
    });
    assert(r.dw < 2 && r.dh < 2, 'container fills stage ' + JSON.stringify(r));
    assert(r.cw > 1000, 'canvas bitmap was re-sized to the new area');
    await page.close();
  });

  await test('Fit screen: a game taller than the window is scaled to fit; toggling it off restores the original layout; the choice is remembered', async () => {
    const page = await open(ctx, 'block-puzzle', []);
    await page.evaluate(() => document.getElementById('game-viewport').scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(150);
    const on = await page.evaluate(() => { const r = document.getElementById('game-viewport').firstElementChild.getBoundingClientRect(); return { s: window.ArcadePortal.display.scale, h: r.height, win: innerHeight }; });
    assert(on.s < 0.95 && on.h <= on.win, 'scaled to fit the window: ' + JSON.stringify(on));
    await page.click('.gd-btn[data-gd=fit]');
    const off = await page.evaluate(() => ({ s: window.ArcadePortal.display.scale, scaled: document.getElementById('game-viewport').classList.contains('gd-scaled'), pressed: document.querySelector('[data-gd=fit]').getAttribute('aria-pressed') }));
    assert.deepStrictEqual(off, { s: 1, scaled: false, pressed: 'false' });
    await page.reload(); await page.waitForSelector('#block-btn-play');
    assert.strictEqual(await page.evaluate(() => document.querySelector('[data-gd=fit]').getAttribute('aria-pressed')), 'false', 'preference persisted');
    await page.evaluate(() => localStorage.removeItem('arcade_display_fit'));
    await page.close();
  });

  await test('a game that already fits is left completely untouched by Fit screen', async () => {
    const wide = await browser.newContext({ viewport: { width: 1920, height: 1000 } });
    await wide.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    const page = await open(wide, 'tic-tac-toe', []);
    const m = await page.evaluate(() => ({ scaled: document.getElementById('game-viewport').classList.contains('gd-scaled'), style: document.getElementById('game-viewport').getAttribute('style') || '' }));
    assert.deepStrictEqual(m, { scaled: false, style: '' });
    await wide.close();
  });

  await test('no Fullscreen API (iPhone Safari): honest "Full window" fallback covers the window, locks scroll, and exits', async () => {
    const c2 = await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
    await c2.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await c2.addInitScript(() => {
      Element.prototype.requestFullscreen = undefined; Element.prototype.webkitRequestFullscreen = undefined;
      Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false });
    });
    const errors = [];
    const page = await open(c2, 'neon-snake', errors);
    assert.strictEqual((await page.locator('.gd-btn[data-gd=fullscreen]').innerText()).trim(), 'Full window');
    await page.click('.gd-btn[data-gd=fullscreen]'); await page.waitForTimeout(300);
    const w = await page.evaluate(() => { const s = document.querySelector('.gd-shell'), r = s.getBoundingClientRect();
      return { mode: s.dataset.gdMode, pos: getComputedStyle(s).position, cover: r.width >= innerWidth - 1 && r.height >= innerHeight - 1, lock: document.documentElement.classList.contains('gd-lock'), ov: getComputedStyle(document.documentElement).overflow }; });
    assert.deepStrictEqual(w, { mode: 'window', pos: 'fixed', cover: true, lock: true, ov: 'hidden' });
    await page.tap('.gd-btn[data-gd=exit]'); await page.waitForTimeout(200);
    const b = await page.evaluate(() => ({ mode: document.querySelector('.gd-shell').dataset.gdMode, lock: document.documentElement.classList.contains('gd-lock') }));
    assert.deepStrictEqual(b, { mode: 'standard', lock: false });
    assert.deepStrictEqual(errors, [], errors.join(' | '));
    await c2.close();
  });

  await test('touch: the on-screen D-pad still steers while the game is fullscreen on a phone', async () => {
    const c2 = await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
    await c2.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    const page = await open(c2, 'neon-snake', []);
    await page.tap('.gd-btn[data-gd=fullscreen]'); await page.waitForTimeout(350);
    await page.tap('#snake-btn-play');
    await page.tap('.dpad-btn.down');
    await page.waitForTimeout(800);
    const dir = await page.evaluate(() => window.ArcadePortal.activeGameInstance.direction);
    assert.deepStrictEqual({ x: dir.x, y: dir.y }, { x: 0, y: 1 });
    await c2.close();
  });

  await test('leaving a game (portal route) removes the shell, the scroll lock and every listener', async () => {
    const errors = []; const page = await open(ctx, 'tic-tac-toe', errors);
    await page.evaluate(() => window.ArcadePortal.showHomeView());
    const m = await page.evaluate(() => ({ shells: document.querySelectorAll('.gd-shell').length, lock: document.documentElement.classList.contains('gd-lock'), display: window.ArcadePortal.display }));
    assert.deepStrictEqual(m, { shells: 0, lock: false, display: null });
    assert.deepStrictEqual(errors, [], errors.join(' | '));
    await page.close();
  });

  await test('hash-route portal view (/#/game/<id>) gets the same shared controls', async () => {
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${url}/#/game/memory-match`); await page.waitForSelector('#mem-btn-restart');
    assert.strictEqual(await page.locator('.gd-btn[data-gd=fullscreen]').count(), 1);
    await page.click('#gv-btn-fullscreen'); await page.waitForTimeout(300);
    assert.strictEqual((await measure(page)).fsIsShell, true, 'toolbar fullscreen button uses the shared system');
    await page.click('.gd-btn[data-gd=exit]');
    assert.deepStrictEqual(errors, [], errors.join(' | '));
    await page.close();
  });

  await ctx.close(); await browser.close(); srv.close();
  console.log(`\nResults: ${passed}/${total} tests passed.`);
})();
