# Neo Arcade Vault — Cookie Consent Preview

## Files in this patch

This ZIP contains only the 31 files changed from the uploaded `mini-game-arcade-zaim-main (13).zip`, plus this report. It is not a full website ZIP.

## What changed

- Added a consent banner with **Accept all**, **Reject optional**, and granular **Cookie settings** for Analytics and Advertising.
- Added a persistent **Cookie settings** control so visitors can reopen and change their choices.
- Google Analytics 4, Google AdSense, and the Adsterra Native Banner are now loaded only after the visitor enables the corresponding optional category.
- Kept essential game functionality and local game saves available.
- Updated Privacy Policy, About, and Terms disclosures to describe the existing Adsterra Games-directory banner and the consent controls.
- Updated the game-page generator so future generated game pages do not reintroduce an eager GA4 script.
- Updated site-structure tests for the consent-gated script loading.

## Validation

- `node --check js/site-shell.js` — passed
- `node --check scripts/build-game-pages.js` — passed
- `node tests/site-structure.test.js` — 68/68 passed
- `npm test` — game, render, arcade, gameplay regression, site-structure and Space Shooter suites passed; Playwright browser tests were skipped because Playwright is not installed.

## Important limitation — not a certified CMP

This is a basic site-level consent preference panel and script gate. It is **not** a Google-certified Consent Management Platform and does not generate an IAB Transparency and Consent Framework (TCF) consent string.

Google says publishers serving personalized AdSense ads to visitors in the EEA, UK or Switzerland must use a Google-certified CMP integrated with the IAB TCF. Before enabling AdSense for those visitors, configure an eligible CMP (Google Privacy & messaging is an available route) and verify the AdSense account settings. See:
https://support.google.com/adsense/answer/13554116

Do not treat this patch alone as proof of legal compliance in every country. Review the applicable rules and the requirements of each ad provider before moving the advertising setup to production.

## Deployment note

Upload the files in this ZIP to the same `adsterra-preview` branch, preserving their folder paths. Do not upload the ZIP itself. After Vercel finishes deploying, test the consent banner on desktop and mobile before considering a production merge.
