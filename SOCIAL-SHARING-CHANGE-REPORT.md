# Neo Arcade Vault — Social Sharing Preview

## Changes
- Added `assets/neo-arcade-vault-social.jpg` (1200 x 630) as the site's shared social preview image.
- Added Open Graph image, dimensions, alt text, and Twitter large-image metadata to all 26 indexable HTML pages.
- Updated `scripts/build-game-pages.js` so future generated game pages retain the social image metadata.
- Regenerated all 10 `/game/` pages from the updated generator.

## Preserved
- Existing game engines and gameplay code.
- Existing visual design, page copy, canonical URLs, sitemap, robots.txt, GA4, Search Console verification, and AdSense configuration.

## Tests
- Fruit Slice: 11/11 passed
- Arcade games: 24/24 passed
- Gameplay regression: 46/46 passed
- Site structure: 68/68 passed
- Space Shooter: 83/83 passed
- Playwright real-browser checks were skipped because Playwright is not installed in this environment.

## Deployment
This is a preview package only. Upload it to a new GitHub preview branch, test the Vercel preview, and merge only after approval.
