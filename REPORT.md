# Neo Arcade Vault: final verification report

## Changed files
Modified:
- css/arcade.css: Whack-a-Mole visuals and HUD
- css/block-puzzle.css: centre-column colour fix
- css/memory-match.css: card overflow fix
- js/audio.js: new synthesized sounds (playArcade)
- js/fruit.js: fruit sprites, cut faces, splatter, lighting, blade effects
- js/game.js: slow motion, crossfire launches, new sound calls, particle limit
- js/games/whack-a-mole.js: SVG moles, effects, pacing, hit registration
- js/games/block-classic.js: line-clear crash fix (new in this pass)

Added: tests/upgrade.test.js, tests/classic-clear.test.js, REPORT.md (not in the patch). No image assets; all art is procedural Canvas or inline SVG/CSS and is stylised, not photorealistic.

## Fixed in this pass
1. Classic Drop threw `playScore is not a function` when clearing a line (also in the original project).
2. Whack-a-Mole taps could miss during the new pop-up animation (introduced by this update). The whole hole now registers hits.

## Automated tests (original vs updated)
`npm test` does not pass on either.

| Suite | Original | Updated |
|---|---|---|
| arcade-games | 20/24 | 20/24 |
| gameplay-regression | 29/46 | 29/46 |
| site-structure | 65/68 | 65/68 |
| browser-regression | 37/42 (stopped by timeout) | 37/42 (stopped by timeout) |
| display-system | 45/45 | 45/45 |
| motion | 17/17 | 17/17 |

- game, render, favicon, space-shooter, snake-frontier, brick-breaker, guides-seo, endless-runner pass.
- puzzle-games.logic and puzzle-games.browser are listed in package.json but the files do not exist, on both.
- snake-frontier-browser hit the time limit on both; one performance check varied between runs.
- No new failures were found. The two added tests pass; neither is wired into npm test.

## Browser play (headless Chromium)
- Memory Match: complete games won on desktop (24 cards), tablet (16) and mobile (12); best saved. Layout had no card outside the board at all three sizes and viewports (earlier pass, CSS unchanged).
- BlockForge: 11 placements on desktop and 15 on mobile through the drag handlers with scripted pointer events, each run including a line clear; 0 unpainted filled cells. One real touch drag placed a piece. Pause/resume and best score after reload worked.
- Classic Drop: pieces moved and dropped on desktop and mobile; line clearing and surviving colours verified in tests/classic-clear.test.js, not by playing a line clear in the browser.
- Fruit Slice: desktop mouse round ran to the timer; mobile touch round ended at about 50s. Golden hits, bomb penalty (-10, one life lost, time reduced), pause (timer held), restart and saved best worked.
- Whack-a-Mole: full rounds with mouse and with touch taps; all nine holes, golden hits, pause, restart and saved best worked. Bomb: 55 to 40, combo reset.
- No page errors in the final runs apart from the Classic Drop one that was then fixed.

## Limitations
- Sounds were confirmed to trigger, not listened to.
- About 60 fps in headless Chromium after restart in Fruit Slice; no real phone or low-end device was measured. Whack-a-Mole frame rate was not measured.
- No real iOS or Android hardware.
- A mole already up can still disappear while paused (the hide timer keeps running; this logic predates the update).
- Classic Drop game-over and its saved best were not verified.
- The arcade setting is lighting and rims, not a detailed underground scene.
