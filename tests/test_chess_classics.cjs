/* 著名棋譜：每一局都要能用本站引擎從初始局面逐步重現，講解位置要落在棋譜範圍內。 */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const C=require('../games/chess_engine.js'),G=require('../games/chess_classics_data.js');
const strip=s=>s.replace(/[+#!?]/g,'');let n=0;
assert.equal(G.length,18);assert.equal(new Set(G.map(g=>g.id)).size,18);
assert.deepEqual(G.filter(g=>g.tag==='后翼棄兵').map(g=>g.id),['scholars','greco','nezhmetdinov','larsen','borgov','kramnik']);
assert.ok(G.every(g=>!/待核對/.test(JSON.stringify(g))),'不可殘留待核對字樣');
for(const g of G){const p=C.fromFEN(C.START),ms=g.moves.trim().split(/\s+/);
  for(const [i,t] of ms.entries()){const c=C.legal(p).filter(m=>strip(C.san(p,m))===strip(t));assert.equal(c.length,1,`${g.id} 第 ${i+1} 個半步 ${t}`);assert.equal(C.san(p,c[0]),t,`${g.id} 記法 ${t}`);C.make(p,c[0])}
  const st=C.status(p),last=ms[ms.length-1];
  if(last.endsWith('#'))assert.deepEqual([st.over,st.reason,st.winner],[true,'Checkmate',g.result==='1-0'?1:-1],g.id);
  else assert.equal(st.over,false,g.id);
  assert.ok(['1-0','0-1'].includes(g.result));assert.equal(g.side,g.result==='1-0'?1:-1,g.id+' 解題方要是勝方');
  const len=ms.length,ats=g.notes.map(([a])=>typeof a==='number'?a:(a.endsWith('w')?2*parseInt(a)-1:2*parseInt(a)));
  assert.equal(ats[0],0,g.id+' 要有開場講解');assert.equal(ats[ats.length-1],len,g.id+' 要有結尾講解');
  for(const [k,a] of ats.entries()){assert.ok(a>=0&&a<=len,`${g.id} 講解 ${g.notes[k][0]}`);if(k)assert.ok(a>ats[k-1],`${g.id} 講解順序`);
    const at=g.notes[k][0];if(typeof at==='string'){assert.match(at,/^\d+[wb]$/);assert.equal(a%2,at.endsWith('w')?1:0)}}
  for(const [,t,x] of g.notes){assert.ok(t&&x);assert.ok(!/將軍/.test(t+x),g.id+' 用 Check／Checkmate 原文')}
  n++}
/* Steinitz 演示的後續殺法要真的是 Checkmate */
{const g=G.find(x=>x.id==='steinitz'),p=C.fromFEN(C.START);for(const t of g.moves.split(' '))C.make(p,C.legal(p).find(m=>strip(C.san(p,m))===strip(t)));
  const line=g.notes.at(-1)[2].match(/25…(.+?)。/)[1].replace(/\d+\.(?:…)?/g,' ').trim().split(/\s+/);
  for(const t of line){const m=C.legal(p).find(x=>strip(C.san(p,x))===strip(t));assert.ok(m,t);C.make(p,m)}assert.equal(C.status(p).reason,'Checkmate');n++}
const page=fs.readFileSync(path.join(__dirname,'../games/chess_classics.html'),'utf8'),js=fs.readFileSync(path.join(__dirname,'../games/chess.js'),'utf8'),sync=fs.readFileSync(path.join(__dirname,'../sync.js'),'utf8');
for(const s of ['chess_engine.js','chess_pieces.js','chess_audio.js','chess_classics_data.js','自己解題','沙盤推演','重點導覽','自動播放','講解時暫停','data-act="hint"','data-act="sbundo"','data-act="sborig"','href="chess.html"','type="range"'])assert.ok(page.includes(s),s);
assert.ok(js.includes("data-act=\"classics\"")&&js.includes("chess_classics.html")&&!js.includes('data-act="soon"'));
assert.ok(js.includes(`/ ${G.length} 局`)&&js.includes(`等 ${G.length} 局名局`),'選單卡片的局數要與資料筆數一致');
assert.ok(!/\d+ 局西洋棋史上/.test(page),'選局說明的局數不可寫死');
assert.ok(/`<p class="note">[^`]*\$\{GAMES\.length\} 局西洋棋史上/.test(page),'選局說明要用 template literal 動態帶入局數');
assert.ok(sync.includes('^cc_prog$')&&sync.includes('^cc_last$'));n++;
console.log(n+' Chess classics checks passed');
