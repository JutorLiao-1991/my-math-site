/* 戰術學習・開局：每一課的走法都要合法，你這一方的每一步都要有提示，對手的步不需要。 */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const C=require('../games/chess_engine.js'),O=require('../games/chess_openings.js');let n=0;
assert.equal(O.length,10);assert.equal(new Set(O.map(o=>o.id)).size,10);
assert.deepEqual(O.map(o=>o.side),[1,1,1,1,1,-1,-1,-1,-1,-1]);
for(const o of O){const p=C.fromFEN(C.START);assert.ok(o.t&&o.en&&o.d,o.id);
  for(const [i,st] of o.steps.entries()){const m=C.parseUci(p,st[0]);assert.ok(m,`${o.id} 第 ${i+1} 步 ${st[0]}`);assert.ok(st[1],`${o.id} 說明`);
    assert.equal(!!st[2],p.side===o.side,`${o.id} 第 ${i+1} 步的提示`);assert.ok(!/將軍/.test(st.join('')),o.id);C.make(p,m)}
  assert.ok(o.steps.length>=12,o.id);n++}
const js=fs.readFileSync(path.join(__dirname,'../games/chess.js'),'utf8'),page=fs.readFileSync(path.join(__dirname,'../games/chess.html'),'utf8');
for(const s of ['data-act="opening"','function startOpening','function openMove','function openHint','function openPrev',"G.mode==='open'","progs('openings')"])assert.ok(js.includes(s),s);
assert.ok(page.includes('chess_openings.js'));n++;
console.log(n+' Chess opening checks passed');
