const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync('js/games/whack-a-mole.js', 'utf8');
const moleArt = new Function(src.slice(src.indexOf('function moleArt'), src.indexOf('class ')) + 'return moleArt;')();
['mole', 'gold', 'bomb'].forEach(t => assert(moleArt(t, 1).startsWith('<svg')));
assert(fs.readFileSync('css/block-puzzle.css', 'utf8').includes(':where(:nth-child(10n+5)'));
assert(fs.readFileSync('css/memory-match.css', 'utf8').includes('minmax(0, 1fr)'));
console.log('upgrade tests passed');
