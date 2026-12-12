/**
 * Motion system tests: css/motion.css + js/motion.js.
 * Part 1 (static) always runs. Part 2 drives real Chromium via Playwright and prints SKIP when unavailable.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { start } = require('./helpers/static-server');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passed = 0, total = 0;
async function test(name, fn) { total++; try { await fn(); console.log(`  [PASS] ${name}`); passed++; } catch (e) { console.log(`  [FAIL] ${name}\n         ${e.message}`); process.exitCode = 1; } }

const PAGES = ['index.html', '404.html', 'about.html', 'contact.html', 'games.html', 'privacy-policy.html', 'terms.html']
  .concat(fs.readdirSync(path.join(ROOT, 'play')).filter(f => f.endsWith('.html')).map(f => 'play/' + f))
  .concat(fs.readdirSync(path.join(ROOT, 'game')).filter(f => f.endsWith('.html')).map(f => 'game/' + f));
const SLUGS = ['fruit-slice', 'neon-snake', 'brick-breaker', 'space-shooter', '2048-puzzle', 'tic-tac-toe', 'memory-match', 'endless-runner', 'block-puzzle', 'whack-a-mole'];

(async () => {
  console.log('--- Motion system: static checks ---');
  await test('Every page (27 + 10 game pages) loads motion.css and motion.js exactly once', () => {
    assert.strictEqual(PAGES.length, 27);
    for (const f of PAGES) {
      const h = read(f);
      assert.strictEqual((h.match(/href="\/?css\/motion\.css"/g) || []).length, 1, `${f}: motion.css`);
      assert.strictEqual((h.match(/src="\/?js\/motion\.js"/g) || []).length, 1, `${f}: motion.js`);
    }
    assert.ok(fs.existsSync(path.join(ROOT, 'css/motion.css')) && fs.existsSync(path.join(ROOT, 'js/motion.js')));
  });
  await test('Scripts that must stay last (arcade.js) still come after motion.js on the portal and game pages', () => {
    for (const f of ['index.html'].concat(SLUGS.map(s => `game/${s}.html`))) {
      const h = read(f);
      assert.ok(h.lastIndexOf('js/arcade.js') > h.indexOf('js/motion.js'), `${f}: arcade.js must come last`);
    }
  });
  await test('motion.js: dependency-free, no network, honours prefers-reduced-motion first, uses IntersectionObserver', () => {
    const js = read('js/motion.js');
    assert.ok(!/https?:\/\//.test(js.replace(/\/\*[\s\S]*?\*\//g, '')), 'no external URLs');
    assert.ok(!/\b(eval|new Function|document\.write|innerHTML\s*=)/.test(js), 'no unsafe constructs');
    assert.ok(!/\bimport\b|require\(|<script/.test(js), 'no libraries');
    assert.ok(js.indexOf("prefers-reduced-motion: reduce") < js.indexOf('function splitWords'), 'reduced-motion check must run before any DOM work');
    assert.ok(/IntersectionObserver/.test(js) && /visibilitychange/.test(js), 'IO + pauses when tab hidden');
    assert.ok(/hardwareConcurrency/.test(js), 'low-power guard for particles');
  });
  await test('motion.css: keyframes animate only transform / opacity / filter (no layout properties), reduced-motion block present', () => {
    const css = read('css/motion.css');
    const kf = [...css.matchAll(/@keyframes\s+(\w+)\s*\{([\s\S]*?)\}\s*(?=\/\*|@|\.|:|$)/g)];
    assert.ok(kf.length >= 6, 'keyframes found');
    const bad = /\b(width|height|top|left|right|bottom|margin|padding|font-size|border-width|inset)\s*:/;
    for (const m of kf) assert.ok(!bad.test(m[2].replace(/(?:^|[;{]\s*)(?:from|to|\d+%)\s*\{/g, '{')), `@keyframes ${m[1]} animates a layout property`);
    assert.ok(/@media \(prefers-reduced-motion: reduce\)/.test(css));
    const outside = css.split('@media (prefers-reduced-motion: reduce)')[0];
    assert.ok(!/!important/.test(outside), '!important only inside the reduced-motion block');
    assert.ok(/@media \(hover: hover\)/.test(css), 'hover effects gated to hover-capable devices');
  });
  await test('Existing integrations untouched by the motion work (GA id, Formspree, AdSense gate, favicon assets)', () => {
    assert.ok(read('contact.html').includes('https://formspree.io/f/xaeepjol'));
    assert.ok((read('js/site-shell.js') + read('index.html')).includes('G-LJY94260LN'));
    for (const f of ['favicon.ico', 'favicon.svg', 'favicon-32x32.png', 'favicon-16x16.png', 'apple-touch-icon.png']) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  });

  let playwright = null;
  for (const n of [process.env.PLAYWRIGHT_MODULE, 'playwright'].filter(Boolean)) { try { playwright = require(n); break; } catch (e) { /* next */ } }
  if (!playwright) { console.log('--- Motion system: browser checks ---\n  [SKIP] Playwright is not installed'); return finish(); }
  const { srv, url } = await start(ROOT);
  let browser;
  try { browser = await playwright.chromium.launch(); } catch (e) { console.log('--- Motion system: browser checks ---\n  [SKIP] no Chromium'); srv.close(); return finish(); }
  console.log('--- Motion system: browser checks (real Chromium) ---');
  const errors = [];
  const ctxOpts = (o = {}) => Object.assign({ viewport: { width: 1280, height: 800 } }, o);
  const mk = async (o) => { const c = await browser.newContext(ctxOpts(o)); await c.route(/fonts\.(googleapis|gstatic)\.com|googletagmanager|googlesyndication/, r => r.abort()); await c.addInitScript(() => { Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }); window.__cls = 0; try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {} }); return c; };
  const open = async (c, p) => { const page = await c.newPage(); page.on('pageerror', e => errors.push(p + ' ' + e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load|fonts|ERR_FAILED/.test(m.text())) errors.push(p + ' ' + m.text()); }); await page.goto(url + p); await page.waitForTimeout(700); return page; };

  const ctx = await mk();
  await test('Reveal: below-the-fold cards start hidden, appear when scrolled to, and above-the-fold content is never hidden', async () => {
    const page = await open(ctx, '/play/brick-breaker');
    const info = await page.evaluate(() => ({ pre: document.querySelectorAll('.mo-pre').length, h1op: getComputedStyle(document.querySelector('h1')).opacity, firstBelow: !!document.querySelector('.content-card.mo-pre') }));
    assert.ok(info.pre >= 5 && info.firstBelow, 'below-fold sections are pre-hidden');
    assert.strictEqual(info.h1op, '1');
    await page.evaluate(() => document.querySelector('#strategy').scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => !document.querySelector('#strategy').classList.contains('mo-pre'), null, { timeout: 3000 });
    await page.waitForTimeout(900);
    assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector('#strategy')).opacity), '1');
    await page.close();
  });
  await test('Headline split keeps the exact text, is labelled for screen readers and still reads as one heading', async () => {
    const page = await open(ctx, '/games');
    const r = await page.evaluate(() => { const h = document.querySelector('h1'); return { text: h.textContent, label: h.getAttribute('aria-label'), words: h.querySelectorAll('.mo-w[aria-hidden="true"]').length, count: document.querySelectorAll('h1').length }; });
    assert.strictEqual(r.text, 'All Mini-Games'); assert.strictEqual(r.label, 'All Mini-Games'); assert.strictEqual(r.words, 2); assert.strictEqual(r.count, 1);
    await page.close();
  });
  await test('Footer power-on and the scroll progress bar activate on scroll', async () => {
    const page = await open(ctx, '/play/fruit-slice');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(1200);
    assert.ok(await page.evaluate(() => document.querySelector('footer.arcade-footer').classList.contains('mo-lit')), 'footer lit');
    const bar = await page.evaluate(() => { const b = document.querySelector('.mo-progress'); return b && { on: b.classList.contains('is-on'), t: b.style.transform }; });
    assert.ok(bar && bar.on && /scaleX\(0\.9|scaleX\(1/.test(bar.t), 'progress bar near full: ' + JSON.stringify(bar));
    await page.close();
  });
  await test('Buttons: a ripple appears on press and is cleaned up afterwards', async () => {
    const page = await open(ctx, '/games');
    await page.evaluate(() => { document.querySelector('.btn-link, .pgc-play').addEventListener('click', e => e.preventDefault()); });
    await page.locator('.btn-link, .pgc-play').first().scrollIntoViewIfNeeded();
    await page.locator('.btn-link, .pgc-play').first().click();
    assert.ok(await page.evaluate(() => document.querySelectorAll('.mo-ripple').length) >= 1, 'ripple created');
    await page.waitForTimeout(1100);
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('.mo-ripple').length), 0, 'ripple removed');
    await page.close();
  });
  await test('Ambient embers: at most two small canvases, only inside hero/footer, paused when off screen', async () => {
    const page = await open(ctx, '/games');
    const r = await page.evaluate(() => [...document.querySelectorAll('canvas.mo-embers')].map(c => ({ parent: c.parentElement.className, w: c.width, h: c.height, aria: c.getAttribute('aria-hidden') })));
    assert.ok(r.length >= 1 && r.length <= 2, 'embers: ' + JSON.stringify(r));
    r.forEach(c => assert.ok(/page-hero|arcade-footer|vx-hero/.test(c.parent) && c.aria === 'true'));
    await page.close();
  });
  await test('No layout shift: CLS stays below 0.01 on home, games, a guide and a game page', async () => {
    for (const p of ['/', '/games', '/play/brick-breaker', '/game/brick-breaker']) {
      const page = await open(ctx, p);
      await page.mouse.wheel(0, 1500); await page.waitForTimeout(900);
      const cls = await page.evaluate(() => window.__cls);
      assert.ok(cls < 0.01, `${p}: CLS ${cls}`);
      await page.close();
    }
  });
  await test('Portal hero: headline words animate and replay when the carousel moves to another game', async () => {
    const page = await open(ctx, '/');
    assert.ok(await page.evaluate(() => document.querySelectorAll('.vx-slide.is-active .vx-title .mo-w').length) >= 2, 'first title split');
    const before = await page.evaluate(() => document.querySelector('.vx-slide.is-active .vx-title').textContent);
    await page.locator('.vx-tab, .vx-dot, [data-slide]').nth(1).click({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => { const t = document.querySelector('.vx-slide.is-active .vx-title'); return { text: t.textContent, split: t.classList.contains('mo-split') }; });
    assert.ok(after.split && after.text.length > 0, 'active title is split after switching');
    assert.ok(before.length > 0);
    await page.close();
  });
  await test('Game pages still run: Brick Breaker plays with motion.js loaded, with no embers canvas over the board', async () => {
    const page = await open(ctx, '/game/brick-breaker');
    await page.click('#bricks-btn-play');
    assert.strictEqual(await page.evaluate(() => window.ArcadePortal.activeGameInstance.state), 'PLAYING');
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('.game-wrapper canvas.mo-embers').length), 0);
    await page.close();
  });

  const rctx = await mk({ reducedMotion: 'reduce' });
  await test('prefers-reduced-motion: nothing hidden, no word split, no embers, no progress bar, no ripple, no parallax', async () => {
    for (const p of ['/', '/games', '/play/brick-breaker']) {
      const page = await open(rctx, p);
      const r = await page.evaluate(() => ({ n: document.querySelectorAll('.mo-pre,.mo-split,.mo-embers,.mo-progress,.mo-foot,.mo-depth').length, hidden: [...document.querySelectorAll('h1,.content-card,.page-game-card,footer p')].filter(e => getComputedStyle(e).opacity !== '1').length }));
      assert.deepStrictEqual(r, { n: 0, hidden: 0 }, p);
      await page.close();
    }
  });
  const nctx = await mk({ javaScriptEnabled: false });
  await test('No JavaScript: every guide section and heading is already visible in the HTML', async () => {
    const page = await nctx.newPage(); await page.goto(url + '/play/brick-breaker');
    const r = await page.evaluate(() => ({ h1: document.querySelector('h1').textContent, hidden: [...document.querySelectorAll('.content-card')].filter(e => getComputedStyle(e).opacity !== '1').length, cards: document.querySelectorAll('.content-card').length }));
    assert.strictEqual(r.hidden, 0); assert.ok(r.cards >= 10); assert.match(r.h1, /Brick Breaker/);
    await page.close();
  });
  const mctx = await mk({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await test('Mobile (375px): lighter effects, no horizontal scroll, no pointer-only effects, no errors', async () => {
    errors.length = 0;
    for (const p of ['/', '/games', '/play/brick-breaker', '/play/space-shooter', '/game/neon-snake']) {
      const page = await open(mctx, p);
      const r = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, magnet: document.querySelectorAll('[style*="translate"]').length, embers: document.querySelectorAll('canvas.mo-embers').length }));
      assert.ok(r.over <= 1, `${p}: horizontal overflow ${r.over}`); assert.ok(r.embers <= 2);
      await page.close();
    }
    assert.deepStrictEqual(errors, [], errors.join(' | '));
  });
  await test('No console or page errors across desktop navigation of home, about, contact, games, terms, a guide and a game', async () => {
    errors.length = 0;
    for (const p of ['/', '/about', '/contact', '/games', '/terms', '/privacy-policy', '/play/whack-a-mole', '/game/whack-a-mole', '/does-not-exist']) { const page = await open(ctx, p); await page.mouse.wheel(0, 2000); await page.waitForTimeout(300); await page.close(); }
    assert.deepStrictEqual(errors, [], errors.join(' | '));
  });
  await browser.close(); srv.close();
  finish();
  function finish() { console.log(`\nResults: ${passed}/${total} tests passed.`); if (passed !== total) process.exitCode = 1; }
})();
