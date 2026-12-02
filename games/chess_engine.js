/* 鳩特西洋棋：規則、記法、限時搜尋。正數白方、負數黑方。
   1 士兵 P、2 騎士 N、3 主教 B、4 城堡 R、5 皇后 Q、6 國王 K。
   棋盤採 0x88 編號：sq = 列×16 + 行；列 0 是第 8 橫列（黑方底線），列 7 是第 1 橫列（白方底線）；行 0 是 a、行 7 是 h。
   規則依 FIDE《西洋棋規則》：入堡、吃過路兵、升變、將死、逼和、三次重複、五十步、子力不足。 */
(function (root) {
  'use strict';
  const P=1,N=2,B=3,R=4,Q=5,K=6,INF=1000000,MATE=900000;
  const NOFF=[-33,-31,-18,-14,14,18,31,33],BOFF=[-17,-15,15,17],ROFF=[-16,-1,1,16],KOFF=[-17,-16,-15,-1,1,15,16,17];
  const VAL=[0,100,320,335,500,960,0];
  const EP=1,CASTLE=2,DOUBLE=4;
  const ok=s=>!(s&0x88);
  const row=s=>s>>4,col=s=>s&7;
  const move=(f,t,pr=0,fl=0)=>f|(t<<7)|(pr<<14)|(fl<<17);
  const from=m=>m&127,to=m=>(m>>7)&127,promo=m=>(m>>14)&7,flags=m=>(m>>17)&7;
  const sqName=s=>'abcdefgh'[col(s)]+(8-row(s));
  const sqOf=n=>(8-Number(n[1]))*16+n.charCodeAt(0)-97;
  /* 入堡權：1 白短、2 白長、4 黑短、8 黑長。城堡或國王離開原位就失去權利。 */
  const CRM=new Int8Array(128).fill(15);CRM[116]=12;CRM[119]=14;CRM[112]=13;CRM[4]=3;CRM[7]=11;CRM[0]=7;

  /* ---------- Zobrist（兩組 32 位元，降低碰撞） ---------- */
  let seed=0x2545f491;function rnd(){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed|0}
  const Z1=new Int32Array(13*128),Z2=new Int32Array(13*128);for(let i=0;i<13*128;i++){Z1[i]=rnd();Z2[i]=rnd()}
  const ZS1=rnd(),ZS2=rnd(),ZC1=Int32Array.from({length:16},rnd),ZC2=Int32Array.from({length:16},rnd),ZE1=Int32Array.from({length:8},rnd),ZE2=Int32Array.from({length:8},rnd);
  const zi=(pc,s)=>(pc+6)*128+s;
  function rehash(p){let a=0,b=0;for(let s=0;s<128;s++){if(!ok(s)||!p.b[s])continue;a^=Z1[zi(p.b[s],s)];b^=Z2[zi(p.b[s],s)]}
    if(p.side<0){a^=ZS1;b^=ZS2}a^=ZC1[p.castle];b^=ZC2[p.castle];if(p.ep>=0){a^=ZE1[col(p.ep)];b^=ZE2[col(p.ep)]}p.h1=a;p.h2=b}

  /* ---------- 局面 ---------- */
  const START='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const LETTER={p:P,n:N,b:B,r:R,q:Q,k:K};
  function fromFEN(fen){const [board,side='w',cr='-',ep='-',half='0',full='1']=String(fen).trim().split(/\s+/),b=new Int8Array(128);let r=0,c=0;
    for(const ch of board){if(ch==='/'){r++;c=0;continue}if(/\d/.test(ch)){c+=Number(ch);continue}const t=LETTER[ch.toLowerCase()];if(!t||r>7||c>7)throw Error('FEN');b[r*16+c]=ch===ch.toUpperCase()?t:-t;c++}
    let castle=0;for(const ch of cr){castle|={K:1,Q:2,k:4,q:8}[ch]||0}
    const p={b,side:side==='b'?-1:1,castle,ep:ep==='-'?-1:sqOf(ep),half:Number(half)||0,full:Number(full)||1,kings:[b.indexOf(K),b.indexOf(-K)],h1:0,h2:0};
    if(p.kings[0]<0||p.kings[1]<0)throw Error('FEN');
    /* 入堡權要和棋子位置一致，避免手寫題目出錯 */
    if(b[116]!==K){p.castle&=12}if(b[119]!==R)p.castle&=~1;if(b[112]!==R)p.castle&=~2;if(b[4]!==-K){p.castle&=3}if(b[7]!==-R)p.castle&=~4;if(b[0]!==-R)p.castle&=~8;
    rehash(p);return p}
  function toFEN(p){let out='';for(let r=0;r<8;r++){let e=0;for(let c=0;c<8;c++){const v=p.b[r*16+c];if(!v){e++;continue}if(e){out+=e;e=0}const ch='?pnbrqk'[Math.abs(v)];out+=v>0?ch.toUpperCase():ch}if(e)out+=e;if(r<7)out+='/'}
    let cr='';if(p.castle&1)cr+='K';if(p.castle&2)cr+='Q';if(p.castle&4)cr+='k';if(p.castle&8)cr+='q';
    return `${out} ${p.side>0?'w':'b'} ${cr||'-'} ${p.ep>=0?sqName(p.ep):'-'} ${p.half} ${p.full}`}
  const start=()=>fromFEN(START);
  const clone=p=>({b:Int8Array.from(p.b),side:p.side,castle:p.castle,ep:p.ep,half:p.half,full:p.full,kings:p.kings.slice(),h1:p.h1,h2:p.h2});
  /* 判斷重複局面用：吃過路兵只有在真的能吃時才算局面不同 */
  function epReal(p){if(p.ep<0)return false;const s=p.side,d=s>0?16:-16;for(const x of [p.ep+d-1,p.ep+d+1])if(ok(x)&&p.b[x]===s*P)return true;return false}
  function key(p){let k=p.side>0?'w':'b';for(let s=0;s<128;s++)if(ok(s))k+=String.fromCharCode(66+p.b[s]);return k+p.castle+(epReal(p)?sqName(p.ep):'-')}
  const king=(p,s)=>p.kings[s>0?0:1];

  /* ---------- 攻擊判定 ---------- */
  function attacked(p,sq,by){const b=p.b;
    const pd=by>0?16:-16;for(const x of [sq+pd-1,sq+pd+1])if(ok(x)&&b[x]===by*P)return true;
    for(const o of NOFF){const x=sq+o;if(ok(x)&&b[x]===by*N)return true}
    for(const o of KOFF){const x=sq+o;if(ok(x)&&b[x]===by*K)return true}
    for(const o of BOFF){let x=sq+o;while(ok(x)){const v=b[x];if(v){if(v===by*B||v===by*Q)return true;break}x+=o}}
    for(const o of ROFF){let x=sq+o;while(ok(x)){const v=b[x];if(v){if(v===by*R||v===by*Q)return true;break}x+=o}}
    return false}
  const inCheck=(p,s=p.side)=>attacked(p,king(p,s),-s);

  /* ---------- 走法產生（偽合法） ---------- */
  function gen(p,capsOnly=false){const b=p.b,s=p.side,out=[];
    for(let f=0;f<128;f++){if(f&0x88){f+=7;continue}const v=b[f];if(v*s<=0)continue;const t=v*s;
      if(t===P){const d=s>0?-16:16,one=f+d,last=s>0?0:7,startRow=s>0?6:1;
        if(ok(one)&&!b[one]){if(row(one)===last){out.push(move(f,one,Q));if(!capsOnly){out.push(move(f,one,N),move(f,one,R),move(f,one,B))}}
          else if(!capsOnly){out.push(move(f,one));const two=one+d;if(row(f)===startRow&&!b[two])out.push(move(f,two,0,DOUBLE))}}
        for(const x of [one-1,one+1]){if(!ok(x))continue;if(b[x]*s<0){if(row(x)===last){out.push(move(f,x,Q));if(!capsOnly)out.push(move(f,x,N),move(f,x,R),move(f,x,B))}else out.push(move(f,x))}else if(x===p.ep)out.push(move(f,x,0,EP))}
        continue}
      if(t===N||t===K){for(const o of (t===N?NOFF:KOFF)){const x=f+o;if(!ok(x))continue;const c=b[x];if(c*s>0)continue;if(capsOnly&&!c)continue;out.push(move(f,x))}
        if(t===K&&!capsOnly&&p.castle){const home=s>0?116:4,ks=s>0?1:4,qs=s>0?2:8;
          if(f===home){if((p.castle&ks)&&!b[f+1]&&!b[f+2]&&b[f+3]===s*R&&!attacked(p,f,-s)&&!attacked(p,f+1,-s)&&!attacked(p,f+2,-s))out.push(move(f,f+2,0,CASTLE));
            if((p.castle&qs)&&!b[f-1]&&!b[f-2]&&!b[f-3]&&b[f-4]===s*R&&!attacked(p,f,-s)&&!attacked(p,f-1,-s)&&!attacked(p,f-2,-s))out.push(move(f,f-2,0,CASTLE))}}
        continue}
      for(const o of (t===B?BOFF:t===R?ROFF:KOFF)){let x=f+o;while(ok(x)){const c=b[x];if(c*s>0)break;if(c){out.push(move(f,x));break}if(!capsOnly)out.push(move(f,x));x+=o}}
    }return out}

  /* ---------- 走子與還原 ---------- */
  function make(p,m){const b=p.b,s=p.side,f=from(m),t=to(m),pr=promo(m),fl=flags(m),pc=b[f];
    const rec={cap:b[t],capSq:t,castle:p.castle,ep:p.ep,half:p.half,h1:p.h1,h2:p.h2};let a=p.h1,z=p.h2;
    if(fl&EP){rec.capSq=t+(s>0?16:-16);rec.cap=b[rec.capSq];b[rec.capSq]=0;a^=Z1[zi(rec.cap,rec.capSq)];z^=Z2[zi(rec.cap,rec.capSq)]}
    else if(rec.cap){a^=Z1[zi(rec.cap,t)];z^=Z2[zi(rec.cap,t)]}
    const np=pr?pr*s:pc;b[t]=np;b[f]=0;a^=Z1[zi(pc,f)]^Z1[zi(np,t)];z^=Z2[zi(pc,f)]^Z2[zi(np,t)];
    if(fl&CASTLE){const rf=t>f?f+3:f-4,rt=t>f?f+1:f-1,rv=b[rf];b[rt]=rv;b[rf]=0;a^=Z1[zi(rv,rf)]^Z1[zi(rv,rt)];z^=Z2[zi(rv,rf)]^Z2[zi(rv,rt)]}
    if(pc===s*K)p.kings[s>0?0:1]=t;
    a^=ZC1[p.castle];z^=ZC2[p.castle];p.castle&=CRM[f]&CRM[t];a^=ZC1[p.castle];z^=ZC2[p.castle];
    if(p.ep>=0){a^=ZE1[col(p.ep)];z^=ZE2[col(p.ep)]}p.ep=fl&DOUBLE?(f+t)>>1:-1;if(p.ep>=0){a^=ZE1[col(p.ep)];z^=ZE2[col(p.ep)]}
    p.half=(pc===s*P||rec.cap)?0:p.half+1;if(s<0)p.full++;
    p.side=-s;a^=ZS1;z^=ZS2;p.h1=a;p.h2=z;return rec}
  function unmake(p,m,rec){const b=p.b,s=-p.side,f=from(m),t=to(m),pr=promo(m),fl=flags(m);p.side=s;
    const pc=pr?s*P:b[t];b[f]=pc;b[t]=0;b[rec.capSq]=rec.cap;
    if(fl&CASTLE){const rf=t>f?f+3:f-4,rt=t>f?f+1:f-1;b[rf]=b[rt];b[rt]=0}
    if(pc===s*K)p.kings[s>0?0:1]=f;
    p.castle=rec.castle;p.ep=rec.ep;p.half=rec.half;if(s<0)p.full--;p.h1=rec.h1;p.h2=rec.h2}
  function legal(p){const s=p.side,out=[];for(const m of gen(p)){const u=make(p,m),bad=attacked(p,king(p,s),-s);unmake(p,m,u);if(!bad)out.push(m)}return out}
  function perft(p,d){if(d===0)return 1;let n=0;const s=p.side;for(const m of gen(p)){const u=make(p,m);if(!attacked(p,king(p,s),-s))n+=d===1?1:perft(p,d-1);unmake(p,m,u)}return n}

  /* ---------- 記法 ---------- */
  const NAMES=['','士兵','騎士','主教','城堡','皇后','國王'],SHORT=['','兵','騎','教','堡','后','王'],LET=['','','N','B','R','Q','K'];
  const names=v=>NAMES[Math.abs(v)]||'',short=v=>SHORT[Math.abs(v)]||'';
  function after(p,m){const u=make(p,m),check=inCheck(p),mate=check&&!legal(p).length;unmake(p,m,u);return {check,mate}}
  function san(p,m){const f=from(m),t=to(m),v=p.b[f],ty=Math.abs(v),pr=promo(m),fl=flags(m),cap=!!p.b[t]||!!(fl&EP);let s;
    if(fl&CASTLE)s=t>f?'O-O':'O-O-O';
    else if(ty===P){s=(cap?'abcdefgh'[col(f)]+'x':'')+sqName(t)+(pr?'='+LET[pr]:'')}
    else{const others=legal(p).filter(x=>x!==m&&to(x)===t&&p.b[from(x)]===v);let dis='';
      if(others.length){const sameCol=others.some(x=>col(from(x))===col(f)),sameRow=others.some(x=>row(from(x))===row(f));
        dis=!sameCol?'abcdefgh'[col(f)]:!sameRow?String(8-row(f)):sqName(f)}
      s=LET[ty]+dis+(cap?'x':'')+sqName(t)}
    const a=after(p,m);return s+(a.mate?'#':a.check?'+':'')}
  /* 中文說明：騎士到 f3、城堡吃 c6 騎士、Castling（短）、士兵到 e8，Promotion 成皇后 */
  function zh(p,m){const f=from(m),t=to(m),v=p.b[f],pr=promo(m),fl=flags(m);
    if(fl&CASTLE)return t>f?'Castling（短）':'Castling（長）';
    if(fl&EP)return '士兵 En passant 到 '+sqName(t);
    const c=p.b[t],head=names(v)+(c?'吃 '+sqName(t)+' '+names(c):'到 '+sqName(t));
    return pr?head+'，Promotion 成'+names(pr):head}
  /* 從 UCI 字串（如 e2e4、e7e8q）找出合法走法 */
  function parseUci(p,u){const f=sqOf(u.slice(0,2)),t=sqOf(u.slice(2,4)),pr=u[4]?LETTER[u[4].toLowerCase()]:0;
    return legal(p).find(m=>from(m)===f&&to(m)===t&&promo(m)===(pr||(promo(m)&&Math.abs(p.b[f])===P?Q:0)))||0}
  const uci=m=>sqName(from(m))+sqName(to(m))+(promo(m)?'?pnbrqk'[promo(m)]:'');

  /* ---------- 勝負與和棋 ---------- */
  function insufficient(p){const minors=[];for(let s=0;s<128;s++){if(!ok(s))continue;const t=Math.abs(p.b[s]);if(!t||t===K)continue;if(t===P||t===R||t===Q)return false;minors.push({t,s,c:Math.sign(p.b[s])})}
    if(minors.length<=1)return true;
    /* 只剩同色格主教（不論屬於哪一方）也無法將死 */
    if(minors.every(x=>x.t===B)){const sq=x=>(row(x.s)+col(x.s))&1;return minors.every(x=>sq(x)===sq(minors[0]))}
    return false}
  function status(p,history=[]){const ms=legal(p);
    if(!ms.length)return inCheck(p)?{over:true,winner:-p.side,reason:'Checkmate'}:{over:true,winner:0,reason:'Stalemate（輪到的一方無棋可走）'};
    if(insufficient(p))return {over:true,winner:0,reason:'Draw（子力不足，無法 Checkmate）'};
    const k=key(p);if(history.filter(h=>h.key===k).length>=3)return {over:true,winner:0,reason:'Draw（同一局面出現三次）'};
    if(p.half>=100)return {over:true,winner:0,reason:'Draw（五十步規則）'};
    return {over:false,check:inCheck(p)}}

  /* ---------- 評估 ---------- */
  /* 位置分以公式產生（白方視角，0x88 編號）；黑方用上下鏡射。 */
  const MG=[],EG=[];for(let t=0;t<=6;t++){MG[t]=new Int16Array(128);EG[t]=new Int16Array(128)}
  for(let s=0;s<128;s++){if(!ok(s))continue;const r=row(s),c=col(s),adv=7-r,cd=Math.max(3-c,c-4),rd=Math.max(3-r,r-4),center=6-cd-rd;
    MG[P][s]=adv*5+(c===3||c===4?[0,0,10,22,24,26,30,0][adv]:0)-(adv===1&&(c===3||c===4)?8:0)+(r===0||r===7?0:0);EG[P][s]=[0,0,8,18,32,52,80,0][adv];
    MG[N][s]=center*9-(r===7?10:0)-22;EG[N][s]=center*7-20;
    MG[B][s]=center*5-(r===7?10:0)-8+((r===c||r+c===7)?6:0);EG[B][s]=center*4-10;
    MG[R][s]=(adv===6?18:0)+(c===3||c===4?6:0);EG[R][s]=(adv===6?14:0);
    MG[Q][s]=center*3-(adv>=2&&adv<=3?0:0)-6;EG[Q][s]=center*6-14;
    MG[K][s]=r===7?[18,28,8,-6,-6,8,30,20][c]:r===6?-6:-24-adv*6;EG[K][s]=center*9-22}
  const PHASE=[0,0,1,1,2,4,0],PASS_MG=[0,4,8,12,22,36,56,0],PASS_EG=[0,10,18,30,52,85,130,0];
  function evaluate(p){const b=p.b;let mg=0,eg=0,phase=0;const pawnF=[new Int8Array(8),new Int8Array(8)],pawnMin=[new Int8Array(8).fill(8),new Int8Array(8).fill(8)],pawnMax=[new Int8Array(8).fill(-1),new Int8Array(8).fill(-1)];let bish=[0,0];
    for(let s=0;s<128;s++){if(s&0x88){s+=7;continue}const v=b[s];if(!v||Math.abs(v)!==P)continue;const i=v>0?0:1,r=row(s),c=col(s);pawnF[i][c]++;if(r<pawnMin[i][c])pawnMin[i][c]=r;if(r>pawnMax[i][c])pawnMax[i][c]=r}
    for(let s=0;s<128;s++){if(s&0x88){s+=7;continue}const v=b[s];if(!v)continue;const w=v>0,t=w?v:-v,sg=w?1:-1,ms=w?s:(7-row(s))*16+col(s),i=w?0:1,c=col(s);
      mg+=sg*(VAL[t]+MG[t][ms]);eg+=sg*(VAL[t]*(t===P?1.15:1)+EG[t][ms]);phase+=PHASE[t];
      if(t===P){const r=row(s),adv=w?7-r:r;let passed=true;
        for(let cc=Math.max(0,c-1);cc<=Math.min(7,c+1);cc++){const e=1-i;if(!pawnF[e][cc])continue;if(w?pawnMin[e][cc]<r:pawnMax[e][cc]>r){passed=false;break}}
        if(passed){mg+=sg*PASS_MG[adv];eg+=sg*PASS_EG[adv]}
        if((c===0||!pawnF[i][c-1])&&(c===7||!pawnF[i][c+1])){mg-=sg*12;eg-=sg*16}}
      else if(t===B){bish[i]++;let mob=0;for(const o of BOFF){let x=s+o;while(ok(x)&&!b[x]){mob++;x+=o}}mg+=sg*(mob-6)*4;eg+=sg*(mob-6)*4}
      else if(t===N){let mob=0;for(const o of NOFF){const x=s+o;if(ok(x)&&b[x]*sg<=0)mob++}mg+=sg*(mob-4)*4;eg+=sg*(mob-4)*3}
      else if(t===R){if(!pawnF[i][c]){const open=!pawnF[1-i][c];mg+=sg*(open?24:12);eg+=sg*(open?12:6)}let mob=0;for(const o of ROFF){let x=s+o;while(ok(x)&&!b[x]){mob++;x+=o}}mg+=sg*(mob-7)*2;eg+=sg*(mob-7)*4}
      else if(t===Q){let mob=0;for(const o of KOFF){let x=s+o,n=0;while(ok(x)&&!b[x]&&n<4){mob++;n++;x+=o}}mg+=sg*(mob-10);eg+=sg*(mob-10)*2}
      else if(t===K){const r=row(s),fr=w?-16:16;let shield=0;if(w?r>=6:r<=1){for(const dc of [-1,0,1]){const x=s+fr+dc,y=s+2*fr+dc;if(ok(x)&&b[x]===sg*P)shield+=12;else if(ok(y)&&b[y]===sg*P)shield+=6}}
        if(c>=2&&c<=5)shield-=0;mg+=sg*(shield-18);
        for(let cc=Math.max(0,c-1);cc<=Math.min(7,c+1);cc++)if(!pawnF[i][cc])mg-=sg*(pawnF[1-i][cc]?8:15)}}
    for(let i=0;i<2;i++){const sg=i?-1:1;for(let c=0;c<8;c++)if(pawnF[i][c]>1){mg-=sg*10*(pawnF[i][c]-1);eg-=sg*18*(pawnF[i][c]-1)}if(bish[i]>=2){mg+=sg*28;eg+=sg*45}}
    const ph=Math.min(24,phase);let v=(mg*ph+eg*(24-ph))/24;
    /* 殘局：優勢方把對方國王逼到邊角，國王靠近好收網 */
    if(ph<=6&&Math.abs(v)>250){const strong=v>0?0:1,ws=p.kings[strong],ls=p.kings[1-strong],lc=Math.max(3-col(ls),col(ls)-4),lr=Math.max(3-row(ls),row(ls)-4),dist=Math.max(Math.abs(col(ws)-col(ls)),Math.abs(row(ws)-row(ls)));
      v+=(strong?-1:1)*((lc+lr)*12+(7-dist)*6)}
    /* 只剩小子無兵時大幅打折，避免引擎誤以為贏棋 */
    return Math.round(v*p.side)+10}

  /* ---------- 搜尋 ---------- */
  function nonPawn(p,s){for(let x=0;x<128;x++){if(x&0x88){x+=7;continue}const v=p.b[x]*s;if(v>1&&v<6)return true}return false}
  function tick(ctx){if((++ctx.nodes&1023)===0&&now()>=ctx.deadline)ctx.stop=true;return ctx.stop}
  const now=()=>(typeof performance!=='undefined'?performance.now():Date.now());
  function score(p,m,ttm,ctx,ply){if(m===ttm)return 1e9;const c=p.b[to(m)],pr=promo(m);
    if(c||flags(m)&EP||pr)return 1e8+(c?VAL[Math.abs(c)]*10:1000)-VAL[Math.abs(p.b[from(m)])]+(pr===Q?5e6:0);
    const k=ctx.killers[ply];if(k&&k[0]===m)return 9e7;if(k&&k[1]===m)return 8e7;return ctx.hist[(from(m)<<7)|to(m)]}
  function order(p,ms,ttm,ctx,ply){const sc=ms.map(m=>score(p,m,ttm,ctx,ply)),idx=ms.map((_,i)=>i).sort((a,b)=>sc[b]-sc[a]);return idx.map(i=>ms[i])}
  function quiesce(p,alpha,beta,ctx,ply,qd){if(tick(ctx))return 0;ctx.sel=Math.max(ctx.sel,ply);const s=p.side,chk=qd<3&&inCheck(p);
    let best=-INF;if(!chk){const st=evaluate(p);if(st>=beta)return st;if(st>alpha)alpha=st;best=st;if(qd>=10)return st}
    const ms=order(p,gen(p,!chk),0,ctx,ply);let n=0;
    for(const m of ms){if(!chk){const c=p.b[to(m)];if(c&&best+VAL[Math.abs(c)]+220<alpha&&!promo(m))continue}
      const u=make(p,m);if(attacked(p,king(p,s),-s)){unmake(p,m,u);continue}n++;const v=-quiesce(p,-beta,-alpha,ctx,ply+1,qd+1);unmake(p,m,u);if(ctx.stop)return 0;
      if(v>best){best=v;if(v>alpha){alpha=v;if(v>=beta)return v}}}
    if(chk&&!n)return -MATE+ply;return best}
  function repeated(p,ctx,ply){const h=p.h1;for(let i=ply-2;i>=0&&i>=ply-p.half;i-=2)if(ctx.path[i]===h)return true;
    const g=ctx.game;for(let i=g.length-1,n=0;i>=0&&n<p.half-ply;i--,n++)if(g[i]===h)return true;return false}
  function search(p,d,alpha,beta,ctx,ply,nullOk){if(tick(ctx))return 0;const s=p.side;
    if(ply>0){if(p.half>=100||repeated(p,ctx,ply))return 0;
      /* 殺棋距離剪枝 */
      alpha=Math.max(alpha,-MATE+ply);beta=Math.min(beta,MATE-ply-1);if(alpha>=beta)return alpha}
    ctx.path[ply]=p.h1;const chk=inCheck(p);if(chk)d++;
    if(d<=0)return quiesce(p,alpha,beta,ctx,ply,0);
    const e=ctx.tt.get(p.h1),hit=e&&e.h2===p.h2;let ttm=hit?e.m:0;
    if(hit&&ply>0&&e.d>=d){const v=e.v>MATE-1000?e.v-ply:e.v<-MATE+1000?e.v+ply:e.v;if(e.f===0||(e.f===1&&v>=beta)||(e.f===2&&v<=alpha))return v}
    const pv=beta-alpha>1;let st=null;
    if(!chk&&!pv){st=evaluate(p);
      /* 反向無用剪枝：淺層局面已經遠超 beta */
      if(d<=3&&st-120*d>=beta&&Math.abs(beta)<MATE-1000)return st;
      /* 空著剪枝 */
      if(nullOk&&d>=3&&st>=beta&&nonPawn(p,s)){const oep=p.ep,oh1=p.h1,oh2=p.h2;if(oep>=0){p.h1^=ZE1[col(oep)];p.h2^=ZE2[col(oep)]}p.ep=-1;p.side=-s;p.h1^=ZS1;p.h2^=ZS2;
        const v=-search(p,d-3-(d>6?1:0),-beta,-beta+1,ctx,ply+1,false);p.side=s;p.ep=oep;p.h1=oh1;p.h2=oh2;if(ctx.stop)return 0;if(v>=beta)return Math.abs(v)>MATE-1000?beta:v}}
    if(!ttm&&pv&&d>=5){search(p,d-3,alpha,beta,ctx,ply,false);const e2=ctx.tt.get(p.h1);if(e2&&e2.h2===p.h2)ttm=e2.m}
    const ms=order(p,gen(p),ttm,ctx,ply);let best=-INF,bm=0,n=0;const old=alpha;
    for(const m of ms){const cap=p.b[to(m)]||(flags(m)&EP),pr=promo(m);
      /* 淺層無用剪枝：安靜步看起來救不回來就略過 */
      if(!pv&&!chk&&n>0&&d<=2&&!cap&&!pr){if(st===null)st=evaluate(p);if(st+110*d<=alpha&&Math.abs(alpha)<MATE-1000)continue}
      const u=make(p,m);if(attacked(p,king(p,s),-s)){unmake(p,m,u);continue}n++;
      const gives=inCheck(p);let v;
      if(n===1)v=-search(p,d-1,-beta,-alpha,ctx,ply+1,true);
      else{let r=0;if(d>=3&&n>3&&!cap&&!pr&&!chk&&!gives){r=n>8?2:1;if(pv)r=Math.max(0,r-1)}
        v=-search(p,d-1-r,-alpha-1,-alpha,ctx,ply+1,true);if(v>alpha&&r)v=-search(p,d-1,-alpha-1,-alpha,ctx,ply+1,true);
        if(v>alpha&&v<beta)v=-search(p,d-1,-beta,-alpha,ctx,ply+1,true)}
      unmake(p,m,u);if(ctx.stop)return 0;
      if(v>best){best=v;bm=m;if(v>alpha){alpha=v;if(v>=beta){if(!cap&&!pr){const k=ctx.killers[ply]||(ctx.killers[ply]=[0,0]);if(k[0]!==m){k[1]=k[0];k[0]=m}ctx.hist[(from(m)<<7)|to(m)]+=d*d}break}}}}
    if(!n)return chk?-MATE+ply:0;
    if(ctx.tt.size>400000)ctx.tt.clear();
    const tv=best>MATE-1000?best+ply:best<-MATE+1000?best-ply:best;ctx.tt.set(p.h1,{h2:p.h2,d,v:tv,m:bm,f:best<=old?2:best>=beta?1:0});return best}

  const TIMES=[80,200,600,1600,4200],DEPTHS=[1,2,4,7,30],NOISE=[160,70,18,0,0],BLUNDER=[.25,.08,0,0,0];
  function think(pos,opt={}){if(opt.scan)return {mate:mateScan(clone(pos),opt.scan,opt.time||1500)};const p=clone(pos),level=opt.level??2,root=legal(p);if(!root.length)return {m:0,score:inCheck(p)?-MATE:0,depth:0,nodes:0};
    if(root.length===1&&!opt.analyze)return {m:root[0],score:evaluate(p),depth:0,nodes:0};
    if(Math.random()<(BLUNDER[level]||0))return {m:root[Math.random()*root.length|0],score:0,depth:0,nodes:0};
    if(opt.book&&opt.book.length){const bk=opt.book.map(u=>parseUci(p,u)).filter(Boolean);if(bk.length)return {m:bk[Math.random()*bk.length|0],score:0,depth:0,nodes:0,book:true}}
    const ctx={nodes:0,sel:0,deadline:now()+(opt.time||TIMES[level]),stop:false,tt:new Map(),killers:[],hist:new Int32Array(16384),path:[],game:(opt.hist||[]).slice(-120)};
    const noise=opt.noise??NOISE[level],maxD=opt.lapse?1:(opt.depth||DEPTHS[level]),s=p.side,scores=new Map();let best=root[0],bestScore=-INF,done=0;
    for(let d=1;d<=maxD;d++){const rn=new Map();if(noise)for(const m of root)rn.set(m,(Math.random()*2-1)*noise);
      const list=d===1?order(p,root,0,ctx,0):root.slice().sort((a,b)=>(scores.get(b)??-INF)-(scores.get(a)??-INF));let alpha=-INF,bm=0,bs=-INF,i=0;ctx.path[0]=p.h1;
      for(const m of list){const u=make(p,m);let v;if(i===0||noise)v=-search(p,d-1,-INF,noise?INF:-alpha,ctx,1,true);
        else{v=-search(p,d-1,-alpha-1,-alpha,ctx,1,true);if(v>alpha&&!ctx.stop)v=-search(p,d-1,-INF,-alpha,ctx,1,true)}
        unmake(p,m,u);if(ctx.stop)break;i++;v+=rn.get(m)||0;scores.set(m,v);if(v>bs){bs=v;bm=m}if(v>alpha)alpha=v}
      if(ctx.stop&&!bm)break;if(bm&&(!ctx.stop||bs>bestScore-30)){best=bm;bestScore=bs;done=d}if(ctx.stop)break;
      if(Math.abs(bestScore)>MATE-1000&&d>3)break;if(!opt.depth&&now()>ctx.deadline-((opt.time||TIMES[level])*.45)&&d>=2)break}
    return {m:best,score:bestScore,depth:done,nodes:ctx.nodes}}

  /* ---------- 殺局：攻方每一步都要將軍（之後的殺局題用） ---------- */
  function mateMoves(p,plies,memo=new Map(),checksOnly=false){const out=[];const s=p.side;
    for(const m of legal(p)){const u=make(p,m);let yes=false;const chk=inCheck(p);
      if(chk||!checksOnly){const rs=legal(p);if(!rs.length)yes=chk;else if(plies>=3){yes=rs.every(r=>{const z=make(p,r),k=p.h1+':'+p.h2+':'+(plies-2);let a=memo.get(k);if(a===undefined){a=mateMoves(p,plies-2,memo,checksOnly).length>0;memo.set(k,a)}unmake(p,r,z);return a})}}
      unmake(p,m,u);if(yes)out.push(m)}void s;return out}
  /* 連將殺掃描（新手鼓勵用）：攻方每一步都要 Check，回傳最短的 1／3／5 步殺，沒有就回傳 0；超過時間就放棄 */
  function mateScan(p,maxPlies=5,ms=1500){const dl=now()+ms,memo=new Map();let n=0;
    const can=plies=>{if((++n&255)===0&&now()>dl)throw 0;
      for(const m of legal(p)){const u=make(p,m);let yes=false;if(inCheck(p)){const rs=legal(p);yes=!rs.length||(plies>=3&&rs.every(r=>{const z=make(p,r),k=p.h1+':'+p.h2+':'+(plies-2);let a=memo.get(k);if(a===undefined){a=can(plies-2);memo.set(k,a)}unmake(p,r,z);return a}))}
        unmake(p,m,u);if(yes)return true}return false};
    try{for(const k of [1,3,5])if(k<=maxPlies&&can(k))return k}catch(e){}return 0}
  function escape(p,plies){const ms=legal(p);for(const m of ms){const u=make(p,m),safe=plies<1||!mateMoves(p,plies).length;unmake(p,m,u);if(safe)return m}return ms[0]||0}

  /* ---------- 開局庫（大師鳩特用）：常見主流變化，雙方都可依此應對 ---------- */
  const BOOK=[
    'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 d7d6 c2c3 e8g8',
    'e2e4 e7e5 g1f3 b8c6 f1b5 g8f6 e1g1 f6e4 d2d4 e4d6 b5c6 d7c6 d4e5 d6f5',
    'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d3 d7d6 e1g1 e8g8',
    'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8e7 e1g1 e8g8 f1e1 d7d6',
    'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 g8f6 d4c6 b7c6 e4e5 d8e7',
    'e2e4 e7e5 g1f3 g8f6 f3e5 d7d6 e5f3 f6e4 d2d4 d6d5 f1d3',
    'e2e4 e7e5 b1c3 g8f6 g1f3 b8c6 f1b5 f8b4',
    'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6 c1e3 e7e5 d4b3',
    'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3 e7e5 d4b5 d7d6',
    'e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 a7a6 f1d3 g8f6 e1g1',
    'e2e4 c7c5 b1c3 b8c6 g2g3 g7g6 f1g2 f8g7 d2d3 d7d6',
    'e2e4 e7e6 d2d4 d7d5 b1c3 g8f6 c1g5 f8e7 e4e5 f6d7 g5e7 d8e7',
    'e2e4 e7e6 d2d4 d7d5 e4e5 c7c5 c2c3 b8c6 g1f3 d8b6 a2a3',
    'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5 e4g3 f5g6 h2h4 h7h6',
    'e2e4 c7c6 d2d4 d7d5 e4e5 c8f5 g1f3 e7e6 f1e2 c6c5',
    'e2e4 d7d5 e4d5 d8d5 b1c3 d5a5 d2d4 g8f6 g1f3 c8f5',
    'e2e4 g8f6 e4e5 f6d5 d2d4 d7d6 g1f3 c8g4 f1e2 e7e6',
    'e2e4 d7d6 d2d4 g8f6 b1c3 g7g6 g1f3 f8g7 f1e2 e8g8 e1g1',
    'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7 e2e3 e8g8 g1f3 h7h6 g5h4 b7b6',
    'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 d5c4 a2a4 c8f5 e2e3 e7e6',
    'd2d4 d7d5 c2c4 d5c4 g1f3 g8f6 e2e3 e7e6 f1c4 c7c5 e1g1 a7a6',
    'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6 g1f3 e8g8 f1e2 e7e5 e1g1 b8c6',
    'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4 e2e3 e8g8 f1d3 d7d5 g1f3 c7c5',
    'd2d4 g8f6 c2c4 e7e6 g1f3 b7b6 g2g3 c8b7 f1g2 f8e7 e1g1 e8g8',
    'd2d4 g8f6 c2c4 g7g6 b1c3 d7d5 c4d5 f6d5 e2e4 d5c3 b2c3 f8g7 f1c4 c7c5',
    'd2d4 g8f6 c2c4 c7c5 d4d5 e7e6 b1c3 e6d5 c4d5 d7d6',
    'd2d4 d7d5 g1f3 g8f6 c1f4 e7e6 e2e3 c7c5 c2c3 b8c6 b1d2 f8d6',
    'd2d4 g8f6 g1f3 e7e6 c1g5 c7c5 e2e3 b7b6',
    'c2c4 e7e5 b1c3 g8f6 g1f3 b8c6 g2g3 d7d5 c4d5 f6d5 f1g2',
    'c2c4 g8f6 b1c3 e7e6 g1f3 d7d5 d2d4 f8e7',
    'c2c4 c7c5 g1f3 b8c6 b1c3 g7g6 g2g3 f8g7 f1g2',
    'g1f3 d7d5 g2g3 g8f6 f1g2 e7e6 e1g1 f8e7 d2d3 e8g8',
    'g1f3 g8f6 c2c4 e7e6 b1c3 d7d5 d2d4 f8e7'].map(l=>l.split(' '));
  function bookMoves(played){return [...new Set(BOOK.filter(l=>l.length>played.length&&played.every((u,i)=>l[i]===u)).map(l=>l[played.length]))]}

  const api={BOOK,bookMoves,P,N,B,R,Q,K,VAL,INF,MATE,START,start,fromFEN,toFEN,clone,key,king,attacked,inCheck,gen,legal,make,unmake,perft,move,from,to,promo,flags,EP,CASTLE,DOUBLE,
    sqName,sqOf,row,col,names,short,NAMES,san,zh,uci,parseUci,status,insufficient,evaluate,think,mateMoves,escape,rehash};
  root.Chess=api;if(typeof module!=='undefined')module.exports=api;
  if(typeof document==='undefined'&&typeof postMessage==='function'&&typeof module==='undefined')root.onmessage=e=>{try{const d=e.data,p=fromFEN(d.fen);postMessage({id:d.id,...think(p,d.opt||{})})}catch(err){postMessage({id:e.data&&e.data.id,error:String(err)})}};
})(typeof self!=='undefined'?self:globalThis);
