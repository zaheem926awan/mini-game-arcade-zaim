# CHANGE-REPORT: Brick Breaker, motion system, guide upgrade

Branch: `feature/premium-brick-breaker-animations-seo` (2 commits on top of the imported baseline). Not merged, not deployed.

> The uploaded zip contained no `.git` folder, so I created a local repository from the zip as `baseline import`, then committed the work on the feature branch. To get this into `zaheem926awan/mini-game-arcade-zaim`, apply `neo-arcade-vault-upgrade.patch` on a branch cut from `main` (see "How to apply").

## 1. What I inspected first

- Playable pages are `game/*.html`, **generated** by `scripts/build-game-pages.js`; guides are `play/*.html`, **hand-authored**. The portal (`index.html` + `js/arcade.js`) mounts the same engines through hash routes.
- Brick Breaker contract pinned by existing tests: `#bricks-*` ids, 520 px logical width, `paddleX` / `paddleWidth`, `PLAYING` / `PAUSED`, `destroy()` before `init()`, fake DOM without `devicePixelRatio`, fullscreen pointer mapping, `localStorage` key `arcade_bricks_highscore`.
- Baseline: all 11 existing suites passed before any change.
- Reference HTML (electrician site): studied for technique only. Nothing of its branding, copy, layout or colours was used.

## 2. Change 1: Brick Breaker (`js/games/brick-breaker.js`, `css/brick-breaker.css`)

Rewritten in place; same file, same class, same public contract.

**Visuals.** Bricks are 3D-styled (bevels, gloss, specular dot, cast shadow, rivets, cracks) and cached as sprites. The ball is a glowing energy orb with a trail and a light pool on nearby bricks. The paddle is a futuristic capsule with a neon strip, thruster glow and laser cannons. The backdrop has a themed gradient, nebula glow, perspective grid, parallax stars and a vignette. Effects include debris shards, sparks, shockwave rings, lightning arcs, screen shake and flash. The HUD shows score, best, lives (pips), stage and combo (with a decay bar). Start, pause, sector-clear, game-over and victory screens each have their own copy and stats.

**Gameplay.**
- 12 sectors with unique layouts, rising ball speed (100% to 152% of sector 1) and rising total hits (36 to 140).
- Six brick types: normal, armored (2 or 3 hits, crack states), explosive (8-neighbour blast, chains), bonus (guaranteed capsule), chain (lightning to 3 nearby bricks), unbreakable wall.
- Six capsules: multi-ball (cap 6), wide paddle, slow motion, score x2, laser paddle, extra life (cap 5).
- Combo multiplier x1 to x5 (6 hits per tier, 2.3 s window) stacking with score x2.
- Sector-clear bonus plus a flawless bonus, and a smooth drop-in transition between sectors.

**Bugs fixed vs the old engine.** Sub-stepped circle-vs-rect collision (no tunnelling), game-clock timers (power-ups used `setTimeout` and kept running while paused), and slow motion that no longer permanently rewrites ball speed. It also auto-pauses when the tab is hidden, never queues two animation frames, and renders sharply on retina screens.

**Kept.** Keyboard, mouse and touch controls (plus tap and drag on the board); localStorage best score (same key; saved at run end, sector clear and restart, only if higher); all sound hooks (`playHit`, `playBombExplosion`, `playPowerup`, `playLaser`, `playCombo`, `playLose`, `playWin`, `playClick`), each guarded so audio can never break play. No other game engine was modified.

## 3. Change 2: motion system (`css/motion.css`, `js/motion.js`, no dependencies)

Techniques adapted from the reference, rebuilt as one coherent system: scroll reveals (IntersectionObserver, staggered), word-by-word blur-rise headlines (page `h1`, section headings, portal hero titles, replayed when the carousel changes slide), hero sequence, ambient embers (hero and footer only, visible-only, paused when the tab is hidden), button ripple, magnetic CTAs (pointer devices only), card lift and art sheen, nav underline, scroll progress bar, hero pointer depth and scroll parallax, footer power-on.

Design rules honoured:
- Only `transform`, `opacity` and `filter` animate (a test enforces no layout properties in keyframes). Measured CLS is 0.
- Content already on screen is never hidden and re-shown. With no JS, or under `prefers-reduced-motion`, nothing is hidden or moved (tested).
- Phones get shorter transitions, fewer embers at 30 fps, and no pointer effects.
- Embers are disabled on devices reporting 2 or fewer cores or 2 GB or less memory. They never run over a game board.
- `motion.js` is first-party and sets no cookies. It loads before `arcade.js`, so "arcade.js last" still holds.

## 4. Change 3: guides (`play/*.html`)

All 10 guides were audited and kept their existing verified content.
- **New sections** in every guide: *Strategy for higher scores*. In 9 guides, *Difficulty and progression* too; Space Shooter already has sector tables. Each is specific to its game, and I checked every number against the engine source (e.g. Fruit Slice bomb odds per level, Snake speed ramp table, Runner speed and spacing, 2048 move-count arithmetic, Block Puzzle speed table).
- **Brick Breaker guide** fully rewritten from the new engine, with the sector table generated from engine data and a test that fails if the guide and engine disagree.
- **FAQs**: every guide now has 8 or more game-specific FAQs. The audit found pre-existing duplicated questions across guides (phone, keyboard, best score, progress saved), which are now worded per game.
- **Structured data**: FAQPage JSON-LD is regenerated from the visible FAQs and tested for exact parity. No ratings, reviews or interaction counts were added (tested).
- **Verified, unchanged**: canonicals, titles, meta descriptions, OG/Twitter metadata, sitemap, robots.txt, GA `G-LJY94260LN`, Formspree, AdSense gating, favicons. The only metadata edited is the Brick Breaker description (guide and playable page), because the old text said "three stages".
- **Guide and game relationship**: tests confirm different titles, descriptions and canonicals, and links both ways.

## 5. Files

**Added (19):** `css/brick-breaker.css`, `css/motion.css`, `js/motion.js`, `tests/brick-breaker.test.js`, `tests/brick-breaker-browser.test.js`, `tests/guides-seo.test.js`, `tests/motion.test.js`, `change-report-assets/*.png` (11 screenshots), `CHANGE-REPORT.md`.

**Modified (33):** `js/games/brick-breaker.js` (rewritten), `js/arcade.js` (catalog description), `scripts/build-game-pages.js` (Brick Breaker content, extra CSS hook, motion links), `game/*.html` (10, regenerated), `play/*.html` (10), `index.html`, `games.html`, `about.html`, `contact.html`, `404.html`, `privacy-policy.html`, `terms.html` (motion links and Brick Breaker copy), `package.json`, `README.md`, `tests/site-structure.test.js`.

**Existing test assertions I changed (4), and why:**
1. `maxLevels = 3` regex: the game now has 12 sectors, so it asserts 12 sectors in the engine and the guide.
2. Guide-page script list `['site-shell.js']` now also allows first-party `motion.js` (the test's intent is to keep third-party scripts out before consent).
3. Sector counter regex: counts only sector entries, not colour themes.
4. The guide "lives" check no longer needs the word "Three" and accepts "three lives" or "3 lives".

## 6. Test results (all actually run, `npm test`, exit code 0, 0 failures)

| Suite | Result |
|---|---|
| favicon, game, render, arcade-games, gameplay-regression (existing) | 11, 24, 46, 68 pass (see log order) |
| site-structure (existing, 4 assertions updated) | 89/89 |
| space-shooter, display-system, browser-regression, snake-frontier(+browser) (existing) | 42, 45, 38, 31 pass |
| `brick-breaker.test.js` (new, engine) | 40/40 |
| `brick-breaker-browser.test.js` (new, Chromium) | 9/9 |
| `guides-seo.test.js` (new) | 11/11 |
| `motion.test.js` (new, static + Chromium) | 17/17 |

Total: 471 checks, 0 failures. Browser suites ran in Chromium and skip cleanly where Playwright is absent, like the repo's other browser suites.

Covered: Brick Breaker start/pause/resume/restart (and single-loop check), keyboard, mouse and touch, level progression, every power-up, game over and victory, localStorage high score (including blocked storage), all 10 guides, canonical and metadata parity, desktop and 375 px layouts, console and page errors on 9 pages, and the other games still mounting.

## 7. Not verified, and known limits

- **Browsers/devices:** only Chromium (desktop and an emulated phone). Not tested in Safari, Firefox or on physical phones. Touch was tested via real touch events in emulation.
- **Sound** was not listened to; tests confirm the correct existing hooks are called.
- **Balance** is reasoned from numbers and simulated in tests, not playtested by people. Sectors 6 and 7 deliberately have fewer bricks (walls make them harder to reach), so "hits needed" is not strictly rising. Tune `speed` and `map` in `BB_LEVELS` if playtesting disagrees.
- **Performance** was not profiled on low-end hardware. Mitigations: sprite caching, particle caps (260, 140 on phones, 60 with reduced motion), and the embers guard. No Lighthouse run.
- **One browser test is soft:** the portal carousel headline replay only asserts the active title is split after a tab click, which is best-effort.
- **Pre-existing, not changed:** Endless Runner movement is per frame (not time-based), so very high refresh rates run it faster.
- **Not touched or checked live:** production Vercel, Search Console, AdSense and GA behaviour (nothing in those integrations was edited). Sitemap `lastmod` values were not changed.
- **Guides:** new claims were checked against engine source by me; there is no automated check for most of the non-Brick-Breaker numbers beyond what the existing tests pin.

## 8. Screenshots (`change-report-assets/`)

`01-start`, `02-paused`, `03-powerups-stage7`, `04-stage-clear`, `05-game-over`, `07-victory`, `06-mobile` (375 px), `guide-hero`, `guide-features`, `guide-progression`, `home-hero-entrance`.

## 9. How to apply

```
git checkout -b feature/premium-brick-breaker-animations-seo main
git apply neo-arcade-vault-upgrade.patch      # or copy the project folder
npm test
```
Vercel needs no config changes. `node scripts/build-game-pages.js` regenerates `game/*.html` (already done and committed).
