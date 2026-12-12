/**
 * SEO / content-quality checks for the 10 guide pages (/play/*) and their relationship to the playable pages (/game/*).
 * Complements site-structure.test.js (which already pins facts against the engines).
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SLUGS = ['fruit-slice', 'neon-snake', 'brick-breaker', 'space-shooter', '2048-puzzle', 'tic-tac-toe', 'memory-match', 'endless-runner', 'block-puzzle', 'whack-a-mole'];
const ORIGIN = 'https://mini-game-arcade-zaim.vercel.app';
let passed = 0, total = 0;
function test(name, fn) { total++; try { fn(); console.log(`  [PASS] ${name}`); passed++; } catch (e) { console.log(`  [FAIL] ${name}\n         ${e.message}`); process.exitCode = 1; } }
const guide = (s) => read(`play/${s}.html`);
const game = (s) => read(`game/${s}.html`);
const main = (h) => h.match(/<main[\s\S]*?<\/main>/)[0];
const text = (h) => main(h).replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const meta = (h, k, attr = 'name') => (h.match(new RegExp(`<meta ${attr}="${k}" content="([^"]*)"`)) || [])[1];
const section = (h, id) => (h.match(new RegExp(`<section class="content-card prose" aria-labelledby="${id}">[\\s\\S]*?</section>`)) || [''])[0];
const sentences = (t) => t.split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(x => x.length >= 70);

console.log('--- Guide SEO & content quality ---');

test('Metadata: canonical, og:url, title, description, OG and Twitter agree and are unique per guide', () => {
  const titles = new Set(), descs = new Set(), canon = new Set();
  for (const s of SLUGS) {
    const h = guide(s), url = `${ORIGIN}/play/${s}`;
    const c = (h.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
    assert.strictEqual(c, url, `${s}: canonical`);
    assert.strictEqual(meta(h, 'og:url', 'property'), url, `${s}: og:url`);
    const title = h.match(/<title>([^<]+)<\/title>/)[1], desc = meta(h, 'description');
    assert.strictEqual(meta(h, 'og:title', 'property'), title, `${s}: og:title`);
    assert.strictEqual(meta(h, 'twitter:title'), title, `${s}: twitter:title`);
    assert.strictEqual(meta(h, 'og:description', 'property'), desc, `${s}: og:description`);
    assert.strictEqual(meta(h, 'twitter:description'), desc, `${s}: twitter:description`);
    assert.ok(desc.length >= 100 && desc.length <= 170, `${s}: description length ${desc.length}`);
    assert.ok(!titles.has(title) && !descs.has(desc) && !canon.has(c), `${s}: duplicate title/description/canonical`);
    titles.add(title); descs.add(desc); canon.add(c);
    assert.ok(/index, follow/.test(h), `${s}: robots`);
  }
});

test('Guides and playable pages have different purposes: different titles, descriptions and canonicals', () => {
  for (const s of SLUGS) {
    const g = guide(s), p = game(s);
    const gt = g.match(/<title>([^<]+)<\/title>/)[1], pt = p.match(/<title>([^<]+)<\/title>/)[1];
    assert.notStrictEqual(gt, pt, `${s}: guide and game share a title`);
    assert.notStrictEqual(meta(g, 'description'), meta(p, 'description'), `${s}: guide and game share a description`);
    assert.ok(/How to Play/i.test(gt) && !/^How to Play/i.test(pt), `${s}: guide title should be the "how to play" intent`);
    assert.strictEqual((p.match(/<link rel="canonical" href="([^"]+)"/) || [])[1], `${ORIGIN}/game/${s}`, `${s}: game canonical`);
    assert.ok(g.includes(`href="/game/${s}"`) && p.includes(`href="/play/${s}"`), `${s}: guide <-> game links`);
  }
});

test('Every guide has the new Strategy section (150+ words), and 9 have Difficulty & progression (Space Shooter has its own sector tables)', () => {
  for (const s of SLUGS) {
    const h = guide(s);
    const strat = section(h, 'strategy').replace(/<[^>]+>/g, ' ');
    assert.ok(strat.split(/\s+/).length >= 150, `${s}: strategy section too thin (${strat.split(/\s+/).length} words)`);
    assert.ok(h.includes('href="#strategy"'), `${s}: TOC entry for strategy`);
    if (s !== 'space-shooter') {
      assert.ok(section(h, 'progression').length > 300, `${s}: progression section missing`);
      assert.ok(h.includes('href="#progression"'), `${s}: TOC entry for progression`);
    }
  }
});

test('Every guide has 8+ FAQs and the FAQPage JSON-LD matches the visible FAQs exactly', () => {
  for (const s of SLUGS) {
    const h = guide(s);
    const vis = [...h.matchAll(/<div class="faq-item">\s*<h3>(.*?)<\/h3>\s*<p>(.*?)<\/p>/gs)].map(m => [m[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&'), m[2].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&')]);
    assert.ok(vis.length >= 8, `${s}: ${vis.length} FAQs`);
    const ld = JSON.parse(h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'].find(x => x['@type'] === 'FAQPage');
    assert.deepStrictEqual(ld.mainEntity.map(q => [q.name, q.acceptedAnswer.text]), vis.map(v => [v[0].replace(/&rsquo;/g, "'"), v[1].replace(/&rsquo;/g, "'")]), `${s}: FAQ JSON-LD out of sync`);
  }
});

test('No duplicated content: new strategy/progression/FAQ sentences are unique across guides', () => {
  const seen = new Map();
  for (const s of SLUGS) {
    const h = guide(s);
    const body = ['strategy', 'progression'].map(id => section(h, id)).join(' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const sent of sentences(body)) {
      assert.ok(!seen.has(sent), `"${sent.slice(0, 60)}..." appears in both ${seen.get(sent)} and ${s}`);
      seen.set(sent, s);
    }
  }
  const faqs = new Map();
  for (const s of SLUGS) for (const m of guide(s).matchAll(/<div class="faq-item">\s*<h3>(.*?)<\/h3>/g)) {
    const q = m[1].toLowerCase();
    if (/^is .* free to play\?$/.test(q) || /is my (best )?(score|progress) saved|is my best score saved/.test(q)) continue;   // intentionally shared questions
    assert.ok(!faqs.has(q) || faqs.get(q) === s, `FAQ "${q}" duplicated in ${faqs.get(q)} and ${s}`);
    faqs.set(q, s);
  }
});

test('Internal linking: strategy sections link to the guide\'s own game and to one other guide; all targets exist', () => {
  for (const s of SLUGS) {
    const strat = section(guide(s), 'strategy');
    assert.ok(strat.includes(`href="/game/${s}"`), `${s}: strategy section should link to its playable game`);
    const others = [...strat.matchAll(/href="\/play\/([^"]+)"/g)].map(m => m[1]);
    assert.ok(others.length >= 1 && others.every(o => SLUGS.includes(o) && o !== s), `${s}: link to another guide (${others})`);
    for (const m of guide(s).matchAll(/href="(\/[^"#]*)"/g)) {
      const r = m[1]; if (r === '/' || /\.(css|js|png|svg|ico|jpg|xml|txt|webmanifest)$/.test(r)) continue;
      assert.ok(fs.existsSync(path.join(ROOT, r + '.html')) || fs.existsSync(path.join(ROOT, r, 'index.html')), `${s}: broken link ${r}`);
    }
  }
});

test('Heading structure: one h1, unique element ids, every TOC anchor resolves', () => {
  for (const s of SLUGS) {
    const h = guide(s);
    assert.strictEqual((h.match(/<h1[ >]/g) || []).length, 1, `${s}: exactly one h1`);
    const ids = [...h.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
    assert.strictEqual(new Set(ids).size, ids.length, `${s}: duplicate ids ${ids.filter((x, i) => ids.indexOf(x) !== i)}`);
    for (const m of h.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(m[1]), `${s}: #${m[1]} missing`);
  }
});

test('Structured data stays honest: no ratings, reviews, counts or fake interaction stats anywhere in the guides', () => {
  for (const s of SLUGS) assert.ok(!/aggregateRating|ratingValue|ratingCount|reviewCount|"review"|interactionStatistic|userInteractionCount/i.test(guide(s)), `${s}: forbidden schema`);
});

test('Brick Breaker guide numbers match the engine (stages, brick HP, drop table, combo steps, bonus formula)', () => {
  const eng = require('../js/games/brick-breaker.js');
  const t = text(guide('brick-breaker'));
  assert.strictEqual(eng.BB_LEVELS.length, 12);
  assert.ok(/12 sectors/.test(t));
  assert.ok(/Silver takes 2 hits and gold takes 3/.test(t));
  assert.ok(/\+80 for a 2-hit brick, \+110 for a 3-hit brick/.test(t));
  assert.ok(/x2 from the 6th, x3 from the 12th, x4 from the 18th and x5 from the 24th/.test(t));
  const src = read('js/games/brick-breaker.js');
  assert.ok(/BB_COMBO_STEP = 6/.test(src) && /BB_COMBO_MAX_MULT = 5/.test(src) && /BB_COMBO_WINDOW = 140/.test(src));
  assert.ok(/300 \+ this\.level \* 100 \+ this\.lives \* 150 \+ \(flawless \? 500 : 0\)/.test(src) && /300 \+ 100 x the sector number \+ 150 for each life left/.test(t) && /\+500 more/.test(t));
  const wide = src.match(/BB_PADDLE_BASE = (\d+)/)[1], wide2 = src.match(/BB_PADDLE_WIDE = (\d+)/)[1];
  assert.ok(new RegExp(`from ${wide} to ${wide2} pixels`).test(t), 'paddle widths');
  assert.ok(/wide: 720, slow: 480, boost: 720, laser: 480/.test(src) && /12 seconds/.test(t) && /8 seconds/.test(t));
  // the sector table is generated from engine data: every row must match
  eng.BB_LEVELS.forEach((l, i) => {
    const d = eng.bbDescribeLevel(i);
    const row = guide('brick-breaker').match(new RegExp(`<tr><td>${i + 1}</td><td>${l.name}</td><td>\\d+%</td><td>${d.breakable}</td><td>${d.hitPoints}</td>`));
    assert.ok(row, `sector ${i + 1} row in the guide table does not match the engine`);
  });
});

test('Sitemap lists every guide and game page once; robots.txt points to the sitemap and does not block them', () => {
  const sm = read('sitemap.xml'), robots = read('robots.txt');
  for (const s of SLUGS) for (const dir of ['play', 'game']) assert.strictEqual(sm.split(`<loc>${ORIGIN}/${dir}/${s}</loc>`).length - 1, 1, `${dir}/${s} in sitemap`);
  assert.ok(/Sitemap:\s*https:\/\/mini-game-arcade-zaim\.vercel\.app\/sitemap\.xml/i.test(robots), 'robots sitemap line');
  assert.ok(!/Disallow:\s*\/(play|game)/i.test(robots), 'robots must not block guides or games');
});

test('Integrations untouched: Analytics ID, Formspree endpoint, favicon links and consent-gated GA', () => {
  const idx = read('index.html'), contact = read('contact.html');
  assert.ok(read('js/site-shell.js').includes('G-LJY94260LN') || idx.includes('G-LJY94260LN'), 'GA id present');
  assert.ok(contact.includes('https://formspree.io/f/xaeepjol'), 'Formspree endpoint');
  for (const f of ['index.html', 'contact.html', 'play/brick-breaker.html', 'game/brick-breaker.html']) assert.ok(/rel="icon"/.test(read(f)) && /apple-touch-icon/.test(read(f)), `${f}: favicon links`);
  for (const s of SLUGS) assert.ok(!/googletagmanager\.com\/gtag\/js/.test(guide(s)), `${s}: GA must stay consent-gated (not hard-coded in the page)`);
});

console.log(`\nResults: ${passed}/${total} tests passed.`);
if (passed !== total) process.exitCode = 1;
