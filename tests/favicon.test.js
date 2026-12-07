'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const required = [
  '<link rel="icon" href="/favicon.ico" sizes="any">',
  '<link rel="icon" type="image/svg+xml" href="/favicon.svg">',
  '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
  '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
  '<link rel="apple-touch-icon" href="/apple-touch-icon.png">'
];
const assets = ['favicon.ico', 'favicon.svg', 'favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon.png'];
for (const asset of assets) assert.ok(fs.existsSync(path.join(root, asset)), `Missing favicon asset: ${asset}`);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : (entry.isFile() && entry.name.endsWith('.html') ? [full] : []);
  });
}
const pages = walk(root);
assert.equal(pages.length, 27, `Expected 27 HTML pages, found ${pages.length}`);
for (const page of pages) {
  const html = fs.readFileSync(page, 'utf8');
  for (const tag of required) assert.ok(html.includes(tag), `${path.relative(root, page)} missing ${tag}`);
  assert.ok(!html.includes('data:image/svg+xml'), `${path.relative(root, page)} still has an inline data-URI favicon`);
}
const generator = fs.readFileSync(path.join(root, 'scripts/build-game-pages.js'), 'utf8');
for (const tag of required) assert.ok(generator.includes(tag), `Game-page generator missing ${tag}`);
console.log(`Favicon regression checks passed (${pages.length} HTML pages, ${assets.length} assets, generator).`);
