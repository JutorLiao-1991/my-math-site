/* 從 Lichess 題庫（CC0）挑出一到四步殺各 100 題，並以本站引擎驗算。
   用法：node tools/chess_mate_bank.cjs lichess_db_puzzle(-light).csv.zst > games/chess_mates.js */
const fs=require('fs'),zlib=require('zlib'),readline=require('readline'),path=require('path');
const C=require(path.join(__dirname,'../games/chess_engine.js'));
const RANGE={1:[450,1750],2:[650,2050],3:[950,2250],4:[1150,2400]},PER=100;
const PAT=['backRankMate','smotheredMate','anastasiaMate','arabianMate','bodenMate','doubleBishopMate','dovetailMate','hookMate','operaMate','pillsburysMate','morphysMate','killBoxMate','vukovicMate','blindSwineMate','cornerMate','triangleMate','balestraMate'];
const EXTRA=['sacrifice','promotion','underPromotion','enPassant','castling','doubleCheck','discoveredAttack','quietMove'];
const cand={1:[],2:[],3:[],4:[]};
const rl=readline.createInterface({input:fs.createReadStream(process.argv[2]).pipe(zlib.createZstdDecompress())});
let head=true;
rl.on('line',l=>{if(head){head=false;return}const c=l.split(',');const th=c[7]||'';const m=th.match(/\bmateIn([1-4])\b/);if(!m)return;const n=+m[1];
  const rating=+c[3],rd=+c[4],pop=+c[5],plays=+c[6];if(pop<88||plays<800||rd>85)return;const[lo,hi]=RANGE[n];if(rating<lo-60||rating>hi+60)return;
  cand[n].push({id:c[0],fen:c[1],mv:c[2].split(' '),rating,plays,th:th.split(' ')})});
rl.on('close',()=>{const out={};const seen=new Set();let log='';
  for(const n of [1,2,3,4]){const L=cand[n].sort((a,b)=>a.rating-b.rating),[lo,hi]=RANGE[n],pick=[];let rej=0;
    for(let k=0;k<PER;k++){const target=lo+(hi-lo)*k/(PER-1);
      // 在目標難度附近，依遊玩次數由多到少試
      let near=[];for(const w of [45,90,160,260]){near=L.filter(q=>!q.used&&Math.abs(q.rating-target)<=w);if(near.length)break}near.sort((a,b)=>b.plays-a.plays);let got=null;
      for(const q of near.slice(0,25)){q.used=true;const v=verify(q,n);if(v&&!seen.has(v.key)){seen.add(v.key);got={...q,...v};break}rej++}
      if(got)pick.push(got)}
    log+=`mateIn${n}: ${L.length} 候選，選出 ${pick.length}，剔除 ${rej}\n`;
    pick.sort((a,b)=>a.rating-b.rating);out[n]=pick.map(q=>{const t=q.th.filter(x=>PAT.includes(x)||EXTRA.includes(x));return {i:q.id,f:q.fen,m:q.mv.join(' '),r:q.rating,...(t.length?{t:t.join(' ')}:{})}})}
  process.stderr.write(log);
  process.stdout.write(`/* 鳩特西洋棋・Checkmate 挑戰
   題目取自 Lichess 題庫（https://database.lichess.org/#puzzles，CC0 公眾領域）。
   由 tools/chess_mate_bank.cjs 依人氣與遊玩次數挑選，再以本站引擎驗算：解答確實將死、引擎確認沒有更短的殺法。
   一到四步殺各 100 題，依難度由淺到深排列。i＝Lichess 題號，f＝局面（輪到對手走），m＝著法（第一步是對手剛下的那一步，之後是解答），r＝難度分數，t＝主題。 */
(function(r){r.ChessMates=${JSON.stringify(out)}})(typeof window!=='undefined'?window:globalThis);
if(typeof module!=='undefined')module.exports=globalThis.ChessMates||window.ChessMates;
`)});
function verify(q,n){try{const p=C.fromFEN(q.fen),first=C.parseUci(p,q.mv[0]);if(!first)return null;C.make(p,first);if(q.mv.length!==2*n)return null;
  const key=C.key(p);
  // 引擎要在 2 秒內確認是 n 步殺且沒有更短的
  const r=C.think(p,{level:4,time:2500,noise:0,analyze:true});if(C.MATE-r.score!==2*n-1)return null;
  // 解答本身要合法並將死
  const z=C.clone(p);for(let k=1;k<q.mv.length;k++){const m=C.parseUci(z,q.mv[k]);if(!m)return null;C.make(z,m)}
  if(C.legal(z).length||!C.inCheck(z))return null;
  if(n===1&&!C.mateMoves(p,1).length)return null;
  return {key}}catch(e){return null}}
