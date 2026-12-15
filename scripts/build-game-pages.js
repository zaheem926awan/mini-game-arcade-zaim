/**
 * Builds the 10 direct game pages: game/<slug>.html  ->  https://<domain>/game/<slug>
 *
 * Each page is plain static HTML (own title, description, canonical, structured data and
 * written content) plus the script tags needed to run that one game. js/arcade.js sees
 * <body data-game-page="..."> and mounts the game, so a refresh or a direct visit always
 * loads the right game. The older hash routes (/#/game/<id>) keep working unchanged.
 *
 * Usage:  npm run build-game-pages
 * Edit the GAMES table below, run the script, commit the generated game/*.html files.
 * The domain is read from index.html's canonical URL, so it never has to be typed here.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'game');
const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const ORIGIN = (index.match(/<link rel="canonical" href="(https:\/\/[^"/]+)\/?"/) || [])[1];
if (!ORIGIN) throw new Error('Could not read the site origin from index.html canonical');

const { ARCADE_GAMES } = require('../js/arcade.js');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Which scripts each game needs. Fruit Slice is the only game with its own markup template.
const SCRIPTS = {
  'fruit-slice': ['audio.js', 'fruit.js', 'game.js'],
  'snake': ['audio.js', 'games/snake.js'],
  'brick-breaker': ['audio.js', 'games/brick-breaker.js'],
  'space-shooter': ['audio.js', 'games/space-shooter.js'],
  'puzzle-2048': ['audio.js', 'games/puzzle-2048.js'],
  'tic-tac-toe': ['audio.js', 'games/tic-tac-toe.js'],
  'memory-match': ['audio.js', 'games/memory-match.js'],
  'endless-runner': ['audio.js', 'games/runner-core.js', 'games/runner-art.js', 'games/endless-runner.js'],
  'block-puzzle': ['audio.js', 'games/block-puzzle.js'],
  'whack-a-mole': ['audio.js', 'games/whack-a-mole.js']
};

const EXTRA_CSS = { 'brick-breaker': '/css/brick-breaker.css', 'endless-runner': '/css/runner.css' };

// Written content per game. Every fact here is taken from the matching /play guide page,
// which tests/site-structure.test.js already checks against the game engine source.
const GAMES = {
  'fruit-slice': {
    seoTitle: 'Play Fruit Slice: Free Slicing Game',
    metaDesc: 'Play Fruit Slice free online: swipe through flying fruit in a 60-second round, chain combos for bonus points and dodge the bombs. Mouse or touch, no download.',
    quickStart: 'Press PLAY NOW and a 3-2-1 countdown starts the fruit. Bombs only appear after the first 4 seconds, and only while Hazard Bombs is on, so use that opening window to practise long swipes. Strawberries, pineapples and kiwis are worth 2 points each, double the other fruit.',
    deviceNote: 'Works with a mouse drag or a finger swipe. The page does not scroll while your finger is on the game area.',
    closing: 'Fruit Slice is free, runs in your browser and needs no download or account. Your best score and blade colour stay on your own device.',
    intro: [
      'Fruit Slice runs on a 60-second clock. Fruit is thrown up from the bottom of the screen, every slice scores, and slicing several pieces in one stroke earns combo bonuses.',
      'Bombs are the only way to lose one of your three lives, so half the skill is knowing when not to swipe. The start screen lets you switch bombs off for a calmer round and choose a blade colour.'
    ],
    facts: [['Category', 'Action'], ['Round length', '60 seconds'], ['Lives', '3, lost only to bombs'], ['Best score', 'Saved in this browser']],
    controls: [['Mouse', 'Press and drag across fruit to slice it.'], ['Touch', 'Swipe a finger across fruit.'], ['P or Esc', 'Pause and resume.'], ['M', 'Mute or unmute the sound.']],
    tips: ['Combos count fruits per swipe, so one long stroke through a cluster beats several short ones.', 'A missed fruit costs nothing, while a bomb costs points, time and a life. Do not lunge for everything.', 'Golden apples are rare and give +5 points and 2 extra seconds, so they deserve a deliberate swipe.']
  },
  'snake': {
    seoTitle: 'Play Neon Snake: Free Online Snake Game',
    metaDesc: 'Play Neon Snake free online: four modes, four arenas, Energy Shift and combo scoring. Steer with the keyboard, swipe or D-pad. No download or sign-up needed.',
    quickStart: 'Pick a mode and an arena, then press PLAY. You start with a three-cell snake heading right and one red apple on the board. Each apple is worth 10 points, and chaining pickups within 3.5 seconds raises your multiplier. Collect blue energy orbs and press Space to try Energy Shift.',
    deviceNote: 'On a computer, use the keyboard or click the on-screen D-pad. The mouse cannot steer on the board itself.',
    closing: 'Neon Snake is free, runs in your browser and needs no download or account. Your best scores and progress stay on your own device.',
    intro: [
      'Neon Snake moves one cell per step on a 22 x 22 board with solid walls. Choose Classic, Survival, Time Attack or one of six Challenge levels, and play in Neon Grid, Cyber Garden, Crystal Cavern or Volcanic Circuit as you unlock them.',
      'Energy Shift lets the snake slip through hazards and its own tail for a few seconds, but it costs energy, cannot collect pickups and never passes the outer wall. There is no wrap-around, just you, the arena and a growing tail.'
    ],
    facts: [['Category', 'Arcade'], ['Board', '22 x 22 cells'], ['Modes', '4 (Classic, Survival, Time Attack, Challenge)'], ['Progress', 'Saved in this browser']],
    controls: [['Arrow keys or W A S D', 'Steer the snake.'], ['Space, Shift or E', 'Start or stop Energy Shift.'], ['P or Esc', 'Pause and resume.'], ['Swipe', 'Swipe on the board to turn (about 22 pixels or more).'], ['On-screen D-pad and SHIFT', 'Buttons below the board, for touch or mouse.']],
    tips: ['Start with Classic in Neon Grid. The first apples are the slowest part of a run, so settle into a rhythm.', 'Keep your chain alive: a pickup within 3.5 seconds of the last one raises your multiplier.', 'Save Energy Shift for a real problem and end it on free ground, because ending it inside an obstacle is a crash.']
  },
  'brick-breaker': {
    seoTitle: 'Play Brick Breaker: Free 12-Stage Paddle Game',
    metaDesc: 'Play Brick Breaker free online: 12 sectors of armored, explosive and bonus bricks, six power-up capsules, combo multipliers and a laser paddle. No download.',
    quickStart: 'Press LAUNCH BALL and the ball rolls out after a short countdown, or press Space or click the board to serve straight away. Sector 1 is a gentle grid with two gold bonus bricks. Aim with the paddle edges and keep hitting bricks, because every hit within about 2.3 seconds of the last one builds your combo multiplier.',
    deviceNote: 'The mouse needs no clicking: the paddle simply follows the pointer. On a touch screen, drag a finger across the board or hold the MOVE buttons.',
    closing: 'Brick Breaker is free, runs in your browser and needs no download or account. Your best score is saved on your own device.',
    intro: [
      'Brick Breaker is a 12-sector breakout run. Every sector has its own layout, from an open grid to a fortress with unbreakable walls, and the ball gets a little faster each time. You start with three lives and can hold up to five.',
      'Six brick types change how you aim: normal, armored (two or three hits), explosive, bonus, chain and unbreakable wall. Six falling capsules add balls, widen the paddle, slow the ball, double your score, fire lasers or give an extra life.'
    ],
    facts: [['Category', 'Arcade'], ['Sectors', '12'], ['Lives', '3 (up to 5)'], ['Best score', 'Saved in this browser']],
    controls: [['Mouse', 'Move the pointer over the board. The paddle follows it.'], ['Left / Right arrows or A / D', 'Move the paddle.'], ['Space or click', 'Serve the ball early at the start of a sector.'], ['P or Esc', 'Pause and resume.'], ['Touch', 'Drag a finger across the board, or hold the on-screen move buttons.']],
    tips: ['Hit the ball with the paddle edge to send it sideways and reach bricks in the corners.', 'Keep hitting bricks to protect your combo: it runs out after about 2.3 seconds without a hit.', 'Explosive bricks destroy their neighbours, so aim for them early in a crowded sector.']
  },
  'space-shooter': {
    seoTitle: 'Play Space Shooter: Free Arcade Campaign',
    metaDesc: 'Play Space Shooter free online: fly five unlockable ships through six sectors, fight six bosses, earn coins and upgrade your fighter. No download needed.',
    quickStart: 'Press Launch and your Vanguard starts at the bottom centre with twin cannons and a shield of 3 points. The first mission asks you to destroy 25 enemies. Pick up the gold coins enemies drop, then spend them in the hangar on new ships and upgrades before the next sector.',
    deviceNote: 'On a computer, fly with the arrow keys or WASD, hold Space to fire and press Shift or E for your special ability. The mouse also flies the ship, and holding the left button fires. On a phone, drag to fly (the ship fires automatically) and use the on-screen Ability button.',
    closing: 'Space Shooter is free, runs in your browser and needs no download or account. Your coins, ships, upgrades, missions and medals are saved on your own device.',
    intro: [
      'Space Shooter is a vertical shooter campaign. Fly a starfighter through six sectors, from the Dust Belt to the Void Core, shooting drones, weavers, kamikazes, gunships, snipers, asteroids and carriers. Every sector ends with a boss fight that has its own attack patterns.',
      'Coins from enemies and missions unlock five ships and upgrade damage, fire rate, shield, speed and your special ability. Power-ups add rapid fire, spread shots, an overshield, repairs and ability charges.'
    ],
    facts: [['Category', 'Action'], ['Shield', '3 points'], ['Campaign', '6 sectors, 18 missions'], ['Progress', 'Saved in this browser']],
    controls: [['Arrow keys or W A S D', 'Fly in any direction.'], ['Space or Enter', 'Fire. Hold for continuous fire.'], ['Shift, E or Q', 'Use your ship\'s special ability.'], ['P or Esc', 'Pause and resume.'], ['Touch', 'Drag to fly. The ship fires automatically while you drag. Use the on-screen Ability button.']],
    tips: ['Shoot snipers and gunships first. They are the enemies that fire back, and snipers show a warning line before they shoot.', 'Do not ram enemies. A collision costs a shield point, so slip past anything you cannot destroy in time.', 'Spend your first coins on a Shield Strength upgrade: more shield points forgive early mistakes while you learn each boss pattern.']
  },
  'puzzle-2048': {
    seoTitle: 'Play 2048 Puzzle: Free Tile Merge Game',
    metaDesc: 'Play the 2048 puzzle game free online: slide and merge tiles on a 4 x 4 board to reach 2048, with a one-step undo for bad moves. Keyboard or swipe. No download.',
    quickStart: 'The board opens with two tiles, each a 2 or, about one time in ten, a 4. Your first merge of two 2s makes a 4 and scores 4 points, because a merge scores the value of the new tile. Only your best score is saved when you leave, not the board, so a short session is a natural fit.',
    deviceNote: 'Use the arrow keys or WASD, swipe on the board, or tap the on-screen arrows. Dragging with the mouse does not move tiles.',
    closing: '2048 Puzzle is free, runs in your browser and needs no download or account. Only your best score is kept on your own device, not the current board.',
    intro: [
      '2048 Puzzle is played on a 4 x 4 board. Each move slides every tile one way and merges equal neighbours into a tile of double the value, and a new tile appears after every move that works.',
      'Reach 2048 to win, or keep going for a higher score. If a move goes wrong, the one-step undo can take it back.'
    ],
    facts: [['Category', 'Puzzle'], ['Board', '4 x 4'], ['Goal', 'Build a 2048 tile'], ['Undo', 'One step']],
    controls: [['Arrow keys or W A S D', 'Slide all tiles up, down, left or right.'], ['Z or Backspace', 'Undo your last move.'], ['Swipe', 'Swipe on the board in the direction you want the tiles to slide.'], ['On-screen D-pad', 'Four arrow buttons below the board.']],
    tips: ['Undo right after a move you regret. It only goes back one move and cannot be used twice in a row.', 'Before each move, look for rows and columns with pairs that will merge, because each merge scores the new tile value.', 'A new tile appears after every move that works, so avoid filling the board with tiles that do not match.']
  },
  'tic-tac-toe': {
    seoTitle: 'Play Tic-Tac-Toe vs Computer or Friend',
    metaDesc: 'Play Tic-Tac-Toe free online against the computer on Easy, Medium or Invincible, or take turns with a friend on one device. Instant start, no sign-up.',
    quickStart: 'You play X and move first. Try Easy to see how the computer replies, then move up to Medium, which picks the best move about 65% of the time, and finally Invincible, where a draw is the best result you can get. Changing mode or difficulty clears the board but keeps your tally.',
    deviceNote: 'Click or tap an empty cell. There are no keyboard shortcuts, and 2 Players mode is for two people sharing one device, not online play.',
    closing: 'Tic-Tac-Toe is free, runs in your browser and needs no download or account. The win tally lasts only while the page stays open.',
    intro: [
      'Tic-Tac-Toe here has two modes: a computer opponent set to Easy, Medium or Invincible, or two players sharing one device. In the computer mode you play X and move first.',
      'A win tally is kept while the page stays open, and a completed line is highlighted so you can see exactly how the round ended.'
    ],
    facts: [['Category', 'Strategy'], ['Modes', 'Vs Computer or 2 Players'], ['Difficulty', 'Easy, Medium, Invincible'], ['Score', 'Win tally, not saved']],
    controls: [['Mouse or touch', 'Click or tap an empty cell to place your mark.'], ['VS COMPUTER / 2 PLAYERS', 'Switch mode. This starts a fresh board.'], ['Difficulty menu', 'Choose Invincible, Medium or Easy in the computer mode.'], ['New round button', 'Clear the board and start again with X to move.']],
    tips: ['You move first as X, so you can claim the centre or a corner on your first turn.', 'Every turn, check whether your opponent has two in a line with an empty third cell, and block it.', 'Against Invincible, aim not to lose. A draw is the best possible result.']
  },
  'memory-match': {
    seoTitle: 'Play Memory Match: Free Card Matching Game',
    metaDesc: 'Play Memory Match free online: flip cards to find all eight pairs on a 4 x 4 grid, with no time limit and one to three stars for fewer moves. No download.',
    quickStart: 'Sixteen cards are shuffled face down, and flipping two counts as one move. Finish in 14 moves or fewer for three stars; the lowest possible is 8 moves. The timer starts as soon as the board appears, but it never changes your stars or your best result.',
    deviceNote: 'Click or tap the cards. There are no keyboard controls and no pause button, so start a round when you have a few minutes.',
    closing: 'Memory Match is free, runs in your browser and needs no download or account. Your fewest moves is saved on your own device.',
    intro: [
      'Memory Match lays out 16 face-down cards: eight pairs of arcade symbols. Flip two at a time, remember where each symbol is hiding and clear the board.',
      'There is no time limit. Your result is rated from one to three stars by the number of moves you needed, and your fewest moves is saved on this device.'
    ],
    facts: [['Category', 'Casual'], ['Cards', '16 (8 pairs)'], ['Rating', '1 to 3 stars'], ['Best score', 'Fewest moves, saved in this browser']],
    controls: [['Mouse or touch', 'Click or tap a face-down card to flip it.'], ['Restart button', 'Reshuffle the cards and start a new game.'], ['PLAY AGAIN', 'Appears on the completion screen and starts a new game.']],
    tips: ['Early flips are for gathering information. Every card you see makes a later match easier.', 'Use rows and columns to remember positions, for example "top row, second card".', 'Stars depend on moves and not on time, so there is no reason to rush.']
  },
  'endless-runner': {
    seoTitle: 'Play Endless Runner: Free Running Game',
    metaDesc: 'Play Endless Runner free online: pick one of three runners, jump, double jump and slide across neon rooftops and collect coins for upgrades. Keyboard or touch.',
    quickStart: 'The runner starts at a steady pace and gets faster as your distance grows, up to a top speed. Your score is distance plus 25 points for every coin you pick up. Coins are also your currency: they are saved on this device and spent on new runners and upgrades. The hitbox is slightly forgiving, so very close misses do not always count as hits.',
    deviceNote: 'Works with the keyboard, a mouse click on the game area, or touch: tap to jump, swipe down or hold SLIDE to slide.',
    closing: 'Endless Runner is free, runs in your browser and needs no download or account. Your best score, coins, runners and upgrades are saved on your own device.',
    intro: [
      'In Endless Runner your character runs forward on its own and you decide when to jump, double jump or slide. Spikes, crates and saws need a jump, laser drones can be slid under, and ceiling gates must be slid under.',
      'You have a single life, so one collision ends the run, unless a Shield upgrade absorbs it. Coins you collect are banked at the end of every run and can unlock two more runners and four upgrades.'
    ],
    facts: [['Category', 'Action'], ['Lives', '1 (a hit ends the run)'], ['Jumps', '2 before landing'], ['Best score', 'Saved in this browser']],
    controls: [['Space, Up arrow or W', 'Jump. Press again in the air for a double jump.'], ['Down arrow or S (hold)', 'Slide. Release to stand up again.'], ['P or Esc', 'Pause and resume.'], ['Touch', 'Tap the game area to jump, swipe down to slide, or use the JUMP and SLIDE buttons.']],
    tips: ['Start your slide just before a drone reaches you and hold it until it has passed.', 'Use the double jump on a tight spike so you do not land on the next obstacle.', 'Coins are worth a small detour, but never a collision.']
  },
  'block-puzzle': {
    seoTitle: 'Play Block Puzzle: Free Falling Blocks Game',
    metaDesc: 'Play Block Puzzle free online: rotate and drop seven falling shapes on a 10 x 20 board to clear lines, with ghost outline, hold slot and hard drop. No download.',
    quickStart: 'At level 1 a piece falls one row every 800 milliseconds, with the next piece shown in the NEXT box and your hold slot on the left. Every 10 lines raises the level, and line clears are worth 100, 300, 500 or 800 times the level, so surviving longer pays off.',
    deviceNote: 'On a computer, use the keyboard. On a phone, use the on-screen buttons below the board, because swipe gestures are not supported here.',
    closing: 'Block Puzzle is free, runs in your browser and needs no download or account. Your best score stays on your own device.',
    intro: [
      'Block Puzzle drops seven shapes onto a 10 x 20 board, one at a time. Move and rotate each piece so that it completes a full row, which then clears.',
      'A ghost outline shows where the piece will land, one piece can be held for later and a hard drop locks it instantly. The pace quickens every ten lines, and the run ends when a new piece no longer fits.'
    ],
    facts: [['Category', 'Puzzle'], ['Board', '10 x 20'], ['Shapes', '7 (I, O, T, S, Z, J, L)'], ['Hold slot', '1 piece']],
    controls: [['Left / Right arrows or A / D', 'Move the piece one cell sideways.'], ['Up arrow or W', 'Rotate clockwise.'], ['Space', 'Hard drop: send the piece to its landing spot.'], ['C or Shift', 'Hold or swap the held piece.'], ['P or Esc', 'Pause and resume.']],
    tips: ['Use the ghost outline to check the landing spot before you drop.', 'You can hold only once per turn, so keep the hold for a piece you really cannot place.', 'Keep the stack low and flat. The game is over as soon as a new piece cannot fit at the top.']
  },
  'whack-a-mole': {
    seoTitle: 'Play Whack-a-Mole: Free Reflex Game',
    metaDesc: 'Play Whack-a-Mole free online: hit moles and golden stars in a fast 30-second round, build combo multipliers and avoid the bombs. Mouse or touch. No download.',
    quickStart: 'Every 0.45 to 0.9 seconds something pops up in a random empty hole: about 58% of the time a mole, 22% a golden star and 20% a bomb. A mole scores 10 points and a star 30 before any combo bonus, and the round is over after 30 seconds.',
    deviceNote: 'Click or tap the holes. Apart from pausing, there are no keyboard controls in this game.',
    closing: 'Whack-a-Mole is free, runs in your browser and needs no download or account. Your best score stays on your own device.',
    intro: [
      'Whack-a-Mole is a 30-second reflex round on a 3 x 3 board. Moles and golden stars pop out of the holes for a moment and score when you hit them, and a combo multiplies the points.',
      'Bombs reset your combo, so a quick eye matters as much as a quick hand. A mouse or a finger is all you need.'
    ],
    facts: [['Category', 'Casual'], ['Round length', '30 seconds'], ['Holes', '9 (3 x 3)'], ['Best score', 'Saved in this browser']],
    controls: [['Mouse', 'Click a mole, star or bomb to whack it.'], ['Touch', 'Tap a mole, star or bomb.'], ['P or Esc', 'Pause and resume.']],
    tips: ['Missed moles are free, so skip a hole if hitting it would mean clicking a bomb.', 'Hit golden stars first. They disappear soonest and are worth the most.', 'Once your combo reaches 4, every hit is worth double, so protect that streak.']
  }
};

// One-line blurbs for the "More games" cards (same wording as the guide pages).
const BLURB = {
  'fruit-slice': 'A 60-second blade game with combos and bombs.',
  'snake': 'Steer a growing snake around a 22 x 22 board.',
  'brick-breaker': 'Clear 12 sectors of armored, explosive and bonus bricks.',
  'space-shooter': 'A campaign shooter with five ships, six sectors, bosses and upgrades.',
  'puzzle-2048': 'Slide and merge tiles on a 4 x 4 board.',
  'tic-tac-toe': 'Play the computer or a friend on a 3 x 3 grid.',
  'memory-match': 'Match eight pairs of cards in as few moves as you can.',
  'endless-runner': 'Jump, double jump and slide through a neon skyline.',
  'block-puzzle': 'Clear lines on a 10 x 20 board with hold and ghost outline.',
  'whack-a-mole': 'A 30-second reflex game on a 3 x 3 board.'
};

const urlOf = (g) => `${ORIGIN}/game/${g.slug}`;

// Hand-picked related games (similar play style or input), so every page links to 3 others and
// every game receives exactly 3 inbound links. tests/site-structure.test.js checks the balance.
const RELATED = {
  'fruit-slice': ['whack-a-mole', 'space-shooter', 'endless-runner'],
  'snake': ['block-puzzle', 'brick-breaker', 'puzzle-2048'],
  'brick-breaker': ['snake', 'space-shooter', 'block-puzzle'],
  'space-shooter': ['endless-runner', 'fruit-slice', 'brick-breaker'],
  'puzzle-2048': ['block-puzzle', 'memory-match', 'tic-tac-toe'],
  'tic-tac-toe': ['memory-match', 'puzzle-2048', 'snake'],
  'memory-match': ['puzzle-2048', 'tic-tac-toe', 'whack-a-mole'],
  'endless-runner': ['space-shooter', 'fruit-slice', 'whack-a-mole'],
  'block-puzzle': ['snake', 'tic-tac-toe', 'memory-match'],
  'whack-a-mole': ['fruit-slice', 'endless-runner', 'brick-breaker']
};

function related(game) {
  return RELATED[game.id].map(id => ARCADE_GAMES.find(g => g.id === id));
}

// Fruit Slice keeps its markup in a <template> in index.html; the game page needs the same markup.
function fruitTemplate() {
  const m = index.match(/<template id="fruit-slice-template">[\s\S]*?<\/template>/);
  if (!m) throw new Error('fruit-slice-template not found in index.html');
  // The page already has its own <h1>; the template's start-screen title becomes an <h2> here
  // (it is styled by its class, so it looks identical). index.html's template is not touched.
  return m[0].replace('<h1 class="game-title">FRUIT SLICE</h1>', '<h2 class="game-title">FRUIT SLICE</h2>');
}

// Marquee Vault design: shared logomark used in the header and footer of every page.
const BRAND_MARK = '<svg class="vx-mark" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false"><rect width="32" height="32" rx="7" fill="var(--signal)"/><path fill="var(--ink-0)" d="M6 7h5v5H6zM21 7h5v5h-5zM9 12h5v5H9zM18 12h5v5h-5zM12 17h8v5h-8zM13 22h6v4h-6z"/></svg>';

function page(game) {
  const c = GAMES[game.id];
  const url = urlOf(game);
  const title = `${c.seoTitle} | Neo Arcade Vault`;
  const h1 = `Play ${game.title} Online`;
  const cat = game.category.charAt(0).toUpperCase() + game.category.slice(1);
  const cols = String(game.gradient || '').match(/#[0-9a-fA-F]{3,8}/g) || [];
  const themeStyle = `--m1:${cols[0] || '#ff5c39'};--m2:${cols[1] || cols[0] || '#ff8a4c'};--kicker:'${game.title} \u00b7 ${cat}'`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'VideoGame', '@id': `${url}#game`, name: game.title, description: c.metaDesc, url,
        genre: [cat], gamePlatform: 'Web browser', applicationCategory: 'Game', playMode: ['SinglePlayer'].concat(game.id === 'tic-tac-toe' ? ['MultiPlayer'] : []),
        inLanguage: 'en', isAccessibleForFree: true,
        publisher: { '@type': 'Organization', name: 'Neo Arcade Vault', url: `${ORIGIN}/` },
        potentialAction: { '@type': 'PlayAction', target: url }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Games', item: `${ORIGIN}/games` },
          { '@type': 'ListItem', position: 3, name: `Play ${game.title}`, item: url }
        ]
      }
    ]
  };

  const scripts = ['site-shell.js'].concat(SCRIPTS[game.id], ['motion.js', 'game-display.js', 'arcade.js']).map(s => `  <script src="/js/${s}"></script>`).join('\n');
  const tpl = game.id === 'fruit-slice' ? `\n  <!-- Markup for the Fruit Slice engine (same template the arcade portal uses) -->\n  ${fruitTemplate()}\n` : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#0f0d0b">
  <!-- GA4 is loaded only after the visitor enables analytics in Cookie Settings. -->
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(c.metaDesc)}">
  <meta name="robots" content="index, follow">
  <link rel="canonical" href="${url}">
  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
  <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">

  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Neo Arcade Vault">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(c.metaDesc)}">
  <meta property="og:image" content="https://mini-game-arcade-zaim.vercel.app/assets/neo-arcade-vault-social.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Neo Arcade Vault — 10 free online mini-games">
  <meta property="og:url" content="${url}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="https://mini-game-arcade-zaim.vercel.app/assets/neo-arcade-vault-social.jpg">
  <meta name="twitter:image:alt" content="Neo Arcade Vault — 10 free online mini-games">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(c.metaDesc)}">

  <script type="application/ld+json">
${JSON.stringify(jsonLd, null, 2)}
  </script>

  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@700&family=Instrument+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet">

  <link rel="stylesheet" href="/css/style.css">
  <link rel="stylesheet" href="/css/arcade.css">
  <link rel="stylesheet" href="/css/pages.css">
  <link rel="stylesheet" href="/css/tokens.css">
  <link rel="stylesheet" href="/css/vault.css">${EXTRA_CSS[game.id] ? `\n  <link rel="stylesheet" href="${EXTRA_CSS[game.id]}">` : ''}\n  <link rel="stylesheet" href="/css/motion.css">
</head>
<body data-game-page="${game.id}">
  <a class="skip-link" href="#main-content">Skip to main content</a>

  <div class="arcade-background" aria-hidden="true">
    <div class="arcade-grid"></div>
    <div class="ambient-flare flare-1"></div>
    <div class="ambient-flare flare-2"></div>
  </div>

  <div id="portal-app" class="vault vault-game" style="${esc(themeStyle)}">
    <header>
      <nav class="arcade-navbar" aria-label="Main navigation">
        <a class="nav-brand" href="/" aria-label="Neo Arcade Vault - home">
          ${BRAND_MARK}
          <span class="brand-text">NEO ARCADE</span>
          <span class="brand-badge">VAULT</span>
        </a>
        <div class="vx-menu" id="vx-menu">
        <div class="nav-links">
        <a href="/">Home</a>
        <a href="/games">Games</a>
        <a href="/about">About</a>
        <a href="/contact">Contact</a>
        </div>
        </div>
        <button class="vx-menu-btn" id="nav-btn-menu" type="button" aria-label="Menu" aria-expanded="false" aria-controls="vx-menu"><svg class="ico" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
      </nav>
    </header>

    <div id="game-portal-view" class="game-page-view">
      <main id="main-content" class="game-main">
        <div class="vx-stage">
        <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/">Home</a> &rsaquo; <a href="/games">Games</a> &rsaquo; <span>${esc(`Play ${game.title}`)}</span></nav>

        <div class="game-view-header">
          <div class="gv-left">
            <a class="btn-back-arcade" href="/games">&lsaquo; All games</a>
            <div class="gv-title-meta">
              <h1 class="gv-title">${esc(h1)}</h1>
              <span class="gv-cat-badge">${esc(cat)}</span>
            </div>
          </div>
          <div class="gv-actions" id="game-actions"></div>
        </div>

        <div id="game-viewport" class="game-viewport">
          <p class="game-noscript">${esc(game.title)} needs JavaScript to run. Please enable it in your browser, or read the <a href="/play/${game.slug}">${esc(game.title)} guide</a> for the rules.</p>
        </div>

        <div class="game-details-box">
          <div class="gd-col">
            <h2>How to play ${esc(game.title)} online</h2>
            <p>${esc(game.controls)}</p>
            <p style="margin-top: 8px; color: var(--text-muted); font-size: 0.88rem;">${esc(c.deviceNote)}</p>
            <p style="margin-top: 8px; font-size: 0.88rem;"><a href="/play/${game.slug}">Read the full ${esc(game.title)} guide: rules, scoring and tips</a></p>
          </div>
          <div class="gd-col stats-box">
            <h2>Your ${esc(game.title)} records</h2>
            <div class="gd-stat-row"><span>Category</span><span style="color: var(--accent-2);">${esc(cat)}</span></div>
            <div class="gd-stat-row"><span>${esc(game.scoreLabel)}</span><span id="gd-best-score" style="color: var(--yellow);">${game.scoreKey ? 'No score yet' : 'Not tracked'}</span></div>
            <div class="gd-stat-row"><span>Saved</span><span>This device only</span></div>
          </div>
        </div>
        </div>

        <div class="game-page-info">
          <section class="content-card prose" aria-labelledby="about-game">
            <h2 id="about-game">About ${esc(game.title)}</h2>
${c.intro.map(p => `            <p>${esc(p)}</p>`).join('\n')}
            <p>${esc(c.closing)} It is one of 10 free games in the <a href="/games">Neo Arcade Vault games collection</a>.</p>
          </section>

          <section class="content-card prose" aria-labelledby="game-quickstart">
            <h2 id="game-quickstart">Quick start for ${esc(game.title)}</h2>
            <p>${esc(c.quickStart)}</p>
          </section>

          <section aria-labelledby="game-facts">
            <h2 id="game-facts" class="sr-only">${esc(game.title)} at a glance</h2>
            <div class="card-grid">
${c.facts.map(([k, v]) => `              <div class="info-card">\n                <h3>${esc(k)}</h3>\n                <p>${esc(v)}</p>\n              </div>`).join('\n')}
            </div>
          </section>

          <section class="content-card prose" aria-labelledby="game-controls">
            <h2 id="game-controls">${esc(game.title)} controls</h2>
            <div class="table-scroll">
              <table>
                <thead><tr><th scope="col">Input</th><th scope="col">What it does</th></tr></thead>
                <tbody>
${c.controls.map(([k, v]) => `                  <tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('\n')}
                </tbody>
              </table>
            </div>
          </section>

          <section class="content-card prose" aria-labelledby="game-tips">
            <h2 id="game-tips">Quick tips for ${esc(game.title)}</h2>
            <ul>
${c.tips.map(t => `              <li>${esc(t)}</li>`).join('\n')}
            </ul>
            <p>Want the full rules, scoring table and answers to common questions? Read the <a href="/play/${game.slug}">${esc(game.title)} guide</a>.</p>
          </section>

          <section class="content-card prose" aria-labelledby="more-games">
            <h2 id="more-games">More free games like ${esc(game.title)}</h2>
            <div class="card-grid">
${related(game).map(o => `              <article class="info-card">\n                <h3><a href="/game/${o.slug}">Play ${esc(o.title)} online</a></h3>\n                <p>${esc(BLURB[o.id])}</p>\n                <p><a href="/play/${o.slug}">${esc(o.title)} guide: rules and tips</a></p>\n              </article>`).join('\n')}
            </div>
            <div class="btn-row">
              <a class="btn-link secondary" href="/play/${game.slug}">${esc(game.title)} guide: rules, scoring and tips</a>
              <a class="btn-link secondary" href="/games">Browse all 10 free browser games</a>
            </div>
          </section>
        </div>
      </main>
    </div>

    <footer class="arcade-footer site-footer">
      <div class="footer-brand">${BRAND_MARK} NEO ARCADE</div>
      <p>A free collection of 10 browser mini-games. No downloads, no sign-up.</p>
      <nav class="footer-nav" aria-label="Footer">
        <a href="/">Home</a>
        <a href="/games">Games</a>
        <a href="/about">About</a>
        <a href="/contact">Contact</a>
        <a href="/privacy-policy">Privacy Policy</a>
        <a href="/terms">Terms &amp; Conditions</a>
      </nav>
      <p class="footer-copy">&copy; <span data-year>2026</span> Neo Arcade Vault. All rights reserved.</p>
    </footer>
  </div>
${tpl}
${scripts}
</body>
</html>
`;
}

function build() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const game of ARCADE_GAMES) {
    if (!GAMES[game.id]) throw new Error(`No page content for ${game.id}`);
    fs.writeFileSync(path.join(OUT_DIR, `${game.slug}.html`), page(game));
    console.log(`wrote game/${game.slug}.html`);
  }
}

if (require.main === module) build();
module.exports = { build, page, GAMES, urlOf };
