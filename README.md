# ⚡ Neo Arcade Vault — 10 Playable Arcade Mini-Games

A complete, high-energy arcade gaming website featuring **10 genuinely playable mini-games** built with pure vanilla **HTML5**, **CSS3**, **JavaScript (ES6+)**, and the **Web Audio API**.

Zero frameworks, zero external image assets, zero build step overheads. Instant 60 FPS gameplay on desktop and mobile.

---

## 🕹️ The 10 Playable Games

| # | Game | Category | Core Mechanics | Controls |
|---|---|---|---|---|
| 1 | **🍉 Fruit Slice** | Action / Arcade | 60-second fruit slicing frenzy, split halves with physics, combo bonuses, and hazard bombs. | Mouse drag / Touch swipe |
| 2 | **🐍 Neon Snake** | Arcade / Retro | Snake: Neon Frontier. Four modes (Classic, Survival, Time Attack, Challenge), four arenas, Energy Shift ability, combo scoring, ranks, skins and achievements. | Arrow Keys / WASD / D-Pad / Swipe |
| 3 | **🧱 Brick Breaker** | Arcade / Action | 12 sectors of normal, armored, explosive, bonus, chain and unbreakable bricks, six power-up capsules (Multi-ball, Wide paddle, Slow motion, Score x2, Laser, Extra life), combo multiplier up to x5. | Mouse / Touch drag / Left & Right arrows |
| 4 | **🚀 Space Shooter** | Action / Retro | Parallax starfield, player starfighter, alien drones, laser cruisers, asteroids, shields, smart bomb. | Arrow Keys / Mouse / Drag + Space to fire |
| 5 | **🔢 2048 Puzzle** | Puzzle / Strategy | 4x4 sliding number puzzle, tile merges, animated neon palette, Undo move, victory at 2048. | Arrow Keys / WASD / Swipe / D-Pad |
| 6 | **✕◯ Tic-Tac-Toe** | Strategy / Classic | Unbeatable Minimax AI, 3 difficulty levels (Easy, Medium, Hard), 2-Player local pass-and-play. | Click / Tap grid cells |
| 7 | **🃏 Memory Match** | Casual / Puzzle | 4x4 card grid, 8 distinct arcade relic pairs, 3D card flip animations, timer, move counter, 3-star rating. | Click / Tap cards |
| 8 | **🏃 Endless Runner** | Action / Platformer | Cyberpunk skyline runner, jump, double-jump, slide/duck under lasers, collect energy crystals. | Space / W to Jump, S to Slide |
| 9 | **🟦 Block Puzzle** | Puzzle / Classic | 10x20 falling tetrominoes, ghost landing projection, next piece preview, hold piece slot, hard drop. | Arrow Keys, Space (Hard Drop), C (Hold) |
| 10 | **🔨 Whack-a-Mole** | Casual / Reflex | 3x3 cyber vault holes, normal & golden moles, skull bomb hazards, combo multipliers, 30s timer. | Click / Tap moles before they submerge |

---

## ✨ Arcade Portal Features

- **Marquee Vault Design System**: Warm-black play areas, bone-paper reading areas and a single signal-lime accent, with a per-game marquee colour pair and the Big Shoulders / Instrument Sans / JetBrains Mono type set. See [Design system ("Marquee Vault")](#design-system-marquee-vault) below.
- **Dynamic Hash Routing**: Single Page Application (SPA) routing (`#/`, `#/game/<id>`, `#/category/<cat>`, `#/favorites`) with full browser history support.
- **Hero Featured Showcase**: High-impact banner featuring a highlighted game with quick launch and your own best score.
- **Instant Search & Category Filters**: Real-time filtering across titles, descriptions, categories (Action, Arcade, Puzzle, Strategy, Casual), and tags.
- **Favorites & Recently Played**: Persisted in `localStorage` across visits.
- **Unified Game Viewport**: Dedicated game view with breadcrumb navigation (`← Back to Arcade`), fullscreen mode, sound toggle, and instructions guide.
- **Mobile-First Touch Controls**: Built-in responsive virtual D-pads, jump/slide buttons, touch paddle bars, and swipe gestures.
- **Web Audio API Synthesizer**: 100% procedurally synthesized audio effects for every game with zero external sound files.

---

## 🚀 Quick Start: Running Locally

Because this project is built entirely with vanilla static web technologies, no build step or package installations are required.

> **Note:** the site uses clean URLs (`/about`, `/contact`, ...) and root-relative asset paths. Use **Method 2 (`npm start` / `npx serve`)** or `npx vercel dev` for local testing so these resolve correctly. A plain `python -m http.server` or opening `index.html` directly will not resolve `/about` etc.

### Method 1: Using Python (Built-in)

```bash
# In D:\mini-game-arcade
python -m http.server 8000
```
Open your browser at: **[http://localhost:8000](http://localhost:8000)**

---

### Method 2: Using Node.js / npx serve

```bash
# In D:\mini-game-arcade
npm start
# OR
npx serve .
```

---

### Method 3: Direct File Launch

Double-click `index.html` or run:
```powershell
Start-Process "index.html"
```

---

## 🧪 Automated Testing

The project includes four automated test suites covering physics, math, AI Minimax, rules, rendering, and DOM integrity:

```bash
npm test
```

### What `npm test` Runs:
1. `tests/game.test.js`: Original Fruit Slice test suite (collision math, entity physics, particles, combos, DOM element verification).
2. `tests/render.test.js`: Procedural canvas 2D rendering execution suite for all fruit, bomb, and blade drawing routines.
3. `tests/arcade-games.test.js`: Comprehensive test suite for all 10 arcade games:
   - Catalog integrity (10 games, metadata, unique IDs).
   - Neon Snake motion, food collision, and growth.
   - Brick Breaker construction (the full engine tests live in `tests/brick-breaker.test.js`).
   - Space Shooter laser firing, enemy damage, and shield depletion.
   - 2048 Puzzle tile sliding, merging, and game-over detection.
   - Tic-Tac-Toe Minimax AI winning & blocking evaluations.
   - Memory Match deck generation and pair verification.
   - Endless Runner jumping, double-jumping, and slide ducking.
   - Block Puzzle tetromino definitions, collision, and line clears.
   - Whack-a-Mole scoring, combo multipliers, and bomb penalties.
   - Arcade Portal search filtering and favorites persistence.

4. `tests/site-structure.test.js`: Pages exist, unique titles/descriptions, one `<h1>` per page, canonical + Open Graph tags, shared nav/footer, working internal links and anchors, contact form fields and Formspree endpoint, privacy-policy storage-key audit, legal-page consistency (no leftover placeholders, no premature advertising or consent claims, no open-source licence claims), and sitemap/robots. It also validates the 10 `/play/` guide pages: unique metadata, canonical/Open Graph URLs, Play Now links to the direct `/game/` pages, JSON-LD consistency, no ads/ratings/play-count claims, no embedded games, `games.html` guide links, sitemap entries, and key facts checked against the engine source. It also validates the 10 `/game/` pages (see below).

5. `tests/gameplay-regression.test.js`: Zero-dependency regression tests for the gameplay fixes: Resume continues a paused run instead of restarting it (6 pausable games), `P` / `Esc` pause consistently everywhere (including Whack-a-Mole) and ignore key auto-repeat, Tic-Tac-Toe never highlights a winning line before somebody has won, and a pending computer move is cancelled when the round is reset, the mode or difficulty changes, or the game is closed.
6. `tests/browser-regression.test.js`: Real-Chromium tests of the same fixes plus every `/game/<slug>` URL (direct visit, refresh, no console errors) and the old hash routes. Playwright is **not** a project dependency, so this file prints `SKIP` and passes when it is not installed. To run it: `npm i -D playwright && npx playwright install chromium && npm test`.
7. `tests/brick-breaker.test.js`: 40 zero-dependency engine tests for the premium Brick Breaker (12 sector maps and difficulty ramp, every brick type, explosions and chains, combo/multiplier maths, all six capsules, stage clear / victory / game over, high-score storage, single-loop pause/resume/restart, keyboard/mouse/touch input).
8. `tests/brick-breaker-browser.test.js`: real-Chromium Brick Breaker tests (direct page and portal route, pause/resume/restart, mouse/keyboard/touch, stage progression, capsules, game over/victory, reload persistence, mobile layout). `BB_SHOTS=/dir` also writes screenshots.
9. `tests/guides-seo.test.js`: guide quality and SEO (metadata, canonicals, OG/Twitter parity, FAQ JSON-LD parity, no duplicated sentences between guides, internal links, heading ids, honest structured data, Brick Breaker guide numbers vs the engine, sitemap/robots).
10. `tests/motion.test.js`: motion system contract plus real-browser checks (scroll reveal, headline split, reduced motion, no-JS, CLS, mobile overflow, console errors).

---

## 🌐 Deploying to Vercel & the Web

### Deploying to Vercel (Configured via `vercel.json`):

1. **Vercel CLI**:
   ```bash
   npx vercel
   ```
2. **Vercel Dashboard**:
   - Push this repository to GitHub, GitLab, or Bitbucket.
   - Import the repository in the Vercel dashboard.
   - Framework Preset: **Other** (Static Site).
   - Build Command: *(None)*.
   - Output Directory: *(Root `.`)*.
   - Click **Deploy**.

### Deploying to GitHub Pages:
1. Push repository to GitHub.
2. Go to **Repository Settings > Pages**.
3. Source: `Deploy from a branch` -> `main` / `root`.
4. Your arcade site will be live immediately.

---

## 📁 Project Architecture

```
mini-game-arcade/
├── index.html                     # Arcade hub (JS-rendered) + SEO tags + no-JS fallback
├── games.html                     # Crawlable list of all 10 games (Play + Guide & Rules links)
├── about.html                     # About Us
├── contact.html                   # Contact form (static-hosting friendly)
├── privacy-policy.html            # Privacy Policy
├── terms.html                     # Terms & Conditions
├── 404.html                       # Custom not-found page
├── robots.txt                     # Crawler rules + sitemap location
├── sitemap.xml                    # Sitemap of the 16 indexable pages (6 site pages + 10 game guides)
├── vercel.json                    # Clean URLs + security headers
├── package.json                   # npm test / npm start / npm run set-domain
├── README.md
├── play/                          # 10 SEO game guide pages (static HTML, one per game)
├── game/                          # 10 playable game pages (generated by scripts/build-game-pages.js)
│   ├── fruit-slice.html           # /play/fruit-slice
│   ├── neon-snake.html            # /play/neon-snake
│   ├── brick-breaker.html         # /play/brick-breaker
│   ├── space-shooter.html         # /play/space-shooter
│   ├── 2048-puzzle.html           # /play/2048-puzzle
│   ├── tic-tac-toe.html           # /play/tic-tac-toe
│   ├── memory-match.html          # /play/memory-match
│   ├── endless-runner.html        # /play/endless-runner
│   ├── block-puzzle.html          # /play/block-puzzle
│   └── whack-a-mole.html          # /play/whack-a-mole
├── css/
│   ├── style.css                  # Base arcade styles & Fruit Slice graphics
│   ├── arcade.css                 # Arcade portal, hero, catalog, game viewports
│   ├── pages.css                  # Content pages, shared nav/footer, forms, responsive rules
│   ├── tokens.css                 # Marquee Vault design tokens (colours, type, spacing, icons)
│   └── vault.css                  # Marquee Vault components, loaded after the three files above
├── js/
│   ├── site-shell.js              # Shared nav + footer markup used by the portal
│   ├── contact.js                 # Contact form submit handler (fetch to form service)
│   ├── audio.js                   # Web Audio API sound synthesizer
│   ├── fruit.js                   # Fruit Slice procedural canvas entities
│   ├── game.js                    # Fruit Slice arcade engine
│   ├── arcade.js                  # Arcade portal: router, catalog, favorites, UI
│   └── games/                     # The other 9 game engines (unchanged)
├── scripts/
│   └── set-domain.js              # Sets or changes the site domain everywhere (--from, --dry-run)
└── tests/
    ├── game.test.js               # Fruit Slice unit & integration tests
    ├── render.test.js             # Procedural canvas rendering tests
    ├── arcade-games.test.js       # Test suite for all 10 games & portal
    └── site-structure.test.js     # Pages, SEO tags, links, nav/footer, storage-key audit
```

---

## 📖 Game Guide Pages (`/play/`)

Each of the 10 games has a static, crawlable **Guide & Rules** page. The pages explain the rules, controls, scoring, special features, beginner tips and FAQs, using the real behaviour of the game engines. They do **not** contain the game itself: the **Play … now** button opens the game's own page (`/game/<slug>`, see below).

| Guide page | Play Now link |
|---|---|
| `/play/fruit-slice` | `/game/fruit-slice` |
| `/play/neon-snake` | `/game/neon-snake` |
| `/play/brick-breaker` | `/game/brick-breaker` |
| `/play/space-shooter` | `/game/space-shooter` |
| `/play/2048-puzzle` | `/game/2048-puzzle` |
| `/play/tic-tac-toe` | `/game/tic-tac-toe` |
| `/play/memory-match` | `/game/memory-match` |
| `/play/endless-runner` | `/game/endless-runner` |
| `/play/block-puzzle` | `/game/block-puzzle` |
| `/play/whack-a-mole` | `/game/whack-a-mole` |

**How they work**
- Files live in `play/<slug>.html` and are served at `/play/<slug>` through the existing `cleanUrls` setting in `vercel.json` (no rewrite rule is needed).
- They reuse the shared header, footer and the classes already in `css/pages.css` (`page-hero`, `toc`, `table-scroll`, `card-grid`, `info-card`, `faq-item`). Asset paths are absolute (`/css/...`) because the pages sit one folder deep.
- Each page has a unique title, meta description, canonical URL, Open Graph and Twitter tags, and JSON-LD (`VideoGame`, `BreadcrumbList`, `FAQPage`). There are no ratings, review counts, play counts or advertising scripts.
- `games.html` keeps its instant **Play** buttons and adds a **Guide & Rules** link to each card. `sitemap.xml` lists all 10 pages.

**Keeping the guides accurate.** The guide text was written from the game source code. If you change a control, a scoring rule, a timer or a lives count in `js/game.js` or `js/games/*.js`, update the matching guide in `play/`. `npm test` checks the main numbers (board sizes, timers, lives, shield, AI chance) against the engine source and will fail if they drift.

**Fixed gameplay notes.** Earlier versions of the guides warned that the on-screen Resume button restarted the round, that Whack-a-Mole had no pause key and that Tic-Tac-Toe could glow before a win. All three bugs are fixed (and covered by `tests/gameplay-regression.test.js`), and those notes were removed or rewritten.

**Changing the domain.** `npm run set-domain` only rewrites files in the project root, so it does not update `play/*.html`. After changing the domain, also replace the old origin in `play/*.html` (canonical, `og:url` and JSON-LD), then run `npm run build-game-pages` to regenerate `game/*.html` (it reads the domain from `index.html`) and update the `/game/` URLs in `sitemap.xml`. `npm test` fails if the guide pages and the rest of the site use different domains.

---

## 🎮 Direct Game Pages (`/game/`)

Every game has its own playable URL, so it can be linked, bookmarked, refreshed and indexed on its own.

| Playable page | Guide page | Hash route (still works) |
|---|---|---|
| `/game/fruit-slice` | `/play/fruit-slice` | `/#/game/fruit-slice` |
| `/game/neon-snake` | `/play/neon-snake` | `/#/game/snake` |
| `/game/brick-breaker` | `/play/brick-breaker` | `/#/game/brick-breaker` |
| `/game/space-shooter` | `/play/space-shooter` | `/#/game/space-shooter` |
| `/game/2048-puzzle` | `/play/2048-puzzle` | `/#/game/puzzle-2048` |
| `/game/tic-tac-toe` | `/play/tic-tac-toe` | `/#/game/tic-tac-toe` |
| `/game/memory-match` | `/play/memory-match` | `/#/game/memory-match` |
| `/game/endless-runner` | `/play/endless-runner` | `/#/game/endless-runner` |
| `/game/block-puzzle` | `/play/block-puzzle` | `/#/game/block-puzzle` |
| `/game/whack-a-mole` | `/play/whack-a-mole` | `/#/game/whack-a-mole` |

**How they work**
- Each page is static HTML in `game/<slug>.html`, served at `/game/<slug>` by the existing `cleanUrls` setting (no rewrite rule needed). `<body data-game-page="<id>">` tells `js/arcade.js` which game to mount (`ArcadePortal.initGamePage`), so a refresh or a direct visit always loads the right game and never depends on `#` routing.
- Each page loads only its own game script (plus `audio.js`, `site-shell.js`, `arcade.js`), has a unique title, meta description, canonical URL, Open Graph/Twitter tags and JSON-LD (`VideoGame`, `BreadcrumbList`), and contains written content: an introduction, quick facts, a controls table, three tips, a link to the detailed guide and three related games.
- The files are **generated**: edit the `GAMES` table in `scripts/build-game-pages.js` and run `npm run build-game-pages`. `npm test` fails if a generated file is stale.
- SEO fields per game in the `GAMES` table: `seoTitle` (the part before ` | Neo Arcade Vault`, keep the whole title at 65 characters or fewer), `metaDesc` (150 to 160 characters), `quickStart` (30 to 70 words, facts only, unique per game), `deviceNote` and `closing`. The related games on each page come from the hand-picked `RELATED` map in the same file; keep it so that every game receives exactly 3 inbound links. `tests/site-structure.test.js` ("SEO:" tests) enforces all of this.
- The old hash routes (`/#/game/<id>`, `/#/category/<cat>`, `/#/favorites`) are unchanged. The in-portal game view has an "Open on its own page" link.
- `games.html`, `about.html`, the homepage's static section and every guide link to the `/game/` pages, and `sitemap.xml` lists all 10.

---

## 🧾 Site Pages & AdSense Checklist

The About, Contact, Privacy Policy and Terms pages are complete and contain no placeholders. `npm test` fails if a `PLACEHOLDER:` marker, the placeholder domain or the placeholder form ID ever reappears.

**Current status (keep these statements true):**
- **Analytics:** Google Analytics 4 (measurement ID `G-LJY94260LN`) is installed on all 27 pages (the 7 root pages, the 10 game pages and the 10 guide pages). The Privacy Policy describes it in its Google Analytics section.
- **Advertising:** a Google AdSense application has been submitted and the review is still in progress. Ads are **not yet approved and none are displayed**. The AdSense loader script (publisher `ca-pub-8741071461836921`) is included in `index.html` only, and `ads.txt` lists the same publisher, but no ad units are placed on any page and no consent-management tool is installed. The Privacy Policy, Terms and About page say that advertising is not running yet.
- **Other third parties:** contact form messages are processed by Formspree, hosting is on Vercel, and fonts load from Google Fonts. All of this is disclosed in the Privacy Policy.

**Before enabling Google AdSense (that is, before any ads are displayed once Google approves the site), you must:**
1. Set up a consent solution (for example Google's Privacy & messaging) for visitors in the EEA, UK and Switzerland, and test it.
2. Update `privacy-policy.html` §3, §5, §6 and §8, `terms.html` §6 and `about.html` ("Funding and advertising") so they describe what is really running, including how visitors can change their choices. Do **not** mention a consent link until it exists.
3. Update the "Last updated" date on the Privacy Policy and Terms.
4. Place the ad units on the pages where ads are allowed. The AdSense loader is currently only in `index.html`, and `ads.txt` is already in place; keep it matching the publisher ID shown in your AdSense account.
5. Re-run `npm test` and review the "Code sets no cookies" and storage-key tests, which describe the site's own code and will need a conscious update once ad units or a consent tool are added.

**Domain:** `npm run set-domain -- https://new-domain --from https://old-domain` updates canonical links, Open Graph URLs, JSON-LD, the sitemap, robots.txt and the host named in the Privacy Policy.

**Contact form:** it posts to the Formspree endpoint in the `action` attribute of `contact.html`. Send a real test message after any change and confirm it arrives.

Have the Privacy Policy and Terms reviewed by a qualified professional for your jurisdiction. Nothing in this repository is legal advice or a guarantee of AdSense approval.

---

## 📄 License & Ownership

**All Rights Reserved.** No open-source licence is granted for this project. You may not copy, redistribute or reuse the code, design or content without permission, except where the law allows it.

- Parts of this project, including some code and content, were created with the assistance of AI tools. No claim is made to material that cannot be protected under applicable law.
- Third-party components remain under their own licences and are not owned by Neo Arcade Vault:
  - **Big Shoulders** font - SIL Open Font License 1.1, (c) 2019 The Big Shoulders Project Authors (loaded from Google Fonts).
  - **Instrument Sans** font - SIL Open Font License 1.1, (c) 2022 The Instrument Sans Project Authors (loaded from Google Fonts).
  - **JetBrains Mono** font - SIL Open Font License 1.1, (c) 2020 The JetBrains Mono Project Authors (loaded from Google Fonts).
- No third-party JavaScript libraries are used.

## Design system ("Marquee Vault")

The visual identity lives in two stylesheets loaded **after** the legacy `style.css`, `arcade.css` and `pages.css` on every page:

- `css/tokens.css` - the single source of truth: colours (warm black `--ink-*`, bone paper `--bone*`, signal lime `--signal`), type (`--f-display` Big Shoulders, `--f-body` Instrument Sans, `--f-mono` JetBrains Mono), radii, spacing and the CSS-mask icons. It also remaps the legacy variable names so older rules inherit the new palette and fonts.
- `css/vault.css` - the components: header, footer, hero, game cards, the cabinet "stage" for game pages, the bone "paper" sections, content pages and responsive rules.

Conventions:

- Warm black is for play areas; bone paper is for reading areas. Dark and paper meet at a "ticket-tear" edge.
- Every game owns a marquee colour pair (`--m1`, `--m2`), taken from its existing `gradient` in `js/arcade.js`. Game pages set it inline on `#portal-app`; the in-page game view sets it on `#game-portal-view`.
- Game HUD labels use `<span class="lbl">`; the start-screen kicker comes from the `--kicker` custom property.
- Generated pages (`game/*.html`) come from `npm run build-game-pages` (`scripts/build-game-pages.js`). Edit the generator, not the output.
- Motion: `css/motion.css` + `js/motion.js` (no dependencies) add scroll reveals, word-by-word headlines, ambient embers in heroes/footer, button ripple and magnet, card hover, a scroll progress bar and a footer power-on. Only transform/opacity are animated, content is never hidden without JS or under `prefers-reduced-motion`, and phones get a lighter version.
- Brick Breaker has its own scoped stylesheet, `css/brick-breaker.css` (every rule is under `.bricks-arcade`).


## Display system (Fit screen and Fullscreen)

Every game is wrapped by `js/game-display.js`, loaded before `js/arcade.js` on the game pages and the homepage. It adds the Fit screen and Fullscreen buttons, uses the real Fullscreen API where it exists (and a clearly labelled full-window fallback where it does not, e.g. iPhone Safari), and scales each game uniformly so canvases are never stretched or cropped. Styles live at the end of `css/arcade.css` under `.gd-*`. Tests: `tests/display-system.test.js`.

## Snake: Neon Frontier

`js/games/snake.js` is a full rebuild behind the original public surface (`NeonSnakeGame`, element ids, the `arcade_snake_highscore` key). New progress is stored under `arcade_snake_v2`. Styles are the `.nf-*` block at the end of `css/arcade.css`. Tests: `tests/snake-frontier.test.js` (rules, plain Node) and `tests/snake-frontier-browser.test.js` (real Chromium).
