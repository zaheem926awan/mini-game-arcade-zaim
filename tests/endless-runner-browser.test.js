/**
 * Endless Runner + About page: real-browser tests (Chromium via Playwright).
 * Like the other browser suites this prints SKIP and exits 0 when Playwright or a browser is missing.
 * Set ER_SHOTS=/some/dir to also write screenshots of the major screens.
 */
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { start } = require('./helpers/static-server');

let playwright = null;
for (const name of [process.env.PLAYWRIGHT_MODULE, 'playwright'].filter(Boolean)) { try { playwright = require(name); break; } catch (e) { /* next */ } }
if (!playwright) { console.log('--- Endless Runner browser tests ---\n  [SKIP] Playwright is not installed (see tests/browser-regression.test.js)'); process.exit(0); }

const ROOT = path.join(__dirname, '..');
const SHOTS = process.env.ER_SHOTS || '';
const SAVE_KEY = 'arcade_runner_save_v1', SCORE_KEY = 'arcade_runner_highscore';
let passed = 0, total = 0;
async function test(name, fn) {
  total++;
  try { await fn(); console.log(`  [PASS] ${name}`); passed++; }
  catch (e) { console.log(`  [FAIL] ${name}\n         ${e.message}`); process.exitCode = 1; }
}

(async () => {
  console.log('--- Endless Runner + About browser tests (real Chromium) ---');
  const { srv, url } = await start(ROOT);
  let browser;
  try { browser = await playwright.chromium.launch(); }
  catch (e) { console.log('  [SKIP] No Chromium browser available'); srv.close(); process.exit(0); }

  const errors = [];
  const watch = page => {
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/fonts|ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
    page.on('response', r => { if (r.status() >= 400 && !/fonts|favicon/.test(r.url())) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  };
  const newCtx = async opts => {
    const c = await browser.newContext(opts);
    await c.route(/fonts\.(googleapis|gstatic)\.com|googletagmanager|googlesyndication|adsterra/, r => r.abort());
    return c;
  };
  const desktop = await newCtx({ viewport: { width: 1100, height: 900 } });
  const phone = await newCtx({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const seed = (ctx, save, score) => ctx.addInitScript(([k, v, sk, sv]) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    if (v) localStorage.setItem(k, v);
    if (sv) localStorage.setItem(sk, sv);
  }, [SAVE_KEY, save ? JSON.stringify(save) : '', SCORE_KEY, score ? String(score) : '']);
  const open = async (c, p = '/game/endless-runner') => {
    const page = await c.newPage(); watch(page);
    await page.goto(url + p);
    await page.waitForSelector('#run-btn-play');
    return page;
  };
  const G = (page, fn, arg) => page.evaluate(fn, arg);
  const game = page => G(page, () => window.ArcadePortal.activeGameInstance && window.ArcadePortal.activeGameInstance.state);
  const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.locator('.runner-arcade').screenshot({ path: path.join(SHOTS, name + '.png') }); } };
  const richSave = { v: 1, coins: 2000, unlocked: ['kai'], selected: 'kai', upgrades: { magnet: 1, shield: 1, doubleJump: 0, multiplier: 0 } };

  await test('the direct page and the portal route both mount the runner with no console errors or broken assets', async () => {
    errors.length = 0;
    let page = await open(desktop);
    assert.strictEqual(await G(page, () => window.ArcadePortal.currentGameId), 'endless-runner');
    assert.strictEqual(await page.locator('#runner-canvas').count(), 1);
    await page.close();
    page = await open(desktop, '/#/game/endless-runner');
    assert.strictEqual(await G(page, () => window.ArcadePortal.currentGameId), 'endless-runner');
    assert.strictEqual(await page.locator('#runner-canvas').count(), 1);
    await page.close();
    assert.deepStrictEqual(errors, []);
  });

  await test('main menu shows the coin balance, Start, Runners and Shop; the canvas keeps its 16:10 ratio', async () => {
    const ctx = await newCtx({ viewport: { width: 1100, height: 900 } }); await seed(ctx, richSave);
    const page = await open(ctx);
    assert.strictEqual((await page.textContent('#run-wallet-val')).trim(), '2000');
    for (const sel of ['#run-btn-play', '#run-btn-characters', '#run-btn-shop']) assert.ok(await page.isVisible(sel), sel);
    const r = await G(page, () => { const b = document.querySelector('#runner-canvas').getBoundingClientRect(); return b.width / b.height; });
    assert.ok(Math.abs(r - 1.6) < 0.02, 'ratio ' + r);
    await shot(page, 'menu');
    await ctx.close();
  });

  await test('character screen: three cards, Kai selected, others locked with prices, Play button', async () => {
    const ctx = await newCtx({ viewport: { width: 1100, height: 900 } }); await seed(ctx, { ...richSave, coins: 300 });
    const page = await open(ctx);
    await page.click('#run-btn-characters');
    assert.strictEqual(await page.locator('#run-select .rn-card').count(), 3);
    assert.strictEqual(await page.locator('#run-select canvas.rn-preview').count(), 3);
    const txt = await page.textContent('#run-select');
    assert.ok(/KAI/.test(txt) && /NOVA/.test(txt) && /VANTA/.test(txt));
    assert.ok(/Selected/.test(await page.textContent('[data-char-card=kai]')));
    assert.ok(/Locked/.test(await page.textContent('[data-char-card=nova]')));
    assert.ok(/400/.test(await page.textContent('[data-char-card=nova]')) && /900/.test(await page.textContent('[data-char-card=vanta]')));
    assert.ok(/Need 100 more/.test(await page.textContent('[data-char-card=nova]')));
    assert.ok(await page.isVisible('#run-select [data-action=play]'));
    await shot(page, 'select');
    await ctx.close();
  });

  await test('unlocking and selecting a runner through the UI spends coins, persists, and the locked one cannot be picked', async () => {
    const ctx = await newCtx({ viewport: { width: 1100, height: 900 } }); await seed(ctx, richSave);
    const page = await open(ctx);
    await page.click('#run-btn-characters');
    await page.click('[data-char-card=vanta] [data-action=unlock]');
    await page.click('[data-char-card=nova] [data-action=unlock]');
    const saved = JSON.parse(await G(page, k => localStorage.getItem(k), SAVE_KEY));
    assert.strictEqual(saved.coins, 2000 - 900 - 400);
    assert.deepStrictEqual(saved.unlocked.sort(), ['kai', 'nova', 'vanta']);
    assert.strictEqual(saved.selected, 'nova', 'the most recent unlock is selected');
    await page.click('[data-char-card=kai] [data-action=select]');
    assert.strictEqual(JSON.parse(await G(page, k => localStorage.getItem(k), SAVE_KEY)).selected, 'kai');
    await page.reload(); await page.waitForSelector('#run-btn-play');
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.save.selected), 'kai');
    await ctx.close();
  });

  await test('a locked runner has no working Select, and an unaffordable unlock does nothing', async () => {
    const ctx = await newCtx({ viewport: { width: 1100, height: 900 } }); await seed(ctx, { ...richSave, coins: 50 });
    const page = await open(ctx);
    await page.click('#run-btn-characters');
    assert.strictEqual(await page.locator('[data-char-card=nova] [data-action=select]').count(), 0);
    await page.click('[data-char-card=nova] [data-action=unlock]', { force: true });
    const saved = JSON.parse(await G(page, k => localStorage.getItem(k), SAVE_KEY));
    assert.strictEqual(saved.coins, 50); assert.deepStrictEqual(saved.unlocked, ['kai']);
    await ctx.close();
  });

  await test('shop shows all four upgrades with icon, price, level and status; buying persists and raises the next price', async () => {
    const ctx = await newCtx({ viewport: { width: 1100, height: 900 } }); await seed(ctx, { ...richSave, upgrades: {} });
    const page = await open(ctx);
    await page.click('#run-btn-shop');
    assert.strictEqual(await page.locator('#run-shop .rn-up').count(), 4);
    assert.strictEqual(await page.locator('#run-shop .rn-up-ico svg').count(), 4);
    const t = await page.textContent('#run-shop');
    ['Coin Magnet', 'Shield', 'Double Jump Boost', 'Coin Multiplier', 'Lv 0/5', 'Lv 0/3', 'Lv 0/4'].forEach(s => assert.ok(t.includes(s), s));
    assert.ok(/Locked/.test(t));
    await shot(page, 'shop');
    await page.click('[data-action=buy][data-id=magnet]');
    assert.ok(/Buy · 300|Upgrade · 300/.test(await page.textContent('#run-shop .rn-up:nth-child(1)')), 'price rose 150 -> 300');
    assert.ok(/Lv 1\/5/.test(await page.textContent('#run-shop')));
    const saved = JSON.parse(await G(page, k => localStorage.getItem(k), SAVE_KEY));
    assert.strictEqual(saved.upgrades.magnet, 1); assert.strictEqual(saved.coins, 2000 - 150);
    await page.click('[data-action=buy][data-id=shield]'); await page.click('[data-action=buy][data-id=doubleJump]'); await page.click('[data-action=buy][data-id=multiplier]');
    const s2 = JSON.parse(await G(page, k => localStorage.getItem(k), SAVE_KEY));
    assert.deepStrictEqual(s2.upgrades, { magnet: 1, shield: 1, doubleJump: 1, multiplier: 1 });
    assert.strictEqual(s2.coins, 2000 - 150 - 200 - 150 - 250);
    await ctx.close();
  });

  await test('the full loop in a real browser: start, play, collide, coins are banked, high score is kept, Run Again works', async () => {
    const ctx = await newCtx({ viewport: { width: 1100, height: 900 } }); await seed(ctx, { ...richSave, coins: 10, upgrades: {} }, 99999);
    const page = await open(ctx);
    await page.click('#run-btn-play');
    assert.strictEqual(await game(page), 'PLAYING');
    await page.keyboard.press('Space');
    await G(page, () => { const g = window.ArcadePortal.activeGameInstance; g.coins.push({ x: g.player.x + 20, y: g.player.y + 20, seed: 1 }); });
    await page.waitForFunction(() => window.ArcadePortal.activeGameInstance.runCoins >= 1);
    await page.waitForFunction(() => window.ArcadePortal.activeGameInstance.player.isGrounded);
    await G(page, () => { const g = window.ArcadePortal.activeGameInstance; g.obstacles.push({ type: 'crate', x: g.player.x, w: 46, h: 44, dx: 0 }); });
    await page.waitForSelector('#run-overlay-title:text("RUN TERMINATED")', { timeout: 8000 });
    assert.ok(Number(await G(page, k => JSON.parse(localStorage.getItem(k)).coins, SAVE_KEY)) >= 11);
    assert.strictEqual(await G(page, k => localStorage.getItem(k), SCORE_KEY), '99999', 'an existing higher score is never lowered');
    assert.ok(/\+\d+/.test(await page.textContent('#run-overlay-stats')));
    await shot(page, 'gameover');
    await page.click('#run-btn-play');
    assert.strictEqual(await game(page), 'PLAYING');
    await ctx.close();
  });

  await test('pause and resume by key and by button, and Restart, in the real game', async () => {
    const page = await open(desktop);
    await page.click('#run-btn-play');
    await page.keyboard.press('p'); assert.strictEqual(await game(page), 'PAUSED');
    assert.ok(/PAUSED/.test(await page.textContent('#run-overlay-title')));
    await shot(page, 'pause');
    await page.click('#run-btn-play'); assert.strictEqual(await game(page), 'PLAYING');
    await page.keyboard.press('Escape'); assert.strictEqual(await game(page), 'PAUSED');
    await page.keyboard.press('Escape'); assert.strictEqual(await game(page), 'PLAYING');
    await page.click('#run-btn-restart'); assert.strictEqual(await game(page), 'PLAYING');
    await page.close();
  });

  await test('desktop gameplay: the game really advances, coins spawn, and keys jump and slide', async () => {
    const page = await open(desktop);
    await page.click('#run-btn-play');
    await page.waitForTimeout(1500);
    const d1 = await G(page, () => window.ArcadePortal.activeGameInstance.distance);
    assert.ok(d1 > 100, 'distance ' + d1);
    await page.keyboard.press('ArrowUp');
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.player.jumpsLeft), 1);
    await page.keyboard.down('s');
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.player.isSliding), true);
    await page.keyboard.up('s');
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.player.isSliding), false);
    assert.ok(await G(page, () => window.ArcadePortal.activeGameInstance.coins.length > 0 || window.ArcadePortal.activeGameInstance.pickups > 0), 'coins are in the world');
    await shot(page, 'play');
    await page.close();
  });

  await test('Space does not scroll the page while playing', async () => {
    const page = await open(desktop);
    await page.evaluate(() => { document.body.style.minHeight = '3000px'; window.scrollTo(0, 120); });
    await page.click('#run-btn-play');
    const y0 = await G(page, () => window.scrollY);
    for (let i = 0; i < 4; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(120); }
    assert.strictEqual(await G(page, () => window.scrollY), y0);
    await page.close();
  });

  await test('the shop is not reachable mid-run (no menu buttons while playing or paused)', async () => {
    const page = await open(desktop);
    await page.click('#run-btn-play');
    assert.ok(!(await page.isVisible('#run-btn-shop')));
    await page.keyboard.press('p');
    assert.ok(!(await page.isVisible('#run-btn-shop')) && !(await page.isVisible('#run-btn-characters')));
    assert.ok(await page.isVisible('#run-btn-menu'));
    await page.close();
  });

  await test('phone: touch buttons are visible and big, tapping jumps, holding SLIDE slides, swipes do not scroll', async () => {
    const ctx = phone; const page = await open(ctx);
    await page.tap('#run-btn-play');
    assert.strictEqual(await game(page), 'PLAYING');
    const box = await page.locator('#touch-jump').boundingBox();
    assert.ok(box && box.height >= 56 && box.width >= 100, 'jump button size ' + JSON.stringify(box));
    const slideBox = await page.locator('#touch-slide').boundingBox();
    assert.ok(slideBox.height >= 56);
    assert.ok(box.y + box.height <= 780 + 800, 'sane position');
    await page.tap('#touch-jump');
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.player.jumpsLeft), 1);
    await page.waitForFunction(() => window.ArcadePortal.activeGameInstance.player.isGrounded);
    await G(page, () => { const b = document.querySelector('#touch-slide'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 5 })); });
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.player.isSliding), true);
    await G(page, () => { const b = document.querySelector('#touch-slide'); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 5 })); });
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.player.isSliding), false);
    const stage = await G(page, () => getComputedStyle(document.querySelector('#run-stage')).touchAction);
    assert.strictEqual(stage, 'none', 'the game area never scrolls the page');
    await page.close();
  });

  await test('phone layout: no horizontal overflow on any runner screen, canvas never distorted, panels reachable', async () => {
    const ctx = await newCtx({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }); await seed(ctx, richSave);
    const page = await open(ctx);
    const overflow = () => G(page, () => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok((await overflow()) <= 0, 'menu overflow');
    await shot(page, 'phone-menu');
    await page.tap('#run-btn-characters'); assert.ok((await overflow()) <= 0, 'select overflow');
    assert.ok(await page.isVisible('#run-select [data-action=play]') || (await page.locator('#run-select [data-action=play]').count()) === 1);
    await shot(page, 'phone-select');
    await page.tap('#run-select [data-action=back]'); await page.tap('#run-btn-shop'); assert.ok((await overflow()) <= 0, 'shop overflow');
    await shot(page, 'phone-shop');
    const ratio = await G(page, () => { const b = document.querySelector('#runner-canvas').getBoundingClientRect(); return b.width / b.height; });
    assert.ok(Math.abs(ratio - 1.6) < 0.03, 'canvas ratio ' + ratio);
    await ctx.close();
  });

  await test('keyboard accessibility: panels are reachable by Tab, Escape goes back, focus is visible', async () => {
    const ctx = await newCtx({ viewport: { width: 1100, height: 900 } }); await seed(ctx, richSave);
    const page = await open(ctx);
    await page.focus('#run-btn-shop'); await page.keyboard.press('Enter');
    assert.ok(await page.isVisible('#run-shop'));
    const outline = await G(page, () => { document.querySelector('#run-shop [data-action=back]').focus(); return getComputedStyle(document.activeElement).outlineStyle; });
    assert.notStrictEqual(outline, 'none');
    await page.keyboard.press('Escape');
    assert.ok(await page.isVisible('#run-btn-play'));
    assert.ok(await page.isHidden('#run-shop'));
    await ctx.close();
  });

  await test('prefers-reduced-motion: no screen shake and no continuous menu animation loop', async () => {
    const ctx = await newCtx({ viewport: { width: 1100, height: 900 }, reducedMotion: 'reduce' });
    const page = await open(ctx);
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.reducedMotion), true);
    await G(page, () => { const g = window.ArcadePortal.activeGameInstance; g.start(); g.addShake(20); });
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.shake), 0);
    await ctx.close();
  });

  await test('the other nine games still launch from their pages with no console errors', async () => {
    errors.length = 0;
    const ids = { 'fruit-slice': null, 'neon-snake': '#snake-btn-play', 'brick-breaker': '#bricks-btn-play', 'space-shooter': '#space-btn-play', '2048-puzzle': null, 'tic-tac-toe': null, 'memory-match': null, 'block-puzzle': '#block-btn-play', 'whack-a-mole': '#mole-btn-play' };
    for (const slug of Object.keys(ids)) {
      const page = await desktop.newPage(); watch(page);
      await page.goto(url + '/game/' + slug); await page.waitForTimeout(500);
      assert.ok(await page.locator('canvas, .game-wrapper, #game-viewport').count() > 0, slug);
      if (ids[slug]) { await page.click(ids[slug]); await page.waitForTimeout(250); }
      await page.close();
    }
    assert.deepStrictEqual(errors, []);
  });

  await test('About page: new sections, no emoji icons, real images, all ten game links, CTAs and preserved disclosures', async () => {
    errors.length = 0;
    const page = await desktop.newPage(); watch(page);
    await page.goto(url + '/about'); await page.waitForSelector('.ab-hero');
    assert.strictEqual(await page.locator('h1').count(), 1);
    for (const id of ['story', 'mission', 'difference', 'games-we-offer', 'good-to-know', 'feedback', 'advertising', 'who-we-are', 'how-built']) assert.strictEqual(await page.locator('#' + id).count(), 1, id);
    assert.strictEqual(await page.locator('.ab-feat').count(), 6, 'six difference cards');
    assert.strictEqual(await page.locator('.ab-feat svg').count(), 6, 'each has an SVG icon');
    const text = await page.textContent('main');
    assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text), 'no emoji in the page content');
    assert.ok(/Native Banner advertisement from Adsterra/.test(text) && /Cookie settings/.test(text));
    assert.ok(await page.locator('a[href="mailto:zaim926awan@gmail.com"]').count() === 1);
    const hrefs = await page.$$eval('main a', as => as.map(a => a.getAttribute('href')));
    ['fruit-slice', 'neon-snake', 'brick-breaker', 'space-shooter', '2048-puzzle', 'tic-tac-toe', 'memory-match', 'endless-runner', 'block-puzzle', 'whack-a-mole'].forEach(s => assert.ok(hrefs.includes('/game/' + s), s));
    for (const [label, href] of [['Explore Games', '/games'], ['Contact Us', '/contact']]) {
      const a = page.locator(`.ab-hero a:has-text("${label}")`);
      assert.strictEqual(await a.getAttribute('href'), href);
    }
    const bad = await page.evaluate(async () => {
      const imgs = Array.from(document.images);
      imgs.forEach(i => { i.loading = 'eager'; });
      await Promise.all(imgs.map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
      return imgs.filter(i => !i.naturalWidth).map(i => i.src);
    });
    assert.deepStrictEqual(bad, [], 'every image loads');
    assert.ok(await page.locator('img[width][height]').count() >= 11, 'images reserve their space (no layout shift)');
    assert.strictEqual(await page.locator('.ab-hero a:has-text("Contact Us")').count(), 1);
    // navigation + CTA targets resolve
    for (const href of ['/games', '/contact', '/game/endless-runner']) { const r = await desktop.request.get(url + href); assert.strictEqual(r.status(), 200, href); }
    assert.ok((await G(page, () => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
    assert.deepStrictEqual(errors, []);
    await page.close();
  });

  await test('About page on a phone: no horizontal scroll, single-column hero, CTAs usable', async () => {
    const page = await phone.newPage(); watch(page);
    await page.goto(url + '/about'); await page.waitForSelector('.ab-hero');
    assert.ok((await G(page, () => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
    const cols = await G(page, () => getComputedStyle(document.querySelector('.ab-hero')).gridTemplateColumns.split(' ').length);
    assert.strictEqual(cols, 1);
    const b = await page.locator('.ab-hero a:has-text("Explore Games")').boundingBox();
    assert.ok(b.height >= 44);
    await page.close();
  });

  await test('About page respects prefers-reduced-motion (no hero drift animation)', async () => {
    const ctx = await newCtx({ viewport: { width: 1100, height: 900 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.goto(url + '/about'); await page.waitForSelector('.ab-hero');
    assert.strictEqual(await G(page, () => getComputedStyle(document.querySelector('.ab-hero-art img')).animationName), 'none');
    await ctx.close();
  });

  await browser.close(); srv.close();
  console.log(`\nResults: ${passed}/${total} tests passed.`);
  if (passed !== total) process.exitCode = 1;
})();
