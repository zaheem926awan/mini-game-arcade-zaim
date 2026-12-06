/**
 * SNAKE: NEON FRONTIER, real-browser tests (Chromium via Playwright).
 * Menus, every mode x arena, keyboard, touch, fullscreen layouts, pause/resume, saved progress,
 * and a frame-time measurement (also with the CPU throttled 4x to stand in for a low-end phone).
 * Prints SKIP and exits 0 when Playwright or a browser is not installed.
 */
const assert = require('assert');
const path = require('path');

let passed = 0, total = 0;
async function test(name, fn) {
  total++;
  try { await fn(); console.log(`  [PASS] ${name}`); passed++; }
  catch (e) { console.log(`  [FAIL] ${name}\n         ${e.message}`); process.exitCode = 1; }
}

(async () => {
  let playwright = null;
  for (const name of [process.env.PLAYWRIGHT_MODULE, 'playwright'].filter(Boolean)) { try { playwright = require(name); break; } catch (e) { /* next */ } }
  if (!playwright) { console.log('  [SKIP] Playwright is not installed'); return; }
  const { start } = require('./helpers/static-server');
  const ROOT = path.join(__dirname, '..');
  const { srv, url } = await start(ROOT);
  let browser;
  try { browser = await playwright.chromium.launch(); } catch (e) { console.log('  [SKIP] No Chromium browser available'); srv.close(); return; }

  const KEY = 'arcade_snake_v2';
  const allUnlocked = JSON.stringify({ xp: 2000, challenge: { 1: { stars: 1 }, 2: { stars: 1 }, 3: { stars: 1 }, 4: { stars: 1 }, 5: { stars: 1 } } });

  async function ctxFor(opts, store) {
    const c = await browser.newContext(opts);
    await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    if (store) await c.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [KEY, store]);
    return c;
  }
  async function open(c, errors) {
    const page = await c.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/fonts|Failed to load resource|ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    await page.goto(`${url}/game/neon-snake`);
    await page.waitForSelector('#snake-btn-play');
    await page.evaluate(() => { const b = document.querySelector('[data-consent-action=reject]'); if (b) b.click(); });
    return page;
  }
  const G = (page, fn, arg) => page.evaluate(fn, arg);
  const state = (page) => G(page, () => window.ArcadePortal.activeGameInstance.state);

  const desk = await ctxFor({ viewport: { width: 1280, height: 900 } });

  await test('menu: mode / arena / difficulty selection works, locked content is clearly locked, choices are remembered', async () => {
    const errors = []; const page = await open(desk, errors);
    assert.strictEqual(await page.locator('.nf-wordmark').innerText().then((t) => t.replace(/\s+/g, ' ').trim().toUpperCase()), 'NEON FRONTIER');
    assert.strictEqual(await page.locator('.nf-seg-b[data-act=mode]').count(), 4);
    await page.click('.nf-seg-b[data-v=survival]');
    assert.match(await page.locator('.nf-blurb').innerText(), /wave/i);
    assert.strictEqual(await page.locator('.nf-seg-b[data-v=survival]').getAttribute('aria-pressed'), 'true');
    assert.strictEqual(await page.locator('.nf-arena[data-v=volcanic]').isDisabled(), true, 'locked at rank 1');
    assert.match(await page.locator('.nf-arena[data-v=volcanic]').innerText(), /rank 6/i);
    assert.strictEqual(await page.locator('.nf-arena[data-v=grid]').isDisabled(), false);
    await page.click('.nf-seg-b[data-v=hard]');
    await page.click('.nf-seg-b[data-v=challenge]');
    assert.strictEqual(await page.locator('.nf-level').count(), 6);
    assert.strictEqual(await page.locator('.nf-level[data-v="2"]').isDisabled(), true, 'level 2 locked until level 1 is cleared');
    assert.match(await page.locator('#snake-btn-play').innerText(), /START LEVEL 1/);
    await page.click('.nf-seg-b[data-v=survival]');
    await page.reload(); await page.waitForSelector('#snake-btn-play');
    assert.strictEqual(await page.locator('.nf-seg-b[data-v=survival]').getAttribute('aria-pressed'), 'true', 'mode remembered');
    assert.strictEqual(await page.locator('.nf-seg-b[data-v=hard]').getAttribute('aria-pressed'), 'true', 'difficulty remembered');
    assert.deepStrictEqual(errors, [], errors.join(' | '));
    await page.close();
  });

  await test('menu: How to play and Career screens open and return', async () => {
    const page = await open(desk, []);
    await page.click('[data-act=how]'); assert.match(await page.locator('.nf-sub').innerText(), /Energy Shift/);
    assert.strictEqual(await page.locator('#snake-btn-play').isVisible(), false, 'no Play button on the guide');
    await page.click('[data-act=home]');
    await page.click('[data-act=career]'); assert.match(await page.locator('.nf-sub').innerText(), /rank 1/i); assert.strictEqual(await page.locator('.nf-ach li').count(), 11);
    await page.click('[data-act=home]'); assert.strictEqual(await page.locator('#snake-btn-play').isVisible(), true);
    await page.close();
  });

  await test('a full session: play, steer, shift, pause, resume, crash, results, play again', async () => {
    const errors = []; const page = await open(desk, errors);
    await page.click('#snake-btn-play');
    assert.strictEqual(await state(page), 'PLAYING');
    assert.strictEqual(await page.locator('#snake-overlay').isVisible(), false, 'overlay gone while playing');
    await G(page, () => { const g = window.ArcadePortal.activeGameInstance; g.energy = 80; });
    await page.keyboard.press('ArrowDown'); await page.waitForTimeout(500);
    await page.keyboard.press('Space');
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.shift.active), true);
    assert.strictEqual(await page.locator('.nf-root').getAttribute('data-shift'), 'on');
    await page.keyboard.press('Space');
    await page.keyboard.press('p'); assert.strictEqual(await state(page), 'PAUSED');
    assert.match(await page.locator('#snake-overlay-title').innerText(), /paused/i);
    assert.strictEqual((await page.locator('#snake-btn-play').innerText()).trim(), 'RESUME');
    const clock = await G(page, () => window.ArcadePortal.activeGameInstance.clock); await page.waitForTimeout(400);
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.clock), clock, 'time frozen while paused');
    await page.click('#snake-btn-play'); assert.strictEqual(await state(page), 'PLAYING');
    await page.evaluate(() => window.ArcadePortal.activeGameInstance.crash('Hit the electric boundary wall!'));
    assert.strictEqual(await state(page), 'GAMEOVER');
    assert.match(await page.locator('.nf-result').innerText(), /Game over[\s\S]*Score[\s\S]*Length/i);
    assert.strictEqual((await page.locator('#snake-btn-play').innerText()).trim(), 'PLAY AGAIN');
    await page.keyboard.press('Enter');
    assert.strictEqual(await state(page), 'PLAYING');
    await page.click('#snake-btn-restart'); assert.strictEqual(await state(page), 'PLAYING');
    assert.deepStrictEqual(errors, [], errors.join(' | '));
    await page.close();
  });

  const modes = [['classic', 1], ['survival', 1], ['timeattack', 1]];
  const arenas = ['grid', 'garden', 'crystal', 'volcanic'];
  const full = await ctxFor({ viewport: { width: 1000, height: 1000 } }, allUnlocked);
  for (const [mode] of modes) for (const arena of arenas) {
    await test(`smoke: ${mode} in ${arena} plays for 2s with steering, shift and no errors, and the board is drawn`, async () => {
      const errors = []; const page = await open(full, errors);
      await G(page, ([m, a]) => { const g = window.ArcadePortal.activeGameInstance; g.mode = m; g.arenaId = a; g.difficulty = 'hard'; g.start(); g.energy = 100; }, [mode, arena]);
      for (const k of ['ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowRight']) { await page.keyboard.press(k); await page.waitForTimeout(120); }
      await page.keyboard.press('Space'); await page.waitForTimeout(500); await page.keyboard.press('Space'); await page.waitForTimeout(500);
      const st = await state(page); assert(['PLAYING', 'GAMEOVER'].includes(st), st);
      const px = await G(page, () => { const c = document.getElementById('snake-canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4000) if (d[i] > 0) n++; return n / (d.length / 4000); });
      assert(px > 0.9, 'canvas is painted (' + px.toFixed(2) + ')');
      assert.deepStrictEqual(errors, [], errors.join(' | '));
      await page.close();
    });
  }
  for (let lv = 1; lv <= 6; lv++) {
    await test(`smoke: Challenge level ${lv} loads and plays for 1.5s without errors`, async () => {
      const errors = []; const page = await open(full, errors);
      await G(page, (n) => { const g = window.ArcadePortal.activeGameInstance; g.mode = 'challenge'; g.levelNo = n; g.start(); }, lv);
      await page.keyboard.press('ArrowUp'); await page.waitForTimeout(700); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(700);
      assert(['PLAYING', 'GAMEOVER'].includes(await state(page)));
      assert.deepStrictEqual(errors, [], errors.join(' | '));
      await page.close();
    });
  }

  const phone = await ctxFor({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await test('touch: D-pad taps steer, the SHIFT button toggles Energy Shift, and swiping the board steers', async () => {
    const errors = []; const page = await open(phone, errors);
    await page.tap('#snake-btn-play');
    await G(page, () => { window.ArcadePortal.activeGameInstance.energy = 90; });
    await page.tap('.dpad-btn.down'); await page.waitForTimeout(800);   // the first step comes after the short ready-go beat
    assert.deepStrictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.direction), { x: 0, y: 1 });
    await page.tap('#snake-btn-shift');
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.shift.active), true, 'SHIFT button works on touch');
    await page.tap('#snake-btn-shift');
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.shift.active), false);
    await G(page, () => {
      const c = document.getElementById('snake-canvas'), mk = (x, y) => new Touch({ identifier: 1, target: c, clientX: x, clientY: y });
      c.dispatchEvent(new TouchEvent('touchstart', { touches: [mk(100, 400)], bubbles: true, cancelable: true }));
      c.dispatchEvent(new TouchEvent('touchmove', { touches: [mk(190, 405)], bubbles: true, cancelable: true }));
    });
    await page.waitForTimeout(300);
    assert.deepStrictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.direction), { x: 1, y: 0 }, 'swipe right steered');
    const box = await page.locator('.dpad-btn.up').boundingBox();
    assert(box.width >= 44 && box.height >= 44, 'touch targets are at least 44px: ' + box.width);
    assert.deepStrictEqual(errors, [], errors.join(' | '));
    await page.close();
  });

  await test('phone portrait: the whole game (HUD, board, pad, SHIFT) fits the screen width with no sideways scroll', async () => {
    const page = await open(phone, []);
    await page.tap('#snake-btn-play');
    const m = await G(page, () => { const r = document.querySelector('.nf-root').getBoundingClientRect(), c = document.getElementById('snake-canvas').getBoundingClientRect();
      return { l: r.left, r: r.right, w: innerWidth, hs: document.documentElement.scrollWidth > innerWidth + 1, ratio: c.width / c.height, bw: document.getElementById('snake-canvas').width, cw: c.width }; });
    assert(m.l >= 0 && m.r <= m.w + 1); assert.strictEqual(m.hs, false); assert(Math.abs(m.ratio - 1) < 0.01, 'board stays square');
    assert(m.bw >= m.cw * 1.5, 'board is rendered at device resolution (' + m.bw + 'px for ' + Math.round(m.cw) + 'css px)');
    await page.close();
  });

  await test('fullscreen on a phone in landscape: board on the left, HUD and controls on the right, nothing cropped', async () => {
    const c = await ctxFor({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    const errors = []; const page = await open(c, errors);
    await page.tap('.gd-btn[data-gd=fullscreen]'); await page.waitForTimeout(600);
    await page.tap('#snake-btn-play'); await page.waitForTimeout(400);
    const m = await G(page, () => { const rr = (s) => document.querySelector(s).getBoundingClientRect(), r = rr('.nf-root'), cv = rr('#snake-canvas'), hud = rr('.nf-hud'), ctl = rr('.nf-controls');
      return { side: document.querySelector('.nf-root').classList.contains('nf-side'), fs: !!document.fullscreenElement, inside: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
        boardH: cv.height, ratio: cv.width / cv.height, hudRight: hud.left >= cv.right - 2, ctlRight: ctl.left >= cv.right - 2, scale: window.ArcadePortal.display.scale, btn: document.querySelector('.nf-shift').getBoundingClientRect().width * window.ArcadePortal.display.scale }; });
    assert.strictEqual(m.fs, true); assert.strictEqual(m.side, true, 'side layout used'); assert.strictEqual(m.inside, true);
    assert(m.boardH >= 280, 'the board uses the height (' + Math.round(m.boardH) + 'px of 390)'); assert(Math.abs(m.ratio - 1) < 0.01);
    assert(m.hudRight && m.ctlRight, 'HUD and controls sit beside the board'); assert(m.btn >= 44, 'SHIFT stays tappable: ' + Math.round(m.btn));
    await page.tap('.gd-btn[data-gd=exit]'); await page.waitForTimeout(300);
    assert.deepStrictEqual(errors, [], errors.join(' | '));
    await c.close();
  });

  await test('fullscreen on a desktop: the board is enlarged and re-rendered sharply (no blurry upscale)', async () => {
    const page = await open(desk, []);
    await page.click('.gd-btn[data-gd=fullscreen]'); await page.waitForTimeout(600);
    const m = await G(page, () => { const c = document.getElementById('snake-canvas'), r = c.getBoundingClientRect(); return { css: r.width, px: c.width, fs: !!document.fullscreenElement, dpr: devicePixelRatio, nat: 600 }; });
    assert.strictEqual(m.fs, true); assert(m.css > 700, 'board larger than the normal 600px column: ' + Math.round(m.css));
    assert(m.px >= Math.min(1280, m.css * m.dpr) - 2, 'backing store follows the displayed size: ' + m.px + ' for ' + Math.round(m.css));
    await page.close();
  });

  await test('leaving fullscreen with Esc / system gesture pauses a live Snake run', async () => {
    const page = await open(desk, []);
    await page.click('.gd-btn[data-gd=fullscreen]'); await page.waitForTimeout(300);
    await page.click('#snake-btn-play'); assert.strictEqual(await state(page), 'PLAYING');
    await page.evaluate(() => document.exitFullscreen()); await page.waitForTimeout(300);
    assert.strictEqual(await state(page), 'PAUSED'); assert.strictEqual(await page.locator('#snake-overlay').isVisible(), true, 'Resume screen is shown');
    await page.close();
  });

  await test('progress: a finished run raises XP and unlocks content, and the original best-score key is kept in step', async () => {
    const fresh = await ctxFor({ viewport: { width: 1280, height: 900 } });
    const page = await open(fresh, []);
    await page.click('#snake-btn-play');
    await G(page, () => { const g = window.ArcadePortal.activeGameInstance; g.score = 0; g.award('stars', 500, false); g.crash('test'); });
    assert.match(await page.locator('.nf-result').innerText(), /New best/i); assert.match(await page.locator('.nf-result').innerText(), /Rank up/i);
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('arcade_snake_highscore')), '500');
    await page.click('[data-act=menu]');
    assert.strictEqual(await page.locator('.nf-arena[data-v=garden]').isDisabled(), false, 'Cyber Garden unlocked by rank 2');
    await fresh.close();
  });

  await test('audio: every synthesised sound effect and the music loop run in a real AudioContext without errors, and mute is respected', async () => {
    const errors = []; const page = await open(desk, errors);
    await page.click('#snake-btn-play');
    const r = await G(page, async () => {
      const g = window.ArcadePortal.activeGameInstance, a = g.audio; g.sound.enabled = true;
      ['eat', 'orb', 'star', 'power', 'shiftOn', 'shiftOff', 'ready', 'denied', 'wave', 'goal', 'warn', 'crash', 'victory', 'click'].forEach((n) => a[n](3));
      ['grid', 'garden', 'crystal', 'volcanic'].forEach((ar) => { a.musicOn = true; a.startMusic(ar); a.pump(); a.stopMusic(); });
      a.musicOn = true; a.startMusic('grid'); await new Promise((res) => setTimeout(res, 600));
      const playing = !!(a.timer && a.bus); a.stopMusic();
      g.sound.enabled = false; const before = g.sound.ctx ? g.sound.ctx.currentTime : 0; a.eat(1); a.startMusic('grid');
      return { ctx: !!g.sound.ctx, playing, mutedMusic: !!a.timer };
    });
    assert.strictEqual(r.ctx, true, 'an AudioContext was created on the first play click'); assert.strictEqual(r.playing, true, 'music loop is scheduling');
    assert.strictEqual(r.mutedMusic, false, 'music does not start while the site is muted');
    assert.deepStrictEqual(errors, [], errors.join(' | '));
    await page.close();
  });

  await test('reduced-motion users get a much lighter effect load', async () => {
    const c = await ctxFor({ viewport: { width: 800, height: 900 }, reducedMotion: 'reduce' });
    const page = await open(c, []);
    assert.strictEqual(await G(page, () => window.ArcadePortal.activeGameInstance.fx.max), 24);
    await c.close();
  });

  for (const [label, rate] of [['normal CPU', 1], ['CPU throttled 4x (low-end phone stand-in)', 4]]) {
    await test(`performance (${label}): average frame time during busy play stays smooth`, async () => {
      const c = await ctxFor({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, allUnlocked);
      const page = await open(c, []);
      const cdp = await c.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      await G(page, () => { const g = window.ArcadePortal.activeGameInstance; g.mode = 'survival'; g.arenaId = 'volcanic'; g.difficulty = 'hard'; g.start(); g.energy = 100;
        for (let i = 0; i < 20; i++) g.snake.push({ x: 1 + (i % 10), y: 3 }); g.toggleShift(); g.food = { x: 15, y: 15 }; });
      const ft = await G(page, () => new Promise((res) => { const t = []; let last = performance.now(), n = 0;
        const f = (now) => { t.push(now - last); last = now; if (++n < 150) requestAnimationFrame(f); else { t.shift(); t.sort((a, b) => a - b); res({ avg: t.reduce((s, x) => s + x, 0) / t.length, p95: t[Math.floor(t.length * 0.95)] }); } };
        requestAnimationFrame(f); }));
      console.log(`         frame time @${rate}x: avg ${ft.avg.toFixed(1)}ms, p95 ${ft.p95.toFixed(1)}ms`);
      assert(ft.avg < (rate > 1 ? 34 : 20), 'average frame time ' + ft.avg.toFixed(1) + 'ms');
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await c.close();
    });
  }

  await browser.close(); srv.close();
  console.log(`\nResults: ${passed}/${total} tests passed.`);
})();
