# Neo Arcade Vault — Favicon and SEO update

## Changes
- Added a consistent vault emblem in SVG, ICO, PNG and Apple touch icon formats.
- Replaced the emoji data-URI favicon on all 27 HTML pages with five root-absolute icon references.
- Updated the homepage title, meta description, Open Graph and Twitter descriptions, and WebSite JSON-LD.
- Updated the game-page generator to emit the same favicon references and derive social-image URLs from the canonical site origin.
- Added regression checks for favicon assets, all 27 page references, homepage metadata, crawler rules and cookie-choice wording.
- Corrected privacy-policy statements to describe the existing basic cookie-choice panel accurately, while clarifying that it is not a certified CMP.

## Preserved
- Existing page titles and descriptions outside the homepage.
- Canonical URLs, Search Console verification, sitemap, robots rules and social-sharing image.
- Analytics, Adsterra, cookie-consent implementation and game code.

## Validation
Repository-side test execution is not available through this GitHub file-write operation. The added tests should be run by the repository's CI/Vercel build environment before merging to production.
