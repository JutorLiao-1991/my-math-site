/* 從 Lichess 題庫（CC0）挑出戰術題：雙攻、牽制、串擊、閃擊各 100 題，並以本站引擎驗算。
   用法：node tools/chess_tactic_bank.cjs lichess_db_puzzle(-light).csv.zst > games/chess_tactics.js
   只收「不是殺棋」、玩家走 1～3 步的短題；解答每一步都要合法，最後要確實贏得子力。 */
const fs=require('fs'),zlib=require('zlib'),readline=require('readline'),path=require('path');
const C=require(path.join(__dirname,'../games/chess_engine.js'));
const CATS=['fork','pin','skewer','discoveredAttack'],RANGE=[600,1900],PER=100;
const cand={};CATS.forEach(c=>cand[c]=[]);
const rl=readline.createInterface({input:fs.createReadStream(process.argv[2]).pipe(zlib.createZstdDecompress())});
let head=true;
rl.on('line',l=>{if(head){head=false;return}const c=l.split(',');const th=(c[7]||'').split(' ');if(th.some(t=>/^mate/.test(t)))return;
  const rating=+c[3],rd=+c[4],pop=+c[5],plays=+c[6],mv=c[2].split(' ');if(pop<85||plays<600||rd>85||mv.length<2||mv.length>6)return;if(rating<RANGE[0]-60||rating>RANGE[1]+60)return;
  const hit=CATS.filter(t=>th.includes(t));if(hit.length!==1)return;   // 只標一種主題的題目，分類才明確
  cand[hit[0]].push({id:c[0],fen:c[1],mv,rating,plays,th})});
rl.on('close',()=>{const out={},seen=new Set();let log='';
  for(const cat of CATS){const L=cand[cat],[lo,hi]=RANGE,pick=[];let rej=0;
    for(let k=0;k<PER;k++){const target=lo+(hi-lo)*k/(PER-1);let near=[];
      for(const w of [45,90,160,260]){near=L.filter(q=>!q.used&&Math.abs(q.rating-target)<=w);if(near.length)break}
      near.sort((a,b)=>b.plays-a.plays);let got=null;
      for(const q of near.slice(0,25)){q.used=true;const v=verify(q);if(v&&!seen.has(v.key)){seen.add(v.key);got={...q,...v};break}rej++}
      if(got)pick.push(got)}
    pick.sort((a,b)=>a.rating-b.rating);
    log+=`${cat}: ${L.length} 候選，選出 ${pick.length}，剔除 ${rej}\n`;
    out[cat]=pick.map(q=>({i:q.id,f:q.fen,m:q.mv.join(' '),r:q.rating,g:q.gain}))}
  process.stderr.write(log);
  process.stdout.write(`/* 鳩特西洋棋・戰術學習
   題目取自 Lichess 題庫（https://database.lichess.org/#puzzles，CC0 公眾領域），由 tools/chess_tactic_bank.cjs 挑選並驗算。
   fork 雙攻、pin 牽制、skewer 串擊、discoveredAttack 閃擊，各 100 題，依難度由淺到深。
   i＝Lichess 題號，f＝局面（輪到對手走），m＝著法（第一步是對手剛下的，之後是解答），r＝難度分數，g＝解完後淨賺的子力（以士兵＝1 計）。 */
(function(r){r.ChessTactics=${JSON.stringify(out)}})(typeof window!=='undefined'?window:globalThis);
if(typeof module!=='undefined')module.exports=globalThis.ChessTactics||window.ChessTactics;
`)});
const mat=(p,s)=>{let t=0;for(let i=0;i<128;i++){if(i&0x88)continue;const v=p.b[i];if(v&&Math.sign(v)===s&&Math.abs(v)!==C.K)t+=C.VAL[Math.abs(v)]}return t};
function verify(q){try{const p=C.fromFEN(q.fen),first=C.parseUci(p,q.mv[0]);if(!first)return null;C.make(p,first);const me=p.side,key=C.key(p);
  const before=mat(p,me)-mat(p,-me),z=C.clone(p);for(let k=1;k<q.mv.length;k++){const m=C.parseUci(z,q.mv[k]);if(!m)return null;C.make(z,m)}
  // 解完後再讓引擎靜態看一下：確實賺子（至少一個騎士的價值）
  const r=C.think(C.clone(z),{level:4,depth:2,noise:0,time:1500,analyze:true}),after=(z.side===me?1:-1)*r.score;
  const gain=(mat(z,me)-mat(z,-me))-before;if(after-0<250&&gain<250)return null;
  // 第一手要是唯一好棋：引擎認為最好的一步就是解答
  const b=C.think(C.clone(p),{level:4,time:1200,noise:0,analyze:true});if(C.uci(b.m)!==q.mv[1])return null;
  return {key,gain:Math.round(Math.max(gain,0)/100)}}catch(e){return null}}
