// Classic Drop line clear: rows clear, survivors keep their colour, no throw
const assert=require('assert');global.localStorage={getItem:()=>null,setItem(){}};
const {BlockClassicGame:C}=require(process.cwd()+'/js/games/block-classic.js');
const g=Object.create(C.prototype);Object.assign(g,{rows:20,cols:10,score:0,lines:0,level:1,highScore:0,storageKey:'k',sound:{playCombo(){}},updateHUD(){},updateStats(){}});
g.grid=Array.from({length:20},()=>Array(10).fill(0));g.grid[19].fill('#f00');g.grid[18].fill('#0f0');g.grid[17][4]='#00f';
g.clearLines();assert.strictEqual(g.lines,2);assert.strictEqual(g.grid[19][4],'#00f');assert.strictEqual(g.score,300);console.log('classic line clear passed');
