/* 鳩特西洋棋：規則（perft 標準局面）、記法、和棋判定、開局庫與電腦走法。 */
const assert=require('node:assert/strict');const C=require('../games/chess_engine.js');let n=0;const ok=()=>n++;
// 1. perft：標準測試局面（含入堡、吃過路兵、升變、被牽制的棋子）
for(const [fen,exp] of [[C.START,[20,400,8902]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',[48,2039,97862]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',[14,191,2812,43238]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',[6,264,9467]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',[44,1486,62379]]]){const p=C.fromFEN(fen);exp.forEach((e,i)=>assert.equal(C.perft(p,i+1),e,fen+' depth '+(i+1)));assert.equal(C.toFEN(p),fen)}ok();
// 2. 走子後雜湊與重新計算一致
{const p=C.fromFEN('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1');for(const m of C.legal(p)){const u=C.make(p,m),h=[p.h1,p.h2];C.rehash(p);assert.deepEqual([p.h1,p.h2],h);C.unmake(p,m,u)}}ok();
// 3. 記法與中文說明
{const p=C.fromFEN('r3k2r/8/8/3pP3/8/1p6/8/R3K2R w KQkq d6 0 1'),s=C.legal(p).map(m=>C.san(p,m));for(const x of ['O-O','O-O-O','exd6','Rxa8+'])assert.ok(s.includes(x),x);
  const q=C.fromFEN('k7/8/8/8/8/1N3N2/8/K7 w - - 0 1'),t=C.legal(q).map(m=>C.san(q,m));assert.ok(t.includes('Nbd4')&&t.includes('Nfd4'));
  assert.equal(C.zh(p,C.parseUci(p,'e5d6')),'士兵 En passant 到 d6');assert.equal(C.zh(p,C.parseUci(p,'e1g1')),'Castling（短）');
  const r=C.fromFEN('4k3/1P6/8/8/8/8/8/4K3 w - - 0 1');assert.equal(C.san(r,C.parseUci(r,'b7b8q')),'b8=Q+');assert.equal(C.zh(r,C.parseUci(r,'b7b8n')),'士兵到 b8，Promotion 成騎士')}ok();
// 4. 勝負與和棋
{assert.equal(C.status(C.fromFEN('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')).reason,'Checkmate');
  assert.equal(C.status(C.fromFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).reason,'Stalemate（輪到的一方無棋可走）');
  assert.equal(C.status(C.fromFEN('8/R7/2R5/1B6/1k1N1P1p/N6P/3PK3/8 b - - 0 37')).reason,'Stalemate（輪到的一方無棋可走）');
  for(const f of ['8/8/4k3/8/8/3K4/8/8 w - - 0 1','8/8/4k3/8/8/3KN3/8/8 w - - 0 1','8/2b5/4k3/8/8/3KB3/8/8 w - - 0 1'])assert.equal(C.status(C.fromFEN(f)).reason,'Draw（子力不足，無法 Checkmate）');
  assert.equal(C.status(C.fromFEN('8/1b6/4k3/8/8/3KB3/8/8 w - - 0 1')).over,false);
  assert.equal(C.status(C.fromFEN('8/8/4k3/8/8/3KR3/8/8 w - - 100 80')).reason,'Draw（五十步規則）');
  const p=C.start(),h=[{key:C.key(p)}];for(const u of ['g1f3','g8f6','f3g1','f6g8','g1f3','g8f6','f3g1','f6g8']){C.make(p,C.parseUci(p,u));h.push({key:C.key(p)})}assert.equal(C.status(p,h).reason,'Draw（同一局面出現三次）')}ok();
// 5. 入堡限制：經過被攻擊的格子不能入堡
{const p=C.fromFEN('4k3/8/8/8/8/8/5r2/4K2R w K - 0 1');assert.ok(!C.legal(p).some(m=>C.flags(m)&C.CASTLE))}ok();
// 6. 開局庫每一條都合法
for(const l of C.BOOK){const p=C.start();for(const u of l){const m=C.parseUci(p,u);assert.ok(m,l.join(' ')+' @ '+u);C.make(p,m)}}assert.deepEqual(C.bookMoves([]).sort(),['c2c4','d2d4','e2e4','g1f3']);ok();
// 7. 電腦找得到一步殺、各級都走合法步
{const p=C.fromFEN('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');assert.equal(C.uci(C.think(p,{level:4,time:800}).m),'d1d8');
  const q=C.fromFEN('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4');assert.equal(C.uci(C.think(q,{level:3,time:800}).m),'h5f7');
  for(let lv=0;lv<5;lv++){const s=C.start(),r=C.think(s,{level:lv,time:150});assert.ok(C.legal(s).includes(r.m))}}ok();
// 8. 殺局判定（之後的殺局題用）
{const p=C.fromFEN('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');assert.deepEqual(C.mateMoves(p,1).map(C.uci),['d1d8'])}ok();
// 9. 新手教學：16 課、局面合法、目標步合法；Stalemate 課有 Checkmate 解也有逼和陷阱
{const {lessons}=require('../games/chess_lessons.js');assert.equal(lessons.length,16);assert.equal(new Set(lessons.map(l=>l.id)).size,16);assert.ok(lessons.at(-1).free);
  for(const l of lessons){const p=C.fromFEN(l.fen);assert.ok(!C.attacked(p,C.king(p,-p.side),p.side),l.id+' 對方國王不能正被攻擊');for(const u of l.moves)assert.equal(C.uci(C.parseUci(p,u)),u,l.id+' '+u);
    if(l.mate1){const p2=C.fromFEN(l.fen);assert.ok(C.mateMoves(p2,1).length>0);assert.ok(C.legal(p2).some(m=>{const x=C.make(p2,m),r=!C.inCheck(p2)&&!C.legal(p2).length;C.unmake(p2,m,x);return r}))}
    if(!l.free&&!l.mate1)assert.ok(l.moves.length>0,l.id)}}ok();
{const M=require('../games/chess_mates.js'),ids=new Set();for(const k of [1,2,3,4]){assert.equal(M[k].length,100,'mateIn'+k);let last=0;
  for(const q of M[k]){assert.ok(!ids.has(q.i),q.i);ids.add(q.i);assert.ok(q.r>=last-1,'依難度排序 '+q.i);last=q.r;const mv=q.m.split(' ');assert.equal(mv.length,2*k,q.i);
    const p=C.fromFEN(q.f);for(const u of mv){const m=C.parseUci(p,u);assert.ok(m,q.i+' '+u);C.make(p,m)}assert.ok(C.inCheck(p)&&!C.legal(p).length,q.i+' 解答要將死');
    if(k<=2){const z=C.fromFEN(q.f);C.make(z,C.parseUci(z,mv[0]));assert.ok(C.mateMoves(z,2*k-1).includes(C.parseUci(z,mv[1])),q.i+' 首手要能在 '+k+' 步內殺');if(k===2)assert.equal(C.mateMoves(z,1).length,0,q.i+' 不能有一步殺')}}}}ok();
{const T=require('../games/chess_tactics.js'),ids=new Set();for(const k of ['fork','pin','skewer','discoveredAttack']){assert.ok(T[k].length>=95,k);
  for(const q of T[k]){assert.ok(!ids.has(q.i),q.i);ids.add(q.i);const p=C.fromFEN(q.f);for(const u of q.m.split(' ')){const m=C.parseUci(p,u);assert.ok(m,q.i+' '+u);C.make(p,m)}}}}ok();
console.log(n+' Chess checks passed');
