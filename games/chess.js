/* 鳩特西洋棋：與象棋、將棋相同的模式、操作與榮譽榜規格。
   畫面層（目前為 2D）只負責畫棋盤與動畫；規則、電腦、存檔都在這裡，之後加 3D 時共用。 */
(function(){
  'use strict';
  const C=window.Chess,PCS=window.ChessPieces||{},LESSONS=(window.ChessLessons||{lessons:[]}).lessons,$=id=>document.getElementById(id);
  const LEVELS=['嬰兒鳩特','幼年鳩特','青年鳩特','成年鳩特','大師鳩特'];
  const LEVEL_INFO=['常常只看眼前，偶爾還會亂走一步，適合第一次下西洋棋。','會比較吃子得失，但看得不遠，偶爾會失手。','會往前推算好幾步，留意 Fork（叉子）、Pin（牽制）這類戰術，但偶爾會粗心只看眼前。','認真計算攻防與交換，不輕易白送棋子。','熟悉主流開局，記住算過的局面，深入推算。每步最多思考約 4 秒。'];
  const LS={get(k,d){try{const s=localStorage.getItem(k);return s==null?d:JSON.parse(s)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const prefs=LS.get('cs_prefs',{}),OPT={level:2,side:1,hc:'none',autoFlip:false,...prefs};
  let G=null,selected=-1,epoch=0,lastFocus=null,toastTimer,bannerTimer,rankLevel=2,rankTab='cloud',rankRequest=0,promoPick=null;
  let muted=!!OPT.muted,musicOn=false,musicWanted=!!OPT.music,guides=!!OPT.guides,names=!!OPT.names,lastTick=performance.now();
  const jobs=new Set(),RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt=ms=>{const sec=Math.floor(ms/1000);return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')};
  const PT=[0,1,3,3,5,9,0];
  function savePrefs(){LS.set('cs_prefs',{level:OPT.level,side:OPT.side,hc:OPT.hc,autoFlip:OPT.autoFlip,dim:OPT.dim,cam:OPT.cam,muted,guides,names,music:musicWanted})}
  function toast(s){$('toast').textContent=s;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2600)}
  /* 大理石牌匾裝飾：左下倚著一支權杖、右上角掛著十字架項鏈 */
  let decoId=0;
  function deco(){const k='d'+(++decoId),g=`url(#${k}g)`,o=`url(#${k}o)`;
    return `<svg class="deco scepter" viewBox="0 0 40 220" aria-hidden="true"><defs><linearGradient id="${k}g" x1="0" x2="1"><stop offset="0" stop-color="#7a5418"/><stop offset=".45" stop-color="#f8e19a"/><stop offset=".7" stop-color="#d1a548"/><stop offset="1" stop-color="#6e4a12"/></linearGradient><radialGradient id="${k}o" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="#fff6d2"/><stop offset=".5" stop-color="#dcb052"/><stop offset="1" stop-color="#6e4a12"/></radialGradient></defs>
      <rect x="16.5" y="50" width="7" height="156" rx="2.5" fill="${g}"/><g fill="${g}"><rect x="13" y="76" width="14" height="6" rx="2"/><rect x="13" y="128" width="14" height="6" rx="2"/><rect x="13" y="178" width="14" height="6" rx="2"/><path d="M9 43h22l-4 10H13z"/></g>
      <circle cx="20" cy="209" r="6.5" fill="${o}"/><circle cx="20" cy="30" r="14" fill="${o}"/><path d="M6 30h28M20 16v28" stroke="#7a5418" stroke-width="1.4" opacity=".75"/><circle cx="20" cy="30" r="4" fill="#b3261e" stroke="#ffd9cf" stroke-width=".8"/>
      <path d="M20 2v15M14 8h12" stroke="${g}" stroke-width="4.6" stroke-linecap="round"/></svg>
      <svg class="deco cross" viewBox="0 0 120 170" aria-hidden="true"><path d="M2 10C38 0 80 2 99 22S108 60 100 84" fill="none" stroke="#e8c675" stroke-width="3.6" stroke-linecap="round" stroke-dasharray="0 6.2"/>
      <path d="M2 10C38 0 80 2 99 22S108 60 100 84" fill="none" stroke="#6e4a12" stroke-width="1" stroke-dasharray="0 6.2" stroke-linecap="round" opacity=".5" transform="translate(.8 .8)"/>
      <circle cx="100" cy="88" r="4.2" fill="none" stroke="${g}" stroke-width="2.4"/>
      <g fill="${g}" stroke="#6e4a12" stroke-width=".8"><rect x="95.5" y="92" width="9" height="66" rx="2"/><rect x="81" y="106" width="38" height="9" rx="2"/></g>
      <circle cx="100" cy="110.5" r="3.6" fill="#b3261e" stroke="#ffd9cf" stroke-width=".7"/></svg>`}
  function banner(s,cls=''){const b=$('banner'),c=[...s];const latin=/[A-Za-z]/.test(s);b.innerHTML=latin?deco()+'<span class="w">'+s+'</span>':c.map(x=>'<span>'+x+'</span>').join('');b.className=(latin?'latin':c.length>2?'four':'two')+(cls?' '+cls:'');const r=($('boardWrap').classList.contains('is3d')?$('boardWrap'):$('board')).getBoundingClientRect();if(r&&Number.isFinite(r.left)&&r.width){b.style.left=(r.left+r.width/2)+'px';b.style.top=(r.top+r.height/2)+'px'}void b.offsetWidth;b.classList.add('show');clearTimeout(bannerTimer);bannerTimer=setTimeout(()=>$('banner').classList.remove('show'),1400)}
  const SND=window.ChessAudio||{sfx(){},music(){},unlock(){},tension(){}};
  function ac(){SND.unlock();if(typeof VO!=='undefined'&&VO)VO.load()}
  function sfx(type){if(!muted)SND.sfx(type)}
  /* 真人錄音台詞（鳩特老師親錄）：Check、Checkmate、White／Black wins、Stalemate、I resign、Promotion；沒載好就用裝置英文語音 */
  const VO=window.JutorVoice?JutorVoice(()=>SND.ctx&&SND.ctx(),{check:'voice/ch_check.m4a',mate:'voice/ch_checkmate.m4a',white:'voice/ch_white_win.m4a',black:'voice/ch_black_win.m4a',stalemate:'voice/ch_stalemate.m4a',resign:'voice/ch_resign.m4a',promo:'voice/ch_promotion.m4a',over:'voice/ch_its_over.m4a'}):null;
  function sayEn(t,o){o=o||{};try{const sp=window.speechSynthesis;if(!sp||!window.SpeechSynthesisUtterance)return;const u=new SpeechSynthesisUtterance(t);u.lang='en-US';const v=sp.getVoices().find(v=>/^en[-_]US/i.test(v.lang))||sp.getVoices().find(v=>/^en/i.test(v.lang));if(v)u.voice=v;if(!o.queue)sp.cancel();sp.speak(u)}catch(e){}}
  function speak(k,t,o){if(muted)return;if(VO&&VO.play(k,o))return;sayEn(t,o)}
  const voiceIdle=()=>muted||!((VO&&VO.busy())||(window.speechSynthesis&&speechSynthesis.speaking));
  addEventListener('load',()=>setTimeout(()=>{try{if(VO)VO.load()}catch(e){}},2500));
  function music(){SND.music(musicOn)}

  /* ---------- 棋子圖：轉成 CSS 背景，一次產生 ---------- */
  (function pieceStyles(){const st=document.createElement('style');let css='';for(const k of Object.keys(PCS)){const cls=(k===k.toUpperCase()?'w':'b')+k.toUpperCase();css+=`.pc-${cls}{background-image:url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(PCS[k])}")}`}st.textContent=css;document.head.appendChild(st)})();
  const pcCls=v=>'pc-'+(v>0?'w':'b')+'?PNBRQK'[Math.abs(v)];
  const pieceHTML=(v,extra='')=>`<span class="pc ${pcCls(v)}${extra}"><i class="nm">${C.names(v)}</i></span>`;

  /* ---------- 電腦：背景執行緒 ---------- */
  function cancelJobs(){epoch++;for(const j of jobs)j.cancel();jobs.clear();if(G){G.thinking=false;G.pending=null}}
  /* 斷網保護：引擎原始碼在連線時先讀進記憶體，之後用 Blob 開背景執行緒；若仍開不起來，改在主執行緒限時計算。 */
  let ENGINE_URL='chess_engine.js';
  try{fetch('chess_engine.js',{cache:'force-cache'}).then(r=>r.ok?r.text():Promise.reject()).then(t=>{ENGINE_URL=URL.createObjectURL(new Blob([t],{type:'text/javascript'}))}).catch(()=>{})}catch(e){}
  function ask(pos,opt){return new Promise(resolve=>{let done=false,worker,timer;const finish=r=>{if(done)return;done=true;clearTimeout(timer);worker?.terminate();jobs.delete(job);resolve(r)};const job={cancel:()=>finish(null)};jobs.add(job);
    const snap=C.clone(pos),local=()=>{if(done)return;worker?.terminate();worker=null;clearTimeout(timer);setTimeout(()=>{if(!done)try{finish(C.think(C.clone(snap),{...opt,time:Math.min(opt.time||1200,opt.scan?300:1200)}))}catch(err){finish(null)}},20)};
    try{worker=new Worker(ENGINE_URL);worker.onmessage=e=>e.data.error?local():finish(e.data);worker.onerror=e=>{e?.preventDefault?.();local()};worker.postMessage({id:epoch,fen:C.toFEN(pos),opt});timer=setTimeout(local,(opt.time||4200)+2500)}
    catch(e){local()}})}
  const histHashes=()=>G.history.slice(0,-1).map(h=>h.h1);

  /* ---------- 彈窗 ---------- */
  const paused=()=>$('modal').hidden===false||document.hidden;
  function hideModal(){$('modal').hidden=true;$('app').inert=false}
  /* emoji 互動（emoji_reactions.js）：真人座位才有按鈕；教學、挑戰等模式不顯示。
     棋盤會翻轉（自動翻轉／翻轉鍵），所以白、黑各有一個固定的掛點跟著自己的名牌搬，泡泡與冷卻不會因為翻面被清掉 */
  const emo=window.JutorEmoji?JutorEmoji.create({muted:()=>muted,audio:()=>SND.ctx&&SND.ctx()}):null;
  const emoSeat=emo&&Object.fromEntries([1,-1].map(s=>{const e=document.createElement('span');e.className='emo-seat';return [s,e]}));
  function syncEmoji(name){if(!emo)return;emo.setPlayers(G.mode!=='game'||G.preview?[]:[['opponent',-G.view],['self',G.view]].map(([id,s])=>{const plate=$(id),a=emoSeat[s];if(a.parentNode!==plate){emo.close();plate.appendChild(a)}return {id:s===1?'white':'black',name:name(s),anchor:a,tip:plate.querySelector('.player-mark'),canSend:G.pvp||s===G.me}}))}
  function modal(html){emo?.close();lastFocus=document.activeElement;tick();closePromo();$('box').classList.remove('wide-box');$('box').innerHTML=html;$('modal').hidden=false;$('app').inert=true;$('box').focus();lastTick=performance.now()}
  function closeModal(){if(G?.preview)return showMenu();tick();hideModal();lastTick=performance.now();if(lastFocus?.isConnected)lastFocus.focus();if(G?.pending){const fn=G.pending;G.pending=null;fn()}else if(G?.mode==='game'&&!G.over&&!G.thinking)settle()}
  function tick(){const now=performance.now();if(G?.mode==='game'&&!G.preview&&!G.over&&!paused())G.elapsed+=Math.min(now-lastTick,1500);lastTick=now;if(G)$('clock').textContent=fmt(G.elapsed||0)}

  /* ---------- 局面狀態 ---------- */
  function state(pos,mode='game',extra={}){cancelJobs();emo?.clear();clearAnim();SND.tension(false);document.querySelectorAll?.('.petal').forEach(e=>e.remove());
    G={p:C.clone(pos),initial:C.toFEN(pos),mode,moves:[],history:[{key:C.key(pos),h1:pos.h1}],elapsed:0,me:1,pvp:false,view:1,level:OPT.level,hc:'none',over:false,thinking:false,hinted:false,undid:false,autoFlip:false,...extra};
    selected=-1;lastTick=performance.now();$('tipBox').hidden=true;return G}
  const animWait=()=>G&&G.anim?Math.max(0,G.anim.end-performance.now()):0;
  function later(fn,ms=0){const g=G;setTimeout(()=>{if(G===g)fn()},animWait()+ms)}

  /* ---------- 2D 畫面層 ---------- */
  /* 顯示位置 v（0～63，左上角起算）與 0x88 編號互換；view=1 白方在下，view=-1 黑方在下 */
  const toSq=v=>G.view===1?(v>>3)*16+(v&7):(7-(v>>3))*16+(7-(v&7));
  const toV=sq=>G.view===1?C.row(sq)*8+C.col(sq):(7-C.row(sq))*8+(7-C.col(sq));
  const posOf=sq=>{const v=toV(sq);return {x:((v&7)+.5)/8*100,y:((v>>3)+.5)/8*100}};
  function fx(cls,x,y,life,setup){const e=document.createElement('i');e.className=cls;e.style.left=x+'%';e.style.top=y+'%';if(setup)setup(e);$('effects').appendChild(e);setTimeout(()=>e.remove(),life||600);return e}
  function clearAnim(){if(typeof finale!=='undefined'&&finale)finale.kill();if(G)G.anim=null;const f=$('effects');if(f&&f.querySelectorAll)f.querySelectorAll('.flyer:not(.leaving)').forEach(e=>e.remove())}
  function flyer(x,y,v,z){const e=document.createElement('div');e.className='flyer'+(names?' named':'');e.style.left=x+'%';e.style.top=y+'%';e.style.zIndex=z;e.innerHTML=pieceHTML(v);$('effects').appendChild(e);return e}
  /* 走子動畫：棋子拿起→移動→落下。吃子時先停在被吃子正上方，再壓下去相撞，被吃子接著被撞出棋盤。
     騎士用跳的：拋物線特別高，越過中間的棋子。 */
  function planMove(info){const rect=$('board').getBoundingClientRect();if(RM||!rect||!rect.width||!$('effects').animate)return null;
    const A=posOf(info.f),Bp=posOf(info.t),sqW=rect.width/8,dx=(A.x-Bp.x)/100*rect.width,dy=(A.y-Bp.y)/100*rect.height,dist=Math.hypot(dx,dy),cap=!!info.cap,jump=Math.abs(info.v)===C.N;
    const lift=cap?150:100,travel=Math.round(Math.min(cap?440:380,(cap?210:170)+dist*.42))+(jump?120:0),hover=cap?320:0,drop=cap?110:90,castle=info.castle?260:0,total=lift+travel+hover+drop+castle;
    return {sqW,dx,dy,jump,lift,travel,hover,drop,castle,total,rect}}
  /* ---------- 將死演出（2D／3D）：最後一子緩緩升高放大，到頂停一瞬再重重砸下；棋盤上下猛震、全盤棋子彈跳，
     輸方國王被震得比別人高三倍、空中旋轉，落地後才倒下。升起時唸「It's over. Checkmate.」；點棋盤可略過 ---------- */
  const FIN={RISE:1750,FALL:190,FLY:1150};FIN.HIT=FIN.RISE+FIN.FALL;FIN.END=FIN.HIT+1750;
  let finale=null;
  function chessFinale(g,info,tok){const d3=!!v3&&!!v3.finale,view=g.view,kSq=C.king(g.p,g.p.side),timers=[],els=[],anims=[];
    const later2=(fn,ms)=>timers.push(setTimeout(()=>{if(G===g&&finale===me)fn()},ms));
    const slam=()=>{if(me.hit)return;me.hit=true;SND.tension(false);sfx('slam');banner('Checkmate','mate')};
    if(info.cap)sfx('lift');speak('over',"It's over. Checkmate.");
    const me={g,hit:false,t0:performance.now(),kill(){timers.forEach(clearTimeout);anims.forEach(a=>{try{a.cancel()}catch(e){}});els.forEach(e=>e.remove());$('squares').classList.remove('quake');if(d3&&v3&&v3.finaleSkip)v3.finaleSkip();if(finale===me)finale=null},
      skip(){if(!me.hit){me.hit=true;sfx('slam');banner('Checkmate','mate')}me.kill();done()}};
    finale=me;
    function done(){if(G!==g)return;if(g.anim===tok){g.anim=null}render()}
    later2(()=>{me.kill();done()},FIN.END);
    const kq=posOf(kSq),bq=posOf(info.t),dk=Math.hypot((kq.x-bq.x)/12.5,(kq.y-bq.y)/12.5);
    later2(()=>sfx('move'),FIN.HIT+dk*28+FIN.FLY*.82);
    if(d3){v3.finale(info,kSq);later2(slam,FIN.HIT);return}
    const board=$('board'),rect=board.getBoundingClientRect(),W=rect.width,sqW=W/8,A=posOf(info.f),B=posOf(info.t);
    const dx=(A.x-B.x)/100*W,dy=(A.y-B.y)/100*W,by=B.y/100*W,rise=Math.min(sqW*1.6,by-sqW*.15);
    const sh=h=>`drop-shadow(0 ${(4+h*.6).toFixed(1)}px ${(3+h*.55).toFixed(1)}px rgba(8,10,14,${Math.max(.18,.5-h/sqW*.12).toFixed(2)}))`;
    const fl=flyer(B.x,B.y,info.v,14);els.push(fl);
    const K=[{offset:0,transform:`translate(${dx}px,${dy}px) scale(1)`,filter:sh(0)}];
    for(let i=1;i<=12;i++){const q=i/12,e=q<.85?(1-Math.cos(Math.PI*Math.min(1,q/.85)))/2:1,hov=q<.85?0:sqW*.05*Math.sin((q-.85)/.15*Math.PI),hh=rise*e+hov;
      K.push({offset:q*FIN.RISE/FIN.HIT,transform:`translate(${dx*(1-e)}px,${dy*(1-e)-hh}px) scale(${1+.85*e})`,filter:sh(hh*1.6),easing:'linear'})}
    K.push({offset:1,transform:'translate(0px,0px) scale(1)',filter:sh(0)});K[K.length-2].easing='cubic-bezier(.7,0,1,.5)';
    anims.push(fl.animate(K,{duration:FIN.HIT,fill:'forwards'}));
    later2(()=>{slam();
      if(info.cap){const cq=posOf(info.capSq),cg=flyer(cq.x,cq.y,info.cap,11),gx=W*(1-cq.x/100)+sqW*.9,gy=(info.cap>0?1:-1)*view>0?W*(1-cq.y/100)+sqW*.6:-(W*cq.y/100)-sqW*.6;els.push(cg);
        anims.push(cg.animate([{transform:'translate(0,0) rotate(0)',opacity:1},{offset:.4,transform:`translate(${gx*.3}px,${gy*.12-sqW*.8}px) rotate(-40deg)`,opacity:1},{transform:`translate(${gx}px,${gy}px) rotate(-120deg) scale(.55)`,opacity:0}],{duration:700,easing:'cubic-bezier(.3,0,.7,1)',fill:'forwards'}))}
      fx('ripple',B.x,B.y,800);
      anims.push(board.animate([0,11,-9,7,-5,3,-2,0].map(y=>({transform:`translateY(${y}px)`})),{duration:520,easing:'ease-out'}));
      const sqs=$('squares');sqs.classList.add('quake');
      for(const el of sqs.querySelectorAll('.sq')){const sq=+el.dataset.sq,pc=el.querySelector('.pc');if(!pc||sq===info.t)continue;const Q=posOf(sq),d=Math.hypot((Q.x-B.x)/12.5,(Q.y-B.y)/12.5),c=document.createElement('div');
        c.className='flyer'+(names?' named':'');c.style.left=Q.x+'%';c.style.top=Q.y+'%';c.style.zIndex=sq===kSq?13:10;const pc2=pc.cloneNode(true);pc2.classList.remove('hold');c.appendChild(pc2);els.push(c);$('effects').appendChild(c);
        if(sq===kSq){/* 輸方國王：飛三倍高、空中旋轉，落地 */const hk=3*sqW*(.5-.03*Math.min(d,9)),toC=(50-Q.y)/100*W*.22,fr=[];
          for(let i=0;i<=36;i++){const u=i/36,uu=Math.min(1,u/.82),y=u<.82?hk*Math.sin(Math.PI*uu):hk*.09*Math.abs(Math.sin((u-.82)/.18*Math.PI*2))*(1-u)/.18,spin=1-Math.pow(1-uu,2),arc=Math.sin(Math.PI*uu);
            fr.push({offset:u,transform:`translate(0px,${toC*arc-y}px) rotate(${720*spin}deg) scale(${1+.35*y/hk})`,filter:sh(y)})}
          anims.push(c.animate(fr,{duration:FIN.FLY,delay:d*28,fill:'forwards'}))}
        else{const h=sqW*(.5-.03*Math.min(d,9)),fr=[];for(let i=0;i<=24;i++){const u=i/24,lt=u*900,y=Math.abs(Math.sin(lt/900*Math.PI*4.2))*h*Math.exp(-lt/230);fr.push({offset:u,transform:`translateY(${-y}px) scale(${1+.12*y/sqW}) rotate(${Math.sin(lt*.05+sq)*4*Math.exp(-lt/250)}deg)`,filter:sh(y)})}
          anims.push(c.animate(fr,{duration:900,delay:d*28,fill:'forwards'}))}}},FIN.HIT)}
  function animateMove(info,impact){const g=G,tok=g.anim;if(!tok||!tok.plan){g.anim=null;return impact()}
    if(tok.fin)return chessFinale(g,info,tok);
    if(v3){const {lift,travel,hover,drop,total}=tok.plan,main=lift+travel+hover+drop;v3.animate(info,tok.plan);if(info.cap){sfx('lift');setTimeout(()=>{if(G===g)sfx('capture')},lift+travel+60)}
      if(info.castle)setTimeout(()=>{if(G===g)sfx('move')},total-20);
      setTimeout(()=>{if(G!==g||g.anim!==tok)return;impact()},main);setTimeout(()=>{if(G!==g||g.anim!==tok)return;g.anim=null;render()},total);return}
    const {sqW,dx,dy,jump,lift,travel,hover,castle,total,rect}=tok.plan,cap=!!info.cap,B=posOf(info.t),main=total-castle;
    const L=sqW*(cap?.42:.18),sh=h=>`drop-shadow(0 ${(4+h*.5).toFixed(1)}px ${(3+h*.45).toFixed(1)}px rgba(8,10,14,${(.5-h/sqW*.18).toFixed(2)}))`;
    const fl=flyer(B.x,B.y,info.v,12),k=[{offset:0,transform:`translate(${dx}px,${dy}px) scale(1)`,filter:sh(0)},{offset:lift/main,transform:`translate(${dx}px,${dy-L}px) scale(${cap?1.18:1.1})`,filter:sh(L),easing:cap?'cubic-bezier(.45,0,.4,1)':'ease-in-out'}];
    if(jump){const H=L+sqW*1.2;k.push({offset:(lift+travel*.5)/main,transform:`translate(${dx/2}px,${dy/2-H}px) scale(1.32)`,filter:sh(H),easing:'cubic-bezier(.3,0,.6,1)'})}
    k.push({offset:(lift+travel)/main,transform:`translate(0px,${-L}px) scale(${cap?1.18:1.1})`,filter:sh(L),easing:'ease-out'});
    if(cap)k.push({offset:(lift+travel+hover)/main,transform:`translate(0px,${-L*1.28}px) scale(1.22)`,filter:sh(L*1.28),easing:'cubic-bezier(.6,0,.9,.6)'});
    k.push({offset:1,transform:'translate(0px,0px) scale(1)',filter:sh(0)});fl.animate(k,{duration:main,fill:'forwards'});
    /* 吃子：落下瞬間一道斜向刀光，被吃的棋子沿刀痕切成兩半，各自滑開、淡出，迸出金屬火花 */
    if(cap){sfx('lift');const CP=posOf(info.capSq),cg=flyer(CP.x,CP.y,info.cap,11),dir=info.mover>0?1:-1;
      const sliceAt=lift+travel+60;cg.animate([{transform:'none'},{offset:.5,transform:'translateY(3%) scale(1.04,.94)'},{transform:'translateY(3%) scale(1.04,.94)'}],{duration:100,delay:sliceAt-80,fill:'forwards'});
      setTimeout(()=>{cg.remove();if(G!==g)return;sfx('capture');
        fx('slash',CP.x,CP.y,520,e=>e.style.rotate=(dir>0?45:-45)+'deg');
        const cut=sqW*.62,halves=[['polygon(-20% -20%,120% -20%,120% 120%)',1],['polygon(-20% -20%,120% 120%,-20% 120%)',-1]];
        for(const [clip,sg] of halves){const h=flyer(CP.x,CP.y,info.cap,11);h.classList.add('leaving','half');h.style.clipPath=clip;
          const ox=sg*cut*.72,oy=-sg*cut*.72,slip=sg*cut*.35;
          h.animate([{transform:'translate(0,0) rotate(0)',opacity:1,filter:'brightness(1.6)'},{offset:.18,transform:`translate(${ox*.25+slip*.3}px,${oy*.25+slip*.3}px) rotate(${sg*4}deg)`,opacity:1,filter:'brightness(1)'},{offset:.55,transform:`translate(${(ox+slip)*.75}px,${(oy+slip)*.75+sqW*.08}px) rotate(${sg*12}deg)`,opacity:.9},
            {transform:`translate(${ox+slip}px,${oy+slip+sqW*.3}px) rotate(${sg*18}deg) scale(.9)`,opacity:0}],{duration:820,easing:'cubic-bezier(.2,.7,.4,1)',fill:'forwards'});
          setTimeout(()=>h.remove(),880)}
        for(let i=0;i<14;i++){const ang=Math.random()*Math.PI*2,r=rect.width*(.05+Math.random()*.09);fx('spark',CP.x,CP.y,620,e=>{e.style.setProperty('--dx',Math.cos(ang)*r+'px');e.style.setProperty('--dy',Math.sin(ang)*r+'px');e.style.rotate=(ang*180/Math.PI)+'deg'})}
      },sliceAt);
      cg.classList.add('leaving')}
    if(info.castle){const RF=posOf(info.castle.rf),RT=posOf(info.castle.rt),rf=flyer(RT.x,RT.y,info.castle.rv,11),rdx=(RF.x-RT.x)/100*rect.width;
      rf.animate([{transform:`translate(${rdx}px,0) scale(1)`,filter:sh(0)},{offset:.25,transform:`translate(${rdx}px,${-sqW*.15}px) scale(1.08)`,filter:sh(sqW*.15)},{offset:.8,transform:`translate(0px,${-sqW*.15}px) scale(1.08)`,filter:sh(sqW*.15)},{transform:'translate(0,0) scale(1)',filter:sh(0)}],{duration:castle+120,delay:main-120,fill:'forwards',easing:'ease-in-out'});
      setTimeout(()=>{if(G===g)sfx('move')},main+castle-20);setTimeout(()=>rf.remove(),total+40)}
    if(info.promo&&!RM){const ch=Math.max(160,main-lift-travel);setTimeout(()=>{fl.style.setProperty('--ch',ch+'ms');fl.classList.add('charging')},lift+travel)}
    setTimeout(()=>{if(G!==g||g.anim!==tok)return fl.remove();impact()},main);
    setTimeout(()=>{fl.remove();if(G!==g||g.anim!==tok)return;g.anim=null;render();if(info.promo&&!RM)promoGlow(info.t,info.mover*info.promo,rect.width)},total)}
  /* 升變 2D：新棋子整顆發出金光（脈動兩下淡去），背後升起光柱，光點往上飄 */
  function promoGlow(sq,v,bw){const P=posOf(sq);fx('promo-burst',P.x,P.y,900);fx('promo-beam',P.x,P.y,1400);const gl=flyer(P.x,P.y,v,12);gl.classList.add('promo-glow');setTimeout(()=>gl.remove(),1600);
    for(let i=0;i<16;i++){const dx=(Math.random()*2-1)*bw*.05,dy=-bw*(.1+Math.random()*.12);fx('promo-spark',P.x,P.y,1500,e=>{e.style.setProperty('--dx',dx+'px');e.style.setProperty('--dy',dy+'px');e.style.animationDelay=Math.round(Math.random()*450)+'ms'})}}

  /* ---------- 走子 ---------- */
  function moveInfo(p,m){const f=C.from(m),t=C.to(m),fl=C.flags(m),v=p.b[f];let cap=p.b[t],capSq=t;if(fl&C.EP){capSq=t+(p.side>0?16:-16);cap=p.b[capSq]}
    const castle=fl&C.CASTLE?{rf:t>f?f+3:f-4,rt:t>f?f+1:f-1,rv:p.side*C.R}:null;return {f,t,v,cap,capSq,castle,promo:C.promo(m),mover:p.side}}
  function pushMove(m,animate=true){const p=G.p,info=moveInfo(p,m),san=C.san(p,m),zh=C.zh(p,m);C.make(p,m);const check=C.inCheck(p),mate=check&&!C.legal(p).length;
    clearAnim();G.moves.push({m,san,zh,mover:info.mover,cap:info.cap,check,mate});G.history.push({key:C.key(p),h1:p.h1,mover:info.mover});selected=-1;G.newCap=!!info.cap&&animate;G.tip=null;$('tipBox').hidden=true;
    const plan=animate?planMove(info):null,fin=!!plan&&mate&&(G.mode==='game'||G.mode==='mate');G.anim=plan?{hold:[info.t,info.castle?.rt].filter(x=>x!=null),end:performance.now()+(fin?FIN.END:plan.total),plan,fin}:null;render();
    const impact=()=>{if(!G)return;SND.tension(check&&!mate);sfx(info.cap&&!plan?'capture':info.castle?'castle':'move');if(info.promo)setTimeout(()=>sfx('promote'),120);if(check)setTimeout(()=>sfx('check'),info.cap?90:50);
      const B=posOf(info.t);if(!RM&&!v3)fx('ripple',B.x,B.y,520);if(mate){banner('Checkmate','mate');speak('over',"It's over. Checkmate.")}else{if(info.promo)speak('promo','Promotion');if(check){banner('Check');speak('check','Check',{queue:!!info.promo})}}};
    if(plan)animateMove(info,impact);else{impact();G.anim=null}
    saveGame();return info}
  function rebuild(n){const old=G.moves.slice(0,n);G.p=C.fromFEN(G.initial);G.moves=[];G.history=[{key:C.key(G.p),h1:G.p.h1}];
    for(const h of old){const p=G.p,mover=p.side,info=moveInfo(p,h.m),san=C.san(p,h.m),zh=C.zh(p,h.m);C.make(p,h.m);const check=C.inCheck(p);G.moves.push({m:h.m,san,zh,mover,cap:info.cap,check,mate:check&&!C.legal(p).length});G.history.push({key:C.key(p),h1:p.h1,mover})}
    G.over=false;G.result=null;selected=-1;G.tip=null}

  /* ---------- 新局 ---------- */
  const HC={none:'不讓',knight:'讓一騎士',rook:'讓一城堡',queen:'讓皇后'};
  function newGame(pvp=false,practice=false){saveGame();const me=pvp||practice?1:OPT.side===0?(Math.random()<.5?1:-1):OPT.side,hc=pvp||practice?'none':OPT.hc;let fen=C.START;
    if(hc!=='none'){const p=C.start(),ai=-me,back=ai>0?112:0;if(hc==='knight')p.b[back+1]=0;if(hc==='rook'){p.b[back]=0;p.castle&=ai>0?~2:~8}if(hc==='queen')p.b[back+3]=0;fen=C.toFEN(p)}
    state(C.fromFEN(fen),'game',{pvp,me,view:me,level:practice?0:OPT.level,hc,autoFlip:pvp&&OPT.autoFlip,practice});hideModal();render();saveGame();settle()}
  async function aiTurn(){if(!G||G.over||G.thinking||paused())return;const g=G,e=epoch,k=C.key(g.p);g.thinking=true;render();
    const book=g.level===4&&g.hc==='none'&&g.initial===C.START?C.bookMoves(g.moves.map(h=>C.uci(h.m))):[];
    const lapse=g.level===2&&(Math.floor(g.moves.length/2)+1)%15===0;/* 青年鳩特：每走 15 步，會有一步只算眼前（粗心） */
    const result=await ask(g.p,{level:g.level,book,hist:histHashes(),lapse});
    if(G!==g||epoch!==e||C.key(g.p)!==k)return;const apply=()=>{if(G!==g)return;const w=animWait();if(w>0)return setTimeout(apply,w+120);g.thinking=false;const legal=C.legal(g.p);if(!legal.length)return settle();
      const m=result&&legal.includes(result.m)?result.m:legal[0];
      /* 大勢已去就認輸（只有成年、大師鳩特）：自己的搜尋連續兩步都看到大幅落後或被 Checkmate；較低難度要學生親手 Checkmate */
      if(!g.practice&&g.level>=3&&result&&!result.book&&result.depth>=1){g.hopeless=result.score<=-1300?(g.hopeless||0)+1:0;if(g.hopeless>=2&&g.moves.length>=16){g.thinking=false;banner('Resign','mate');speak('resign','I resign');return finish(g.me,LEVELS[g.level]+'認輸（Resign）')}}
      pushMove(m);settle()};if(paused())g.pending=apply;else apply()}
  async function requestEval(){if(!G||G.mode!=='game'||G.over||G.thinking)return;const g=G,e=epoch,k=C.key(g.p),side=g.p.side;const r=await ask(g.p,{level:3,time:220,depth:5,noise:0,hist:histHashes()});if(r&&G===g&&epoch===e&&C.key(g.p)===k){g.eval=r.score*side;renderEval()}}
  /* ---------- 新手鼓勵：嬰兒、幼年、青年鳩特對局時，輪到玩家且有「連將殺」（每步都將軍）就從玩家這側冒出對話框，只說幾步殺，不說怎麼走 ---------- */
  let senseTok=0,senseKey='',senseN=0,senseT=0;
  function bubbleEl(){let b=$('mateBubble');if(!b){b=document.createElement('div');b.id='mateBubble';b.className='mate-bubble';b.setAttribute('role','status');b.hidden=true;$('self').appendChild(b)}return b}
  function hideBubble(){clearTimeout(senseT);const b=$('mateBubble');if(!b||b.hidden)return;b.classList.add('out');senseT=setTimeout(()=>{b.hidden=true;b.classList.remove('out')},300)}
  function showBubble(n){const b=bubbleEl();clearTimeout(senseT);b.classList.remove('out');b.innerHTML=`看來我可以 <b>${n}</b> 步殺……`;b.hidden=false;b.style.animation='none';void b.offsetWidth;b.style.animation='';senseT=setTimeout(hideBubble,6500)}
  function mateSense(){senseTok++;senseN=0;hideBubble();const g=G;if(!g||g.mode!=='game'||g.pvp||g.over||g.level>2||g.p.side!==g.me)return;const tok=senseTok,k=C.key(g.p);
    ask(g.p,{scan:5,time:1500}).then(r=>{if(tok!==senseTok||G!==g||g.over||C.key(g.p)!==k||!r||!r.mate)return;senseKey=k;senseN=r.mate;setTimeout(()=>{if(tok===senseTok&&G===g&&!g.over&&C.key(g.p)===k)showBubble(r.mate)},250)})}
  function settle(){if(!G||G.preview||G.mode!=='game'||G.over)return;const r=C.status(G.p,G.history);if(r.over)return finish(r.winner,r.reason);
    if((G.p.half===80||G.p.half===81)&&!G.warn50){G.warn50=true;later(()=>toast('注意：再 10 回合沒有吃子、也沒動士兵，就會因五十步規則和棋。'),200)}else if(G.p.half<80)G.warn50=false;
    if(G.pvp&&G.autoFlip&&G.view!==G.p.side){later(()=>{if(G&&!G.over&&G.pvp&&G.autoFlip){G.view=G.p.side;G.flipAnim=true;render()}},350)}
    render();mateSense();if(!G.pvp&&G.p.side!==G.me){if(!paused())aiTurn()}else requestEval()}

  /* ---------- 繪製 ---------- */
  function renderEval(){const v=G?.eval??0,mateish=Math.abs(v)>C.MATE-1000,percent=mateish?(v>0?96:4):100/(1+Math.exp(-v/420));$('evalFill').style.width=percent+'%';
    const a=Math.abs(v),side=v>0?'白方':'黑方';$('evalText').textContent=a<60?'均勢':mateish?side+'可 Checkmate':a<250?side+'稍優':a<650?side+'優勢':side+'勝勢';$('evaluation').hidden=G?.mode!=='game'}
  function boardSize(){const de=document.documentElement,w=Math.min(innerWidth,de.clientWidth||innerWidth),land=w>760&&w>innerHeight,head=document.querySelector('header').getBoundingClientRect().height;const extra=['opponent','self','evaluation'].reduce((a,id)=>a+($(id)?.getBoundingClientRect().height||0),0)+(document.querySelector('.camrow')?.getBoundingClientRect().height||0)+(innerHeight<=650?30:56);
    const ar=is3d?(OPT.cam==='top'?1.02:1.28):1;let b=land?Math.min((innerHeight-head-extra)*.94*ar,w-400,is3d?820:680):Math.min(w-24,is3d?640:560);b=Math.max(200,b);document.documentElement.style.setProperty('--board',Math.floor(b)+'px')}
  const guideTexts={1:'士兵：往前走一格；還沒動過時可以一次走兩格。吃子要斜前方一格。走到對方底線要 Promotion（升變）成皇后、城堡、主教或騎士。對方士兵剛走兩格停在你旁邊時，可以 En passant（吃過路兵）。',2:'騎士：走「L」形，直兩格再橫一格（或橫兩格再直一格），是唯一能跳過其他棋子的棋子。',3:'主教：斜著走，格數不限，中間不能跳過棋子。主教永遠停在同一種顏色的格子上。',4:'城堡：直走或橫走，格數不限，中間不能跳過棋子。國王和城堡都還沒動過時，可以 Castling（入堡）。',5:'皇后：直、橫、斜八個方向都能走，格數不限，是最強的棋子。',6:'國王：往任何方向走一格，不能走到會被吃的格子。Castling（入堡）：國王往城堡方向走兩格，城堡跳到國王另一邊；國王正被 Check、經過或落在被攻擊的格子時不能 Castling。'};
  function render(){if(!G)return;if(senseN&&(G.mode!=='game'||G.over||C.key(G.p)!==senseKey)){senseN=0;senseTok++;hideBubble()}const p=G.p,ms=C.legal(p),selMoves=selected>=0?ms.filter(m=>C.from(m)===selected):[],targets=new Map();for(const m of selMoves)targets.set(C.to(m),m);
    const checked=C.inCheck(p)?C.king(p,p.side):-1,lastM=G.moves.at(-1)?.m,can=canPlay(),hint=G.mode==='lesson'&&!G.lessonDone?lessonGoal():G.tip,hold=new Set(G.anim?.hold||[]);
    let html='';for(let v=0;v<64;v++){const sq=toSq(v),c=p.b[sq],r=v>>3,cl=v&7,cls=['sq',(C.row(sq)+C.col(sq))&1?'d':'l'];
      if(lastM!==undefined&&(sq===C.from(lastM)||sq===C.to(lastM)))cls.push('last');if(selected===sq)cls.push('selected');if(targets.has(sq))cls.push(c||C.flags(targets.get(sq))&C.EP?'capture':'target');if(checked===sq)cls.push('checked');if(hint&&(sq===C.from(hint)||sq===C.to(hint)))cls.push('goal');
      const label=c?(c>0?'白方':'黑方')+C.names(c):'空格';
      html+=`<button class="${cls.join(' ')}" data-sq="${sq}" style="left:${cl*12.5}%;top:${r*12.5}%" aria-label="${C.sqName(sq)}，${label}"${!can?' aria-disabled="true"':''}>${cl===0?`<em class="rk">${8-C.row(sq)}</em>`:''}${r===7?`<em class="fl">${'abcdefgh'[C.col(sq)]}</em>`:''}${c?pieceHTML(c,hold.has(sq)?' hold':''):''}</button>`}
    $('squares').innerHTML=html;$('board').classList.toggle('named',names);
    if(v3){const tk=new Map();for(const [q,m] of targets)tk.set(q,p.b[q]||C.flags(m)&C.EP?'c':'t');v3.update({board:Int8Array.from(p.b),view:G.view,animateView:!!G.flipAnim,selected,targets:tk,last:lastM!==undefined?[C.from(lastM),C.to(lastM)]:null,checked,goal:hint?[C.from(hint),C.to(hint)]:null,hold,names,cam:OPT.cam||'oblique',fallen:(G.over&&G.result?.reason==='Checkmate')||(G.mode==='lesson'&&G.lessonDone&&C.inCheck(p)&&!C.legal(p).length)?C.king(p,p.side):-1,fallDelay:animWait()+250});G.flipAnim=false}
    $('dim').setAttribute('aria-pressed',String(is3d));$('dim').classList.toggle('off',!is3d);$('dim').setAttribute('aria-label',loading3d?'3D 棋盤載入中':is3d?'3D 棋盤（按一下切換成 2D）':'2D 棋盤（按一下切換成 3D）');$('dim').querySelector('.dimtxt').textContent=loading3d?'…':'3D';document.querySelectorAll('.camseg button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===(OPT.cam||'oblique'))));
    const top=-G.view,bottom=G.view,sideName=s=>s===1?'白方':'黑方',name=s=>G.mode==='lesson'?(s===G.me?'你':'黑方'):G.mode==='mate'||G.mode==='open'?(s===G.me?'你':'對手'):G.pvp?sideName(s):s===G.me?'你':LEVELS[G.level];
    $('opponentName').textContent=name(top);$('selfName').textContent=name(bottom);$('opponentSide').textContent=top===1?'白方・先手':'黑方・後手';$('selfSide').textContent=bottom===1?'白方・先手':'黑方・後手';
    const aiSide=(G.mode==='game'&&!G.pvp)||G.mode==='mate'?-G.me:0;for(const [id,s] of [['opponent',top],['self',bottom]]){const m=$(id).querySelector('.player-mark');if(m)m.className='player-mark '+pcCls(s*C.K);$(id).classList.toggle('active',p.side===s&&!G.over);$(id).classList.toggle('thinking',!!G.thinking&&s===aiSide)}
    /* 吃到的子：列在吃子的一方，旁邊標示子力差 */
    const lastCap=G.moves.at(-1)?.cap||0,mat=s=>G.moves.filter(h=>h.cap*s<0).reduce((a,h)=>a+PT[Math.abs(h.cap)],0),diff=mat(1)-mat(-1);
    const captured=s=>{const list=G.moves.filter(h=>h.cap*s<0).map(h=>h.cap).sort((a,b)=>Math.abs(b)-Math.abs(a));const d=s===1?diff:-diff;return list.map((c,i)=>`<span class="mini ${pcCls(c)}${lastCap*s<0&&i===list.indexOf(lastCap)&&G.newCap?' new" style="animation-delay:'+Math.round(animWait()+650)+'ms':''}"></span>`).join('')+(d>0&&G.mode!=='mate'?`<b class="adv">+${d}</b>`:'')};
    $('takenTop').innerHTML=captured(top);$('takenBottom').innerHTML=captured(bottom);G.newCap=false;const turnTxt=s=>p.side!==s||G.over?'':G.thinking&&s===aiSide?'思考中':'行棋中';$('topTurn').textContent=turnTxt(top);$('bottomTurn').textContent=turnTxt(bottom);
    let mg=$('moveGuide');if(!mg){mg=document.createElement('p');mg.id='moveGuide';mg.className='move-guide';$('status').after(mg)}mg.hidden=!guides||selected<0;mg.textContent=selected>=0?guideTexts[Math.abs(p.b[selected])]||'':'';
    $('modeTag').textContent=G.mode==='open'?'戰術學習':G.mode==='mate'?(G.tac?'戰術學習':'Checkmate 挑戰'):G.mode==='lesson'||G.practice?'新手教學':G.pvp?'雙人對戰':'對戰鳩特';$('modeLabel').textContent=G.preview?'黑白方寸・運籌帷幄':G.mode==='open'?'開局・'+OPENINGS[G.oi].t:G.mode==='lesson'?'新手教學・第 '+(G.li+1)+' 課':G.mode==='mate'?`${setName(G.n)}・第 ${G.qi+1} 題`:G.practice?'實戰練習・嬰兒鳩特':G.pvp?'同機雙人'+(G.autoFlip?'・自動翻轉':''):LEVELS[G.level]+(G.hc!=='none'?'・'+HC[G.hc]:'');
    $('status').textContent=G.mode==='open'?(G.odone?'這段開局走完了！':G.owait?'輪到你走':G.busy?'對手走棋中…':OPENINGS[G.oi].t):G.mode==='lesson'?(G.lessonDone?'完成！':LESSONS[G.li].title):G.mode==='mate'?(G.demo?(G.over?'解答示範完畢':'解答示範中…'):G.mateDone?(G.result&&G.result.reason==='tactic'?'解開了！':'Checkmate！挑戰成功'):G.intro?'對手走棋中…':G.thinking?'對手思考中…':`還剩 ${G.remaining} 步`+(checked>=0?'，國王被 Check':'')):G.over?G.result?.reason||'對局結束':G.thinking?'鳩特思考中…':(p.side===1?'白方':'黑方')+(checked>=0?'被 Check，請解圍':'行棋')+(G.mode==='game'&&p.half>=80?`・再 ${Math.ceil((100-p.half)/2)} 回合沒吃子、沒動士兵就和棋`:'');
    renderKifu();renderStudy();
    const ib=(id,icon,label,on,st)=>{$(id).innerHTML=`<svg class="ic"><use href="#${icon}"/></svg><span class="lbl">${label}</span>`;$(id).setAttribute('aria-pressed',String(on));$(id).setAttribute('aria-label',label+st);$(id).classList.toggle('off',!on)};
    ib('names','i-names','名稱',names,names?'顯示中':'已隱藏');ib('guides','i-guide','走法',guides,guides?'說明開啟':'說明關閉');ib('sound',muted?'i-mute':'i-sound','音效',!muted,muted?'已關閉':'已開啟');ib('music',musicOn?'i-music':'i-music-off','配樂',musicOn,musicOn?'已開啟':'已關閉');
    const mm=G.mode==='mate';$('undoBtn').querySelector('span').textContent=mm?'重來':'悔棋';$('resignBtn').querySelector('span').textContent=mm?'解答':'認輸';$('resignBtn').querySelector('use').setAttribute('href',mm?'#i-book':'#i-flag');$('resignBtn').classList.toggle('answer',mm);
    $('hintBtn').disabled=G.over||G.thinking||G.preview||G.intro||G.demo||(!G.pvp&&p.side!==G.me);$('undoBtn').disabled=mm?(G.intro||G.thinking||(G.moves.length<2&&!G.over)):(!G.moves.length||G.over||G.thinking);$('resignBtn').disabled=mm?(G.intro||G.thinking||G.demo):(G.over||G.thinking||G.preview);$('exportBtn').disabled=!G.moves.length;$('flipBtn').disabled=!!G.preview;
    document.querySelector('.game-tools').hidden=G.mode==='lesson'||G.mode==='open';const rec=LS.get('cs_record',{}),r=rec[G.level]||{w:0,l:0,d:0};$('battleRecord').textContent=mm?`${setName(G.n)}：已完成 ${mateDoneCount(G.n)} / ${bank(G.n).length} 題`:!G.preview&&!G.pvp&&!G.practice&&G.mode==='game'?`對${LEVELS[G.level]}：${r.w} 勝 ${r.l} 敗 ${r.d} 和`:'每一步，都是下一步的伏筆。';
    renderEval();$('clock').textContent=fmt(G.elapsed||0);syncEmoji(name);boardSize()}
  function renderKifu(){const k=$('kifu'),start=C.fromFEN(G.initial);let n=start.full,html='',i=0;const cell=h=>`<span class="mv ${h.mover>0?'w':'b'}${h===G.moves.at(-1)?' cur':''}"><b>${h.san}</b><small>${h.zh}${h.mate?'・Checkmate':h.check?'・Check':''}</small></span>`;
    if(start.side<0&&G.moves.length){html+=`<li><span class="num">${n}.</span><span class="mv w empty">…</span>${cell(G.moves[0])}</li>`;i=1;n++}
    for(;i<G.moves.length;i+=2,n++)html+=`<li><span class="num">${n}.</span>${cell(G.moves[i])}${G.moves[i+1]?cell(G.moves[i+1]):''}</li>`;
    k.innerHTML=html;k.scrollTop=k.scrollHeight}
  function canPlay(){return G&&!G.preview&&!G.over&&!G.thinking&&!(G.anim&&performance.now()<G.anim.end)&&(G.mode==='game'||(G.mode==='lesson'&&!G.lessonDone)||(G.mode==='mate'&&!G.mateDone&&!G.intro&&!G.demo)||(G.mode==='open'&&G.owait&&!G.odone&&!G.busy))&&(G.pvp||G.p.side===G.me)}

  /* ---------- 點擊棋盤 ---------- */
  function onSquare(sq){if(!canPlay()||!$('modal').hidden)return;if(promoPick)return closePromo();const p=G.p,c=p.b[sq];
    if(c*p.side>0){const keep=G.tip&&C.from(G.tip)===sq;selected=selected===sq&&!keep?-1:sq;if(!keep)G.tip=null;sfx('tap');return render()}
    if(selected<0)return;const cand=C.legal(p).filter(m=>C.from(m)===selected&&C.to(m)===sq);
    if(!cand.length){sfx('wrong');const ty=Math.abs(p.b[selected]);return toast(C.inCheck(p)?'國王正被 Check，這一步解不了圍，請換個走法。':wrongWhy(p,selected,sq,ty))}
    if(cand.length>1)return openPromo(cand,sq);tryPlay(cand[0])}
  function wrongWhy(p,f,t,ty){const pseudo=C.gen(p).some(m=>C.from(m)===f&&C.to(m)===t);if(pseudo)return '走這一步，自己的國王會被吃，所以不能走。';
    return {1:'士兵只能往前走，吃子要斜前方一格。',2:'騎士要走「L」形。',3:'主教只能斜著走，中間不能有棋子擋住。',4:'城堡只能直走或橫走，中間不能有棋子擋住。',5:'皇后走直線或斜線，中間不能有棋子擋住。',6:'國王一次只能走一格；Castling 要符合條件。'}[ty]||'這一步不合法。'}
  function play(m){cancelJobs();pushMove(m);settle()}
  /* 子力領先時走出 Stalemate（逼和）先提醒，避免把贏棋下成和棋 */
  const material=(p,s)=>{let n=0;for(let x=0;x<128;x++){if(x&0x88){x+=7;continue}const v=p.b[x]*s;if(v>0)n+=PT[v]}return n};
  let stalePending=0;
  function tryPlay(m){if(G.mode==='lesson')return lessonMove(m);if(G.mode==='open')return openMove(m);if(G.mode==='mate')return mateMove(m);const p=G.p,s=p.side,q=C.clone(p);C.make(q,m);
    if(!C.inCheck(q)&&!C.legal(q).length&&material(p,s)>=material(p,-s)){stalePending=m;sfx('wrong');
      return modal(`<h2 id="modalTitle">小心 Stalemate！</h2><p>走完這步，對方沒有被 Check，卻沒有任何合法的棋可走，依規則判定<b>和棋（Stalemate／逼和）</b>。</p><p class="note">你目前子力領先，建議換一步，把對方 Checkmate。需要的話可以按「提示」。</p><div class="actions"><button data-act="stalemateyes">仍然要走</button><button class="pri" data-act="stalemateno">換一步</button></div>`)}
    play(m)}
  /* 升變：在目標格旁跳出四顆棋子，皇后最顯眼 */
  function openPromo(cand,sq){const s=G.p.side,P=v3?{x:50,y:54}:posOf(sq),order=[C.Q,C.R,C.B,C.N],box=$('promo'),down=P.y<50;promoPick={cand};
    box.innerHTML=`<div class="promo-card ${v3?'mid':down?'down':'up'}" style="left:${Math.min(Math.max(P.x,18),82)}%;top:${P.y}%"><p>Promotion</p>${order.map(t=>`<button data-promo="${t}" class="${t===C.Q?'queen':''}" aria-label="Promotion 成${C.names(t)}">${pieceHTML(s*t)}<span>${C.names(t)}</span></button>`).join('')}</div>`;box.hidden=false;sfx('tap');box.querySelector('button')?.focus()}
  function closePromo(){if(!promoPick)return;promoPick=null;const b=$('promo');if(b){b.hidden=true;b.innerHTML=''}}
  function choosePromo(t){if(!promoPick)return;const m=promoPick.cand.find(x=>C.promo(x)===t);closePromo();if(m&&canPlay())tryPlay(m)}

  /* ---------- 存檔、悔棋、提示 ---------- */
  function saveGame(){if(!G||G.preview||G.mode!=='game'||G.over)return;LS.set('cs_save',{v:1,level:G.level,me:G.me,pvp:G.pvp,view:G.view,hc:G.hc,autoFlip:G.autoFlip,initial:G.initial,moves:G.moves.map(h=>C.uci(h.m)),elapsed:G.elapsed,hinted:G.hinted,undid:G.undid,practice:!!G.practice})}
  function resume(){if(G?.mode==='game'&&!G.preview&&!G.over){render();return closeModal()}const s=LS.get('cs_save',null);if(!s||s.v!==1)return toast('沒有可以繼續的對局。');
    try{if(typeof s.initial!=='string'||![1,-1].includes(s.me)||!Number.isInteger(s.level)||s.level<0||s.level>4||!Array.isArray(s.moves)||s.moves.length>3000)throw Error();
      const pos=C.fromFEN(s.initial);state(pos,'game',{level:s.level,me:s.me,pvp:!!s.pvp,view:[1,-1].includes(s.view)?s.view:s.me,hc:HC[s.hc]?s.hc:'none',autoFlip:!!s.autoFlip,elapsed:Math.max(0,Number(s.elapsed)||0),hinted:!!s.hinted,undid:!!s.undid,practice:!!s.practice});
      for(const u of s.moves){const m=typeof u==='string'?C.parseUci(G.p,u):0;if(!m)throw Error();const p=G.p,mover=p.side,info=moveInfo(p,m),san=C.san(p,m),zh=C.zh(p,m);C.make(p,m);const check=C.inCheck(p);G.moves.push({m,san,zh,mover,cap:info.cap,check,mate:check&&!C.legal(p).length});G.history.push({key:C.key(p),h1:p.h1,mover})}
      hideModal();render();settle();toast('已繼續上次的對局。')}
    catch(e){LS.del('cs_save');state(C.start(),'game',{preview:true});render();showMenu();toast('存檔無法讀取，請重新開始。')}}
  function undo(){if(!G||G.mode!=='game'||G.over||G.thinking||!G.moves.length)return;cancelJobs();closePromo();let n=G.moves.length-1;
    if(!G.pvp){while(n>0&&G.moves[n].mover!==G.me)n--;if(G.moves[n]?.mover!==G.me)return toast('輪到你走，還沒有可以悔的棋。')}
    G.undid=true;rebuild(n);if(G.pvp&&G.autoFlip)G.view=G.p.side;$('tipBox').hidden=true;render();saveGame();settle();toast(G.pvp?'已退回上一步。':'已退回你走之前的局面。')}
  function why(p,m){const info=moveInfo(p,m),q=C.clone(p);C.make(q,m);const chk=C.inCheck(q),out=[];
    if(info.castle)out.push('先 Castling，把國王藏到安全的角落，城堡也出來參戰。');
    if(info.promo)out.push('士兵走到底線，Promotion 成'+C.names(info.promo)+'。');
    if(info.cap)out.push('吃掉對方的'+C.names(info.cap)+'（價值 '+PT[Math.abs(info.cap)]+' 分）。');
    if(chk)out.push(!C.legal(q).length?'這步直接 Checkmate！':'這步 Check（攻擊國王），逼對方先解圍。');
    if(!out.length)out.push('這步加強了棋子的位置；想想它現在控制了哪些格子，又擋住了對方什麼計畫。');return out.join('')}
  async function hint(){if(G&&G.mode==='mate')return mateHint();if(G&&G.mode==='open')return openHint();if(!G||G.over||G.thinking||G.preview)return;if(!G.pvp&&G.p.side!==G.me)return;cancelJobs();closePromo();const g=G,e=epoch,k=C.key(g.p);g.thinking=true;render();
    const r=await ask(g.p,{level:4,time:1100,noise:0,hist:histHashes()});if(G!==g||epoch!==e||C.key(g.p)!==k)return;g.thinking=false;if(!r||!r.m){render();return toast('暫時無法推算，請再試一次。')}
    g.hinted=true;saveGame();g.tip=r.m;selected=C.from(r.m);render();$('tipBox').hidden=false;
    $('tipBox').innerHTML=`<h3>破題點</h3><p>綠框標示建議走法：<b class="san">${C.san(g.p,r.m)}</b>（${C.zh(g.p,r.m)}）。${why(g.p,r.m)}</p><p class="muted">這是限時搜尋的建議，形勢會隨後續應對改變。使用提示的對局不列入最少手數榜。</p>`}

  /* ---------- 新手教學：每課一個局面、一步目標；完成後可進下一課 ---------- */
  const progs=(cat='lessons')=>LS.get('cs_progress',{})[cat]||{};
  function completed(id,cat='lessons'){const all=LS.get('cs_progress',{});all[cat]={...(all[cat]||{}),[id]:true};LS.set('cs_progress',all)}
  function lessonGoal(){const l=LESSONS[G.li];return l&&l.moves[0]?C.parseUci(G.p,l.moves[0]):0}
  function showLessons(){const p=progs();modal(`<h2 id="modalTitle">新手教學</h2><p class="note">每課練一件事：跟著綠框走一步，看完說明再進下一課。最後一課用完整棋盤實戰（電腦不會中途認輸）。</p><div class="list">${LESSONS.map((l,i)=>`<button data-act="lesson" data-i="${i}" class="${p[l.id]?'done':''}"><span class="index">${i+1}</span><b>${l.title}</b><small>${p[l.id]?'已完成':l.free?'實戰':'練一手'}</small></button>`).join('')}</div><div class="actions"><button data-act="menu">返回</button></div>`)}
  function startLesson(i){const l=LESSONS[i];if(!l)return showLessons();if(l.free){completed(l.id);newGame(false,true);return toast('實戰練習開始：可以使用提示與悔棋，電腦不會中途認輸。')}
    saveGame();state(C.fromFEN(l.fen),'lesson',{li:i,me:1,view:1});hideModal();render()}
  function lessonMove(m){const l=LESSONS[G.li],p=G.p,ok=l.mate1?C.mateMoves(p,1).includes(m):l.moves.includes(C.uci(m));
    if(!ok){sfx('wrong');const q=C.clone(p);C.make(q,m);selected=-1;render();
      if(l.mate1&&!C.inCheck(q)&&!C.legal(q).length)return toast('這步會造成 Stalemate：黑王沒被 Check 卻無棋可走，變成和棋！再找找看。');
      if(l.mate1)return toast('這步還不是 Checkmate，再找找看。');
      if(l.id==='promote'&&C.to(m)===C.to(lessonGoal()))return toast('這一課請選「皇后」，最強的棋子。');
      return toast('先照這一課的目標，試試綠框標示的走法。')}
    cancelJobs();pushMove(m);G.lessonDone=true;completed(l.id);setTimeout(()=>sfx('lesson'),300);render()}
  function renderStudy(){const box=$('study');if(!box)return;box.hidden=G.mode!=='lesson'&&G.mode!=='mate'&&G.mode!=='open';renderNextBar();if(box.hidden)return;if(G.mode==='mate')return renderMate(box);if(G.mode==='open'){box.innerHTML=openHTML();return}const l=LESSONS[G.li],nx=G.li+1<LESSONS.length;
    box.innerHTML=`<div class="study-top"><span>新手教學</span><span>${G.li+1} / ${LESSONS.length}</span></div><div class="study-bar"><i style="width:${(G.li+(G.lessonDone?1:0))/LESSONS.length*100}%"></i></div><h3>${l.title}</h3><p>${G.lessonDone?l.why:l.desc}</p><p class="${G.lessonDone?'good':'you'}">${G.lessonDone?'完成！可以進入下一課。':l.mate1?'換你走：找出一步 Checkmate。':'換你走：點棋子，再點綠框。'}</p>
      <div class="study-actions"><button data-act="lessons">課程列表</button>${G.lessonDone?`<button data-act="lesson" data-i="${G.li}">再練一次</button>${nx?`<button class="pri" data-act="lesson" data-i="${G.li+1}">下一課</button>`:''}`:''}</div>`}
  let nextKey='';
  function renderNextBar(){const bar=$('nextBar');if(!bar)return;const mm=G.mode==='mate'&&G.over,om=G.mode==='open'&&G.odone,show=G.mode==='lesson'&&G.lessonDone||mm||om,cl=document.body&&document.body.classList;
    if(!show){bar.hidden=true;nextKey='';if(cl)cl.remove('has-next');return}
    if(mm){const btns=`<button data-act="mate" data-n="${G.n}" data-i="${G.qi}">重來</button>${nextMateBtn()}`,key='m'+G.n+'_'+G.qi+G.demo+btns;if(nextKey!==key){bar.innerHTML=`<span class="nb-txt"><b>${G.demo?'解答示範完畢':'挑戰成功！'}</b><small>${setName(G.n)}・第 ${G.qi+1} 題</small></span><span class="nb-btns">${btns}</span>`;nextKey=key;bar.style.animationDelay=Math.round(animWait()+(G.demo?350:1400))+'ms'}bar.hidden=false;if(cl)cl.add('has-next');return}
    if(om){const nx=G.oi+1<OPENINGS.length,btns=`<button data-act="opening" data-i="${G.oi}">重來</button>`+(nx?`<button class="pri" data-act="opening" data-i="${G.oi+1}">下一課</button>`:'<button class="pri" data-act="tactics">課程列表</button>'),key='o'+G.oi+btns;if(nextKey!==key){bar.innerHTML=`<span class="nb-txt"><b>開局走完了！</b><small>${OPENINGS[G.oi].t}</small></span><span class="nb-btns">${btns}</span>`;nextKey=key;bar.style.animationDelay=Math.round(animWait()+350)+'ms'}bar.hidden=false;if(cl)cl.add('has-next');return}
    const nx=G.li+1<LESSONS.length,btns=nx?`<button class="pri" data-act="lesson" data-i="${G.li+1}">下一課</button>`:'<button class="pri" data-act="lessons">課程列表</button>',key=G.li+btns;
    if(nextKey!==key){bar.innerHTML=`<span class="nb-txt"><b>這一課完成！</b><small>${LESSONS[G.li].title}</small></span><span class="nb-btns">${btns}</span>`;nextKey=key;bar.style.animationDelay=Math.round(animWait()+350)+'ms'}bar.hidden=false;if(cl)cl.add('has-next')}

  /* ---------- Checkmate 挑戰：Lichess 實戰殺局，一到四步殺各 100 題 ---------- */
  const MATES=window.ChessMates||{},MN=[1,2,3,4].filter(n=>MATES[n]&&MATES[n].length),MZH={1:'一',2:'兩',3:'三',4:'四'};
  const THEME={backRankMate:'底線殺',smotheredMate:'悶殺（騎士殺困在自家棋子中的國王）',anastasiaMate:'安娜斯塔西亞殺',arabianMate:'阿拉伯殺（城堡＋騎士）',bodenMate:'博登殺（雙主教交叉）',doubleBishopMate:'雙主教殺',dovetailMate:'燕尾殺',hookMate:'鉤形殺',operaMate:'歌劇院殺',pillsburysMate:'皮爾斯伯里殺',morphysMate:'莫菲殺',killBoxMate:'方框殺',vukovicMate:'武科維奇殺',blindSwineMate:'盲豬殺（雙城堡在第七排）',cornerMate:'角落殺',triangleMate:'三角殺',balestraMate:'弩形殺',sacrifice:'棄子',promotion:'Promotion（升變）',underPromotion:'Underpromotion（升變成皇后以外）',enPassant:'En passant（吃過路兵）',castling:'Castling（入堡）',doubleCheck:'雙重 Check',discoveredAttack:'閃擊（移開擋路的棋子）',quietMove:'不將軍的妙著'};
  /* 戰術學習：同一套解題介面，題組換成 Lichess 的雙攻、牽制、串擊、閃擊 */
  const TACS=window.ChessTactics||{},TN=['fork','pin','skewer','discoveredAttack'].filter(k=>TACS[k]&&TACS[k].length);
  const TINFO={fork:{t:'Fork',zh:'雙攻',d:'一顆棋子同時攻擊兩個目標，對手只救得了一個。'},pin:{t:'Pin',zh:'牽制',d:'把對手的棋子釘住：它一離開，後面更重要的棋子就會被吃。'},skewer:{t:'Skewer',zh:'串擊',d:'先攻擊前面的大子，等它讓開，再吃掉後面的棋子。'},discoveredAttack:{t:'Discovered attack',zh:'閃擊',d:'移開擋路的棋子，讓後面的長程棋子突然出擊。'}};
  const isTac=n=>typeof n==='string',bank=n=>(isTac(n)?TACS[n]:MATES[n])||[],pcat=n=>isTac(n)?'tactics':'mates';
  const setTitle=n=>isTac(n)?`${TINFO[n].t}<small>（${TINFO[n].zh}）</small>`:`Mate in ${n}<small>（${MZH[n]}步殺）</small>`,setName=n=>isTac(n)?TINFO[n].zh:`Mate in ${n}`;
  const mkey=(n,i)=>n+'_'+bank(n)[i].i,mateDoneCount=n=>{const p=progs(pcat(n));return bank(n).filter((_,i)=>p[mkey(n,i)]).length};
  /* ---------- 戰術學習・開局：電腦示範對手，你這一方的每一步自己下 ---------- */
  const OPENINGS=window.ChessOpenings||[];
  function openingsHTML(){if(!OPENINGS.length)return '';const p=progs('openings'),done=OPENINGS.filter(o=>p[o.id]).length,show=(G&&G.mode==='open')||done<OPENINGS.length;
    const row=(o,i)=>`<button data-act="opening" data-i="${i}" class="${p[o.id]?'done':''}"><span class="index">${p[o.id]?'✓':i+1}</span><b>${o.t}</b><small>${p[o.id]?'已完成':(o.side>0?'執白':'執黑')+'・'+o.steps.length+' 步'}</small></button>`;
    return `<details class="pz-sec" ${show?'open':''}><summary><b>Opening<small>（開局）</small></b><span>${done} / ${OPENINGS.length}</span></summary><p class="note">開局三原則：搶中央、先出騎士和主教、儘早 Castling。前五種你執白，後五種你執黑。</p><p class="progress-line"><i><b style="width:${done/OPENINGS.length*100}%"></b></i></p><div class="list">${OPENINGS.map(row).join('')}</div></details>`}
  function startOpening(i){const o=OPENINGS[i];if(!o)return showTactics();saveGame();closePromo();state(C.fromFEN(C.START),'open',{oi:i,step:0,owait:false,odone:false,busy:false,otxt:o.d,me:o.side,view:o.side});hideModal();render()}
  const openGoal=()=>{const st=OPENINGS[G.oi].steps[G.step];return st?C.parseUci(G.p,st[0]):0};
  const openTxt=i=>`<b class="san">${G.moves[i]?G.moves[i].san:''}</b>　${OPENINGS[G.oi].steps[i][1]}`;
  const openYou=st=>`<b class="you">輪到你：</b>${st[2]||'照這個開局，下一步該怎麼走？'}`;
  function openEnd(txt){const o=OPENINGS[G.oi];if(G.step<o.steps.length)return false;G.odone=true;G.owait=false;completed(o.id,'openings');G.otxt=txt+'<br><b class="good">這段開局走完了！</b>';render();later(()=>sfx('lesson'),250);return true}
  function openNext(){if(!G||G.mode!=='open'||G.owait||G.odone||G.busy||animWait()>0)return;const o=OPENINGS[G.oi],st=o.steps[G.step];if(!st)return;
    if(G.p.side===G.me){G.owait=true;G.otxt=openYou(st);sfx('tap');return render()}
    const m=openGoal();if(!m)return toast('這一步走不了。');pushMove(m);G.step++;const txt=openTxt(G.step-1);if(openEnd(txt))return;
    const nx=o.steps[G.step];if(nx&&G.p.side===G.me){G.owait=true;G.otxt=txt+'<br>'+openYou(nx)}else G.otxt=txt;render()}
  function openMove(m){if(!G.owait)return;if(m!==openGoal()){sfx('wrong');selected=-1;render();return toast('這個開局不是這樣走，再想想；也可以按「提示」。')}
    pushMove(m);G.owait=false;G.tip=null;G.step++;const txt=`<b class="good">正確！</b>${openTxt(G.step-1)}`;if(openEnd(txt))return;G.otxt=txt;render()}
  function openPrev(){if(!G||G.mode!=='open'||G.busy||animWait()>0)return;const o=OPENINGS[G.oi];G.tip=null;selected=-1;
    if(!G.step){G.owait=false;G.otxt=o.d;return render()}
    G.odone=false;rebuild(G.moves.length-1);clearAnim();SND.tension(false);G.step--;
    if(G.p.side===G.me){G.owait=true;G.otxt=openYou(o.steps[G.step])}else{G.owait=false;G.otxt=G.step?openTxt(G.step-1):o.d}render()}
  function openHint(){if(!G||G.mode!=='open'||!G.owait)return;const m=openGoal();if(!m)return;G.tip=m;selected=C.from(m);sfx('tap');render();
    $('tipBox').hidden=false;$('tipBox').innerHTML=`<h3>提示</h3><p>綠框標示這一步：<b class="san">${C.san(G.p,m)}</b>（${C.zh(G.p,m)}）。</p>`}
  function openHTML(){const o=OPENINGS[G.oi],n=o.steps.length,st=o.steps[G.step],nx=G.oi+1<OPENINGS.length;
    const btns=G.odone?`<button data-act="opening" data-i="${G.oi}">重來</button><button data-act="tactics">課程列表</button>${nx?`<button class="pri" data-act="opening" data-i="${G.oi+1}">下一課</button>`:''}`
      :`<button data-act="tactics">課程列表</button><button data-act="oprev" ${G.step||G.owait?'':'disabled'}>上一步</button>${G.owait?'<button data-act="ohint">提示</button>':`<button class="pri" data-act="onext" ${G.busy?'disabled':''}>${G.step?'下一步':'開始'}</button>`}`;
    return `<div class="study-top"><span>開局・${o.side>0?'你執白':'你執黑'}</span><span>${Math.min(G.step,n)} / ${n}</span></div><div class="study-bar"><i style="width:${Math.min(G.step,n)/n*100}%"></i></div><h3>${o.t}<small>${o.en}</small></h3><p>${G.otxt}</p>${!G.odone&&!G.owait&&st?`<p class="muted">按「${G.step?'下一步':'開始'}」${G.p.side===G.me?'，輪到你走。':'，看對手怎麼走。'}</p>`:''}<div class="study-actions">${btns}</div>`}
  function showMates(open){showSets(MN,'Checkmate 挑戰','全部取自 Lichess 線上實戰。每題先看對手剛下的一步，再由你接手，在指定步數內 Checkmate 對手。只要能在步數內將死，走不同的殺法也算對；兩步殺以上，對手會實際抵抗。',open)}
  function showTactics(open){showSets(TN,'戰術學習','先學開局：電腦示範對手的走法，你這一方的每一步自己下。戰術題組全部取自 Lichess 線上實戰：每題先看對手剛下的一步，再用指定的戰術贏得子力，對手會照實戰應對。',open,openingsHTML())}
  function showSets(list,title,note,open,pre=''){const cat=pcat(list[0]),p=progs(cat);let cur=open||(G&&G.mode==='mate'&&list.includes(G.n)?G.n:0);if(!cur)cur=list.find(n=>bank(n).some((_,i)=>!p[mkey(n,i)]))||list[0];
    modal(`<h2 id="modalTitle">${title}</h2><p class="note">${note}</p>${pre}${list.map(n=>{const L=bank(n),done=L.filter((_,i)=>p[mkey(n,i)]).length;return `<details class="pz-sec" ${n===cur?'open':''}><summary><b>${setTitle(n)}</b><span>${done} / ${L.length}</span></summary>${isTac(n)?`<p class="note">${TINFO[n].d}</p>`:''}<p class="progress-line"><i><b style="width:${done/L.length*100}%"></b></i></p><div class="tgrid">${L.map((q,i)=>`<button data-act="mate" data-n="${n}" data-i="${i}" class="${p[mkey(n,i)]?'done':''}" aria-label="${setName(n)} 第 ${i+1} 題${p[mkey(n,i)]?'，已完成':''}">${i+1}</button>`).join('')}</div></details>`}).join('')}<p class="note credit">題目來源：<a href="https://database.lichess.org/#puzzles" target="_blank" rel="noopener">Lichess 題庫</a>（CC0 公眾領域），經本站引擎驗算，依難度由淺到深排列。</p><div class="actions"><button data-act="menu">返回</button></div>`)}
  function nextMateBtn(){const n=G.n,i=G.qi,list=isTac(n)?TN:MN,nn=list[list.indexOf(n)+1];return i+1<bank(n).length?`<button class="pri" data-act="mate" data-n="${n}" data-i="${i+1}">下一題</button>`:nn?`<button class="pri" data-act="mate" data-n="${nn}" data-i="0">挑戰 ${setName(nn)}</button>`:`<button class="pri" data-act="${isTac(n)?'tactics':'mates'}">題目列表</button>`}
  function startMate(n,i,demo=false){const q=bank(n)[i];if(!q)return isTac(n)?showTactics():showMates();saveGame();closePromo();const pos=C.fromFEN(q.f),me=-pos.side;
    state(pos,'mate',{n,qi:i,q,me,view:me,line:q.m.split(' '),ply:0,remaining:isTac(n)?q.m.split(' ').length/2:n,tac:isTac(n),offBook:false,intro:true,mateDone:false,demo,miss:0,hintStage:0});hideModal();render();
    const g=G,e=epoch;setTimeout(()=>{if(G!==g||epoch!==e)return;pushMove(C.parseUci(g.p,g.line[0]));g.ply=1;g.intro=false;render();if(demo)demoStep(g,e)},RM?150:700)}
  function demoStep(g,e){later(()=>{if(G!==g||epoch!==e)return;if(g.ply>=g.line.length){g.over=true;g.result={winner:g.me,reason:C.inCheck(g.p)&&!C.legal(g.p).length?'Checkmate':'tactic'};render();return}pushMove(C.parseUci(g.p,g.line[g.ply]));g.ply++;render();demoStep(g,e)},g.ply===1?500:900)}
  async function mateMove(m){const g=G,e=epoch;if(g.thinking)return;const before=g.moves.length,exp=g.offBook?0:C.parseUci(g.p,g.line[g.ply]),q=C.clone(g.p);C.make(q,m);const mates=C.inCheck(q)&&!C.legal(q).length;
    let ok=m===exp||mates,reply=0;selected=-1;g.tip=null;$('tipBox').hidden=true;
    let defense=0;
    if(g.tac){}else if(!ok&&g.remaining===2&&C.legal(q).length){const rs=C.legal(q);defense=rs.find(r=>{const z=C.make(q,r),safe=!C.mateMoves(q,1).length;C.unmake(q,r,z);return safe})||0;if(!defense){ok=true;reply=rs.find(r=>Math.abs(q.b[C.from(r)])===C.K)||rs[0];g.offBook=true}}
    else if(!ok&&g.remaining>2&&C.legal(q).length){g.thinking=true;render();const r=await ask(q,{level:4,time:1800,noise:0,analyze:true});if(G!==g||epoch!==e)return;g.thinking=false;
      if(r&&r.m&&C.MATE+r.score<=2*g.remaining-2){ok=true;reply=r.m;g.offBook=true}else defense=r&&r.m}
    if(!ok)return mateWrong(m,before,defense);
    pushMove(m);g.hintStage=0;
    if(mates||g.tac&&g.ply+1>=g.line.length){g.mateDone=true;g.over=true;g.result={winner:g.me,reason:mates?'Checkmate':'tactic'};if(!g.demo)completed(mkey(g.n,g.qi),pcat(g.n));render();later(()=>sfx('win'),300);return}
    g.remaining--;g.ply++;if(!reply)reply=C.parseUci(g.p,g.line[g.ply]);g.thinking=true;render();
    later(()=>{if(G!==g||epoch!==e)return;pushMove(reply);g.ply++;g.thinking=false;render();later(()=>toast(g.remaining>1?`對手已應對，還剩 ${g.remaining} 步。`:g.tac?'對手已應對，輪到你收下戰果！':'對手已應對，輪到你最後一擊！'),0)},380)}
  async function mateWrong(m,before,defense=0){const g=G,e=epoch;g.miss++;g.hintStage=0;pushMove(m);sfx('wrong');const stale=!C.inCheck(g.p)&&!C.legal(g.p).length;g.thinking=true;render();
    toast(stale?'這步造成 Stalemate（和棋）：對手沒被 Check，卻無棋可走。':g.tac?'這步不是最好的一步，看看對手怎麼應對。':`這步沒辦法在 ${g.remaining} 步內 Checkmate，看看對手怎麼化解。`);
    const back=()=>later(()=>{if(G!==g||epoch!==e)return;rebuild(before);clearAnim();g.thinking=false;SND.tension(false);render();toast('已退回原位，再想想看。')},1300);
    if(stale)return back();const r=defense&&C.legal(g.p).includes(defense)?{m:defense}:await ask(g.p,{level:4,time:500,noise:0});if(G!==g||epoch!==e)return;if(r&&r.m)later(()=>{if(G!==g||epoch!==e)return;pushMove(r.m);back()},250);else back()}
  async function mateHint(){const g=G,e=epoch;if(g.over||g.thinking||g.intro||g.demo)return;closePromo();let m=g.offBook?0:C.parseUci(g.p,g.line[g.ply]);
    if(!m){g.thinking=true;render();const r=await ask(g.p,{level:4,time:1500,noise:0,analyze:true});if(G!==g||epoch!==e)return;g.thinking=false;m=r&&r.m;if(!m){render();return toast('暫時無法推算，請再試一次。')}}
    g.hinted=true;const box=$('tipBox');box.hidden=false;
    if(g.hintStage<1){g.hintStage=1;g.tip=null;selected=C.from(m);render();box.innerHTML=`<h3>提示一</h3><p>試試移動 <b class="san">${C.sqName(C.from(m))}</b> 的${C.names(Math.abs(g.p.b[C.from(m)]))}，想想它可以走到哪裡。</p><p class="muted">再按一次「提示」會顯示完整走法。</p>`;return}
    g.tip=m;selected=C.from(m);render();box.innerHTML=`<h3>提示二</h3><p>綠框標示這一步：<b class="san">${C.san(g.p,m)}</b>（${C.zh(g.p,m)}）。${why(g.p,m)}</p>`}
  function renderMate(box){const L=bank(G.n),T=G.tac&&TINFO[G.n],done=mateDoneCount(G.n),first=G.moves[0],tags=(G.q.t||'').split(' ').map(t=>THEME[t]).filter(Boolean),me=G.me>0?'白':'黑';
    box.innerHTML=`<div class="study-top"><span>${T?'戰術學習':'Checkmate 挑戰'}・已完成 ${done} / ${L.length}</span><span>第 ${G.qi+1} 題</span></div><div class="study-bar"><i style="width:${done/L.length*100}%"></i></div><h3>${setTitle(G.n)}</h3>
      <p>${G.intro?'對手正要走棋⋯⋯':first?`對手剛走了 <b class="san">${first.san}</b>（${first.zh}）。`:''}你執${me}方，${T?`${T.d}用「${T.zh}」贏得子力，共要走 ${G.line.length/2} 步。`:G.n===1?'找出一步 Checkmate。':`要在 ${G.n} 步之內 Checkmate 對手，對手會盡力抵抗。`}</p>
      <p class="${G.mateDone||G.demo&&G.over?'good':'you'}">${G.demo?(G.over?'解答示範完畢，按「重來」自己走一次。':'解答示範中⋯⋯'):G.mateDone?(T&&G.result&&G.result.reason!=='Checkmate'?`解開了！${G.q.g?`淨賺約 ${G.q.g} 個士兵的子力`:'成功取得優勢'}${G.miss||G.hinted?'。':'，一次就解開，漂亮！'}`:G.miss||G.hinted?'Checkmate！挑戰成功。':'Checkmate！一次就解開，漂亮！'):G.thinking?'對手思考中⋯⋯':G.intro?'看清楚對手的這一步。':`換你走：還剩 ${G.remaining} 步。`}</p>
      ${G.over&&tags.length?`<p class="mate-tags">${tags.map(t=>`<span>${t}</span>`).join('')}</p>`:''}
      <div class="study-actions"><button data-act="${T?'tactics':'mates'}">題目列表</button>${G.over?`<button data-act="mate" data-n="${G.n}" data-i="${G.qi}">重來</button>${nextMateBtn()}`:''}</div>
      <p class="credit">Lichess 第 <a href="https://lichess.org/training/${G.q.i}" target="_blank" rel="noopener">${G.q.i}</a> 題・難度分數 ${G.q.r}</p>`}

  /* ---------- 選單 ---------- */
  function showMenu(){saveGame();closePromo();const current=G&&!G.preview&&(!G.over||G.mode==='mate'),sv=LS.get('cs_save',null);
    modal(`<div class="hero"><div class="hero-art" aria-hidden="true"><span class="hp ${pcCls(C.K)}"></span><span class="hp b2 ${pcCls(-C.N)}"></span><span class="hp b3 ${pcCls(C.Q)}"></span></div>
      <div class="brand"><div class="emblem" aria-hidden="true"><span>鳩</span></div><div><small>黑白方寸・運籌帷幄</small><h2 id="modalTitle">鳩特西洋棋</h2></div></div><p class="brand-sub">國際標準規則，白方先手。和五位鳩特對弈，或和朋友在同一台裝置對戰。</p></div>
      ${G?.over&&G.mode==='game'?'<button class="pri wide" data-act="result">查看對局結算</button>':''}${current?`<button class="pri wide" data-act="continue">${G.mode==='lesson'||G.mode==='open'?'回到這一課':G.mode==='mate'?'回到這一題':'繼續目前的對局'}</button>`:''}${sv&&!current?'<button class="wide" data-act="resume">繼續上次的對局</button>':''}
      <div class="modes"><button class="mode big" data-act="solo"><span class="mode-ic ${pcCls(C.K)}"></span><b>對戰鳩特</b><small>五位電腦鳩特，從嬰兒下到大師</small></button>
      <button class="mode" data-act="pvp"><span class="mode-ic ${pcCls(-C.K)}"></span><b>雙人對戰</b><small>同一台裝置，輪流下</small></button>
      <button class="mode" data-act="vocab"><span class="mode-ic txt" aria-hidden="true">Aa</span><b>下棋學英文</b><small>翻開大理石碑，學西洋棋英文</small></button>
      <button class="mode" data-act="lessons"><span class="mode-ic ${pcCls(C.P)}"></span><b>新手教學</b><small>${(()=>{const d=Object.keys(progs()).length;return d?`已完成 ${d} / ${LESSONS.length} 課`:`${LESSONS.length} 課，從棋子走法學起`})()}</small></button>
      <button class="mode" data-act="mates"><span class="mode-ic ${pcCls(-C.Q)}"></span><b class="lt">Check&shy;mate 挑戰</b><small>${(()=>{const d=MN.reduce((a,n)=>a+mateDoneCount(n),0),t=MN.reduce((a,n)=>a+MATES[n].length,0);return d?`已完成 ${d}／${t} 題`:`Mate in 1～4，共 ${t} 題實戰殺局`})()}</small></button>
      <button class="mode" data-act="tactics"><span class="mode-ic ${pcCls(C.N)}"></span><b>戰術學習</b><small>${(()=>{const d=TN.reduce((a,n)=>a+mateDoneCount(n),0),t=TN.reduce((a,n)=>a+bank(n).length,0);const o=Object.keys(progs('openings')).length;return d||o?`開局 ${o}／${OPENINGS.length}・題目 ${d}／${t}`:'開局、雙攻、牽制、串擊、閃擊'})()}</small></button>
      <button class="mode" data-act="classics"><span class="mode-ic ${pcCls(-C.B)}"></span><b>著名棋譜</b><small>${(()=>{const d=Object.values(LS.get('cc_prog',{})).filter(x=>x&&x.done).length;return d?`已解完 ${d} / 18 局`:'歌劇院之局、不朽之局等 18 局名局'})()}</small></button></div>
      <div class="actions left menu-links"><button data-act="rank"><svg class="ic"><use href="#i-trophy"/></svg>最少手數榜</button><button data-act="rules"><svg class="ic"><use href="#i-book"/></svg>玩法與規則</button><button data-act="growth"><svg class="ic"><use href="#i-trophy"/></svg>我的成長</button></div><p class="note">國際標準規則・白方先手・自動存檔</p>`)}
  function opt(k,values){return `<div class="opts">${values.map(([v,t])=>`<button data-act="option" data-k="${k}" data-v="${v}" aria-pressed="${OPT[k]===v}">${t}</button>`).join('')}</div>`}
  let setupPvp=false;
  function setup(pvp=false){setupPvp=pvp;modal(`<h2 id="modalTitle">${pvp?'雙人對戰':'對戰鳩特'}</h2><p class="note">國際標準規則。白方先走，雙方輪流，把對方國王 Checkmate 就獲勝。</p>${pvp?'<h3>棋盤方向</h3>'+opt('autoFlip',[[false,'固定白方在下'],[true,'自動轉向輪到的一方']])+'<p class="note">固定時也可以隨時按「翻轉」換邊看；手機傳來傳去下，選自動轉向比較方便。</p>'
      :'<h3>對手</h3><div class="level-grid">'+LEVELS.map((n,i)=>`<button data-act="option" data-k="level" data-v="${i}" aria-pressed="${OPT.level===i}"><span class="lv">${'嬰幼青成師'[i]}</span>${n}<span class="stars" aria-hidden="true">${'★'.repeat(i+1)}</span></button>`).join('')+'</div>'+`<p class="note">${LEVEL_INFO[OPT.level]}</p><h3>你執哪一方</h3>`+opt('side',[[1,'白方・先手'],[-1,'黑方・後手'],[0,'隨機']])+'<h3>電腦讓子</h3>'+opt('hc',[['none','不讓'],['knight','讓一騎士'],['rook','讓一城堡'],['queen','讓皇后']])+'<p class="note">讓子只移除電腦的棋子。剛學會規則的同學可以從讓皇后開始。</p>'}
    <div class="actions"><button data-act="menu">返回</button><button class="pri" data-act="start">開始對局</button></div>`)}
  function showRules(){modal(`<h2 id="modalTitle">玩法與規則</h2><ul class="rules">
    <li>白方先走，雙方輪流走一步。點棋子，再點目的地；綠點是可以走的格子，紅框是可以吃的子。右上角「名稱」可以在棋子上顯示中文名，「走法」會說明點到的棋子怎麼走。</li>
    <li><b>國王</b>往任何方向走一格；<b>皇后</b>直、橫、斜都能走任意格；<b>城堡</b>直橫任意格；<b>主教</b>斜走任意格；<b>騎士</b>走「L」形，可以跳過棋子；<b>士兵</b>往前一格，第一次可走兩格，吃子要斜前方。</li>
    <li><b>Check</b>（將軍）：國王正受到攻擊，必須立刻解圍。<b>Checkmate</b>（將死）：被 Check 又無法解圍，輸棋。</li>
    <li><b>Castling</b>（入堡）：國王和那一側的城堡都沒動過、中間沒有棋子、國王沒有被 Check，而且國王經過與落下的格子都沒被攻擊時，國王往城堡方向走兩格，城堡跳到國王另一邊。往近的一側是短 Castling，往遠的一側是長 Castling。</li>
    <li><b>En passant</b>（吃過路兵）：對方士兵從起點一次走兩格、停在你的士兵旁邊時，你可以在<b>下一步</b>斜走到它經過的那格把它吃掉；過了這一步就不能吃。</li>
    <li><b>Promotion</b>（升變）：士兵走到對方底線，必須換成皇后、城堡、主教或騎士（通常選皇后）。</li>
    <li><b>Stalemate</b>（逼和）：輪到的一方沒被 Check，卻沒有任何合法的棋可走，算<b>和棋</b>。優勢的一方要小心，別把對方「困死」卻沒有 Checkmate。走出這種棋之前，畫面會先提醒你。</li>
    <li>其他 <b>Draw</b>（和棋）：同一局面第三次出現；連續五十回合雙方都沒吃子也沒動士兵；剩下的子力不可能 Checkmate（例如只剩國王，或國王加一個騎士或主教）。</li>
    <li>成年、大師鳩特判斷大勢已去時會主動認輸（Resign），算你獲勝；嬰兒、幼年、青年鳩特不會認輸，要你親手 Checkmate。快碰到五十步規則時，畫面會倒數提醒。</li>
    <li>棋譜用國際通用記法：K 國王、Q 皇后、R 城堡、B 主教、N 騎士（K 已經給國王用了），士兵不寫字母；x 表示吃子，+ 是 Check，# 是 Checkmate，O-O 短 Castling，O-O-O 長 Castling，=Q 是 Promotion 成皇后。右邊附中文說明。</li>
    <li>右上角「3D」可以切換成 3D 大理石棋盤，一樣點棋子再點目的地；較舊或較慢的裝置會自動使用 2D，你的選擇會記在這台裝置。3D 時棋盤下方可以切換「斜視」與「俯瞰」：俯瞰是從上方往下看，不會被前排棋子擋住，比較不會按錯。</li>
    <li>形勢條是局面分數估計，並非實際勝率。電腦在瀏覽器內運算。</li>
    <li>最少手數榜按雙方合計步數排名，同手數比用時。只收不讓子、執白先手、未悔棋、未用提示的電腦對局勝局。</li>
    <li class="credit">棋子圖：Colin M.L. Burnett 繪製（維基共享資源，BSD 授權）。配樂：帕海貝爾〈D 大調卡農〉改編，使用 FluidR3_GM 音色庫的教堂管風琴與管鐘取樣（<a href="https://creativecommons.org/licenses/by/3.0/us/" target="_blank" rel="noopener">CC BY 3.0</a>）。3D 棋盤：<a href="https://threejs.org/" target="_blank" rel="noopener">three.js</a>（MIT 授權）。</li></ul>
    <p class="note">走子與勝負依 <a href="https://handbook.fide.com/chapter/E012023" target="_blank" rel="noopener">國際棋聯 FIDE 西洋棋規則</a>。對局進度會記在這台裝置。</p><div class="actions"><button class="pri" data-act="menu">回選單</button></div>`)}

  /* ---------- 下棋學英文：兩欄大理石碑，正面英文、背面中文，可聽發音 ---------- */
  const VOCAB=[['King','國王','往任何方向走一格；被 Checkmate 就輸了。',C.K],['Queen','皇后','直、橫、斜都能走任意格，是最強的棋子。',C.Q],
    ['Rook','城堡','直走或橫走任意格。記法寫 R。',C.R],['Bishop','主教','斜著走任意格，永遠停在同色格上。',C.B],
    ['Knight','騎士','走 L 形，能跳過棋子。記法寫 N。',C.N],['Pawn','士兵','往前走、斜前方吃子，走到底線可以 Promotion。',C.P],
    ['Piece','棋子','泛指棋盤上的棋子。'],['Board','棋盤','8 × 8，共 64 格。'],
    ['Square','格子','棋盤上的一格，例如 e4。'],['Move','一步棋','也可以當動詞「走棋」。'],
    ['Rank','橫列','棋盤的橫排，用 1～8 表示。'],['File','直行','棋盤的直行，用 a～h 表示。'],
    ['Diagonal','斜線','主教和皇后斜著走的方向。'],['Capture','吃子','走到對方棋子的格子把它吃掉。記法寫 x。'],
    ['Check','將軍','國王正被攻擊，必須立刻解圍。記法寫 +。'],['Checkmate','將死','被 Check 又無法解圍，輸棋。記法寫 #。'],
    ['Stalemate','逼和','沒被 Check 卻無棋可走，算和棋。'],['Draw','和棋','沒有勝負的結果。'],
    ['Resign','認輸','主動投降，結束對局。'],['Castling','入堡','國王往城堡方向走兩格，城堡跳到另一邊。'],
    ['En passant','吃過路兵','源自法文，意思是「路過時」。吃掉剛走兩格經過旁邊的士兵。'],['Promotion','升變','士兵走到底線，換成皇后等棋子。'],
    ['Opening','開局','對局剛開始、雙方出動棋子的階段。'],['Middlegame','中局','棋子都出動後，互相攻防的階段。'],
    ['Endgame','殘局','棋子剩下不多的最後階段。'],['Threat','威脅','下一步就能造成的攻擊。'],
    ['Fork','雙重攻擊','一顆棋子同時攻擊兩個目標（俗稱「叉子」）。'],['Pin','牽制','被攻擊的棋子一動，後面更重要的棋子就會被吃。'],
    ['Skewer','串擊','攻擊重要的棋子，它躲開後吃掉後面的棋子。'],['Sacrifice','棄子','故意送掉棋子，換取更大的好處。'],
    ['Gambit','棄兵開局','開局故意送兵，換取出子速度。'],['Blunder','大失誤','嚴重的壞棋，常常讓局勢一下子翻盤。']];
  function showVocab(){const card=([en,zh,tip,pc],i)=>`<div class="tab" id="tab${i}"><div class="tab-in">
      <div class="face front" data-act="flipcard" data-i="${i}"><button class="word${en.length>6?' long':''}" data-act="flipcard" data-i="${i}" aria-label="${en}，點一下看中文">${en}</button><button class="say" data-act="say" data-i="${i}" aria-label="聽 ${en} 的發音"><svg class="ic"><use href="#i-sound"/></svg></button></div>
      <div class="face back" data-act="flipcard" data-i="${i}">${pc?`<span class="tab-pc ${pcCls(pc)}" aria-hidden="true"></span>`:''}<button class="word zh" data-act="flipcard" data-i="${i}" aria-label="${zh}，點一下翻回英文">${zh}</button><small>${tip}</small></div></div></div>`;
    modal(`<h2 id="modalTitle">下棋學英文</h2><p class="note">點英文單字翻面看中文，再點一次翻回來；按喇叭聽發音。共 ${VOCAB.length} 個單字。</p><div class="vocab">${VOCAB.map(card).join('')}</div>
      <div class="actions"><button data-act="vocabreset">全部翻回英文</button><button data-act="vocabshuffle">打亂順序</button><button class="pri" data-act="menu">返回</button></div>`);$('box').classList.add('wide-box')}
  function say(i){const en=VOCAB[i]?.[0];if(!en)return;const sp=window.speechSynthesis;if(!sp||!window.SpeechSynthesisUtterance)return toast('這台裝置不支援語音朗讀。');
    sp.cancel();const u=new SpeechSynthesisUtterance(en),vs=sp.getVoices(),v=vs.find(x=>/^en[-_]US/i.test(x.lang)&&/samantha|google|aria|jenny|natural/i.test(x.name))||vs.find(x=>/^en[-_]US/i.test(x.lang))||vs.find(x=>/^en/i.test(x.lang));
    u.lang='en-US';if(v)u.voice=v;u.rate=.82;sp.speak(u);document.querySelectorAll('.tab .say.on').forEach(e=>e.classList.remove('on'));document.querySelectorAll(`#tab${i} .say`).forEach(e=>{e.classList.add('on');setTimeout(()=>e.classList.remove('on'),900)})}

  /* ---------- 結算 ---------- */
  function finish(winner,reason){if(!G||G.over)return;tick();cancelJobs();closePromo();G.over=true;G.result={winner,reason};LS.del('cs_save');
    if(!G.pvp&&!G.practice){const all=LS.get('cs_record',{}),r=all[G.level]||{w:0,l:0,d:0};r[winner===0?'d':winner===G.me?'w':'l']++;all[G.level]=r;LS.set('cs_record',all)}
    const eligible=!G.pvp&&!G.practice&&winner===G.me&&G.me===1&&G.hc==='none'&&!G.undid&&!G.hinted&&G.initial===C.START;
    if(eligible){G.rankRec={level:G.level,moves:G.moves.length,sec:Math.floor(G.elapsed/1000)};const local=LS.get('cs_local_rank',{}),l=local[G.level]||[];l.push({...G.rankRec,date:Date.now()});local[G.level]=l.sort((a,b)=>a.moves-b.moves||a.sec-b.sec).slice(0,10);LS.set('cs_local_rank',local)}
    render();const g=G,snd=winner===0?'draw':g.pvp||winner===g.me?'win':'lose',show=()=>{if(G!==g||!g.over)return;sfx(snd);showFinish();if(snd==='win')confetti()};SND.tension(false);
    if(winner===0&&reason.startsWith('Stalemate'))later(()=>{banner('Stalemate','mate');speak('stalemate','Stalemate')},200);
    /* Checkmate：等動畫跑完、語音唸完，再隔兩秒才唸「White／Black wins」並跳出結果 */
    if(reason==='Checkmate'&&!RM){const wait=()=>{if(G!==g)return;if(animWait()>0||finale||!voiceIdle())return setTimeout(wait,120);setTimeout(()=>{if(G!==g)return;speak(winner>0?'white':'black',winner>0?'White wins':'Black wins');show()},2000)};setTimeout(wait,animWait()+300)}else if(!RM&&animWait())setTimeout(show,animWait()+300);else show()}
  function confetti(){if(RM||!document.body)return;for(let i=0;i<28;i++){const e=document.createElement('i');e.className='petal'+(i%3?'':' dark');e.style.left=(Math.random()*100)+'vw';e.style.animationDuration=(3.2+Math.random()*2.6)+'s';e.style.animationDelay=(Math.random()*1.4)+'s';e.style.setProperty('--px',(Math.random()*200-100)+'px');e.style.setProperty('--pr',(Math.random()*720-360)+'deg');e.style.scale=String(.6+Math.random()*.8);document.body.appendChild(e);setTimeout(()=>e.remove(),6500)}}
  function showFinish(){const g=G,w=g.result.winner,cls=w===0?'draw':g.pvp||w===g.me?'win':'lose',big=w===0?(g.result.reason.startsWith('Stalemate')?'Stalemate':'Draw'):g.result.reason==='Checkmate'?'Checkmate':'Resign',who=w===0?'和棋':g.pvp?(w===1?'白方勝':'黑方勝'):w===g.me?'你贏了！':'鳩特勝';
    modal(`<div class="finish ${cls}"><small class="eyebrow">鳩特西洋棋・對局結束</small><h2 id="modalTitle" class="finish-title">${deco()}<span class="ft">${big}</span></h2><p class="finish-who">${who}</p>${g.result.reason!==big?`<p>${esc(g.result.reason)}</p>`:""}<div class="stats"><div class="stat"><b>${g.moves.length}</b><small>雙方合計手數</small></div><div class="stat"><b>${fmt(g.elapsed)}</b><small>對局用時</small></div></div><span class="finish-seal">${w===0?'以棋會友':'鳩特棋局'}</span>${g.rankRec?'<p class="note">符合最少手數榜資格，本機成績已記錄。</p>':''}
      <div class="actions">${g.rankRec?'<button class="pri" data-act="ranksubmitform">登上榮譽榜</button>':''}<button data-act="review">查看棋局</button><button data-act="again">再下一局</button><button data-act="menu">選單</button></div></div>`)}

  /* ---------- 榮譽榜（與將棋、象棋共用 sg_rank 規則；cs_ 前綴分榜） ---------- */
  const DB='https://element-uno-default-rtdb.firebaseio.com';
  async function rankFetch(level,record){const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),7000);try{
      const SEA=window.JutorSeason,path=DB+'/'+(SEA?SEA.path('sg_rank','cs_'+level):'sg_rank/cs_'+level)+'.json',url=record?path:path+'?orderBy=%22s%22&limitToFirst=10',res=await fetch(url,{signal:ctrl.signal,...record?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...record,t:{'.sv':'timestamp'}})}:{}});
      if(!res.ok)throw new Error(res.status===401||res.status===403?'permission':'network');const data=await res.json();if(record)return data.name;
      return Object.entries(data||{}).map(([id,v])=>({id,n:String(v.n||'').slice(0,12),s:v.s,t:v.t||0})).filter(x=>Number.isSafeInteger(x.s)&&x.s>=0&&(!SEA||SEA.inSeason(x))).sort((a,b)=>a.s-b.s||a.t-b.t).slice(0,10)}
    finally{clearTimeout(timer)}}
  const rankScore=r=>r.moves*100000+Math.min(r.sec,99999);
  function rankRows(list,hi=''){return list.length?'<ol class="rkl">'+list.map((r,i)=>`<li class="medal m${i<3?i+1:i<5?4:5}${r.id===hi?' me':''}"><span>${i+1}</span><span class="nm">${esc(r.n)}</span><span class="tm">${Math.floor(r.s/100000)} 手<small>${r.s%100000} 秒</small></span></li>`).join('')+'</ol>':'<p class="note">這個難度還沒有人上榜，搶第一吧！</p>'}
  async function showRank(){const req=++rankRequest;modal(`<h2 id="modalTitle">最少手數榜</h2><p class="note">不讓子、執白先手、不悔棋、不用提示，打贏電腦就能挑戰。雙方每走一步計一手，同手數比用時，各級取前十名。</p><div class="opts rank-tabs">${LEVELS.map((n,i)=>`<button data-act="ranklevel" data-i="${i}" aria-pressed="${rankLevel===i}">${n}</button>`).join('')}</div><div class="opts"><button data-act="ranktab" data-v="cloud" aria-pressed="${rankTab==='cloud'}">全站榮譽榜</button><button data-act="ranktab" data-v="local" aria-pressed="${rankTab==='local'}">這台裝置</button></div><div class="rank-status" id="rankList"><p class="note">讀取中…</p></div><div class="actions"><button data-act="menu">返回</button></div>`);
    if(rankTab==='local'){const list=(LS.get('cs_local_rank',{})[rankLevel]||[]).map((r,i)=>({n:new Date(r.date).toLocaleDateString('zh-TW'),s:rankScore(r),id:String(i)}));$('rankList').innerHTML=rankRows(list);return}
    try{const list=await rankFetch(rankLevel);if(req===rankRequest&&$('rankList')){$('rankList').innerHTML=rankRows(list);window.JutorSeason?.decorate($('rankList'),'chess','cs_'+rankLevel)}}catch(e){if(req===rankRequest&&$('rankList'))$('rankList').innerHTML='<p class="note">'+(String(e).includes('permission')?'全站榮譽榜尚未開通。':'目前連不上全站榮譽榜，請稍後再試。')+' 本機成績仍會保留。</p>'}}
  async function showSubmit(){const g=G,r=g?.rankRec;if(!r)return;const req=++rankRequest;modal(`<h2 id="modalTitle">登上榮譽榜</h2><p>${LEVELS[r.level]}・${r.moves} 手・${r.sec} 秒</p><div id="submitArea"><p class="note">正在確認榜單…</p></div><div class="actions"><button data-act="result">回結算</button></div>`);
    try{const list=await rankFetch(r.level);if(G!==g||req!==rankRequest||!$('submitArea'))return;const qualifies=list.length<10||rankScore(r)<list.at(-1).s;$('submitArea').innerHTML=(qualifies?`<p class="good">你擠進前十名了！留下名字：</p><form class="name-form" id="nameForm"><input id="rankName" aria-label="排行榜名字" maxlength="12" required value="${esc(LS.get('cs_name',LS.get('xq_name','')))}" placeholder="名字（最多 12 字）"><button class="pri" type="submit">上榜</button></form>`:'<p class="note">這次還差一點點，下一局再挑戰！</p>')+`<div id="submitList">${rankRows(list)}</div>`}
    catch(e){if(G===g&&req===rankRequest&&$('submitArea'))$('submitArea').innerHTML='<p class="note">目前無法連上全站榮譽榜。這次成績已保存在「這台裝置」，你也可以稍後再送出。</p><button data-act="ranksubmitform">重試</button>'}}
  async function submitRank(ev){ev.preventDefault();const g=G,r=g?.rankRec,input=$('rankName'),n=input?.value.trim();if(!r||!n)return;if(badName(n)){input.focus();return toast('名字含有不適當的字詞，請換一個。')}const button=ev.target.querySelector('button');button.disabled=true;LS.set('cs_name',n);
    try{const id=await rankFetch(r.level,{n,s:rankScore(r)});if(G!==g)return;g.rankRec=null;$('nameForm')?.remove();if($('submitArea'))$('submitArea').insertAdjacentHTML('afterbegin','<p class="good">已送出成績！</p>');sfx('win');try{const list=await rankFetch(r.level);if(G===g&&$('submitList'))$('submitList').innerHTML=rankRows(list,id)}catch(e){toast('成績已送出，榜單暫時無法重新載入。')}}catch(e){if(button.isConnected)button.disabled=false;toast('送出失敗，本機成績已保留，請稍後再試。')}}
  // 與既有遊戲一致的名字檢查；先正規化，再比對常見不雅字。
  function badName(v){const t=String(v).normalize('NFKC').toLowerCase().replace(/[\s._\-~*+=#^%&/\\,，。．、·'"`()（）\[\]{}<>《》「」『』:：;；?？​]/g,'');return /幹你|幹妳|靠北|靠杯|靠夭|操你|雞巴|雞掰|機掰|智障|白癡|白痴|腦殘|去死|死全家|婊|賤人|他媽|你媽|媽的|三小|北七|王八|廢物|畜生|做愛|強姦|陰莖|陰道|色情|屁眼|fuck|fuk|fck|shit|bitch|cunt|dick|pussy|asshole|bastard|nigg|retard|porn|penis|vagina|stfu|kys/i.test(t)}
  async function exportKifu(){const start=C.fromFEN(G.initial);let n=start.full,lines=[];for(let i=0;i<G.moves.length;i++){const h=G.moves[i];if(h.mover>0||i===0)lines.push((h.mover>0?n:n+'...')+'. ');lines[lines.length-1]+=h.san+'（'+h.zh+'） ';if(h.mover<0)n++}
    const text='鳩特西洋棋\n'+(G.initial!==C.START?'起始局面：'+G.initial+'\n':'')+lines.map(s=>s.trim()).join('\n')+(G.over?'\n結果：'+G.result.reason:'');
    try{await navigator.clipboard.writeText(text);toast('棋譜已複製。')}catch(e){modal(`<h2 id="modalTitle">棋譜</h2><p class="note">可以選取下方文字複製。</p><textarea id="kifuText" readonly style="width:100%;height:260px;font:15px/1.8 monospace">${esc(text)}</textarea><div class="actions"><button data-act="continue">返回棋盤</button></div>`);$('kifuText').select()}}

  /* ---------- 3D 棋盤：載入、裝置偵測、流暢度測試、切換 ---------- */
  let v3=null,is3d=false,loading3d=false;
  /* 先看規格：沒有 WebGL2、處理器核心或記憶體太少、省流量、減少動態效果 → 直接用 2D */
  function capable3D(){if(RM)return false;try{const c=document.createElement('canvas');if(!c.getContext('webgl2'))return false}catch(e){return false}
    const hc=navigator.hardwareConcurrency||4,dm=navigator.deviceMemory||8;if(hc<4||dm<4)return false;if(navigator.connection&&navigator.connection.saveData)return false;return true}
  function load3D(auto){if(v3||loading3d)return;loading3d=true;if(G)render();
    import('./chess3d.js').then(mod=>{loading3d=false;const wrap=$('boardWrap');
      const seg=document.createElement('div');seg.className='camseg';seg.setAttribute('role','group');seg.setAttribute('aria-label','3D 視角');seg.innerHTML='<span class="camlbl">視角</span><button data-act="cam" data-v="oblique">斜視</button><button data-act="cam" data-v="top">俯瞰</button>';const row=document.createElement('div');row.className='camrow';row.appendChild(seg);wrap.after(row);
      v3=mod.create(wrap,{cam:OPT.cam,lowPower:auto&&(navigator.hardwareConcurrency||8)<6,onPick:sq=>{if(sq>=0)onSquare(sq);else if(selected>=0&&canPlay()){selected=-1;render()}}});
      is3d=true;wrap.classList.add('is3d');wrap.classList.toggle('top',OPT.cam==='top');render();
      /* 自動選 3D 時，畫兩秒左右測流暢度；太卡就退回 2D（使用者手動選的不測） */
      if(auto)setTimeout(()=>{if(!v3)return;v3.perfTest(avg=>{if(!v3||document.hidden||OPT.dim)return;if(avg>42){disable3D();toast('這台裝置跑 3D 不太順，已切換成 2D 以保持流暢。右上角「3D」可以再切回來。')}},45)},900)})
    .catch(()=>{loading3d=false;if(G)render();if(!auto)toast('3D 棋盤載入失敗，先用 2D。')})}
  function disable3D(){if(!v3)return;v3.destroy();v3=null;is3d=false;document.querySelector('.camrow')?.remove();$('boardWrap').classList.remove('is3d','top');if(G)render()}
  function toggle3D(){if(loading3d)return;if(is3d){disable3D();OPT.dim='2d';toast('已切換成 2D 棋盤。')}else{OPT.dim='3d';load3D(false)}savePrefs()}
  function init3D(){if(OPT.dim==='3d')load3D(false);else if(!OPT.dim&&capable3D())load3D(true)}

  /* ---------- 動作 ---------- */
  function action(a,el){ac();const i=Number(el?.dataset.i);
    if(a==='dim')return toggle3D();if(a==='cam'){OPT.cam=el.dataset.v==='top'?'top':'oblique';savePrefs();$('boardWrap').classList.toggle('top',OPT.cam==='top');sfx('tap');render();return}if(a==='sound'){muted=!muted;savePrefs();render();return}if(a==='music'){musicOn=!musicOn;musicWanted=musicOn;savePrefs();music();render();return}
    if(a==='guides'){guides=!guides;savePrefs();render();return}if(a==='names'){names=!names;savePrefs();render();toast(names?'棋子顯示中文名稱。':'已隱藏中文名稱。');return}
    if(a==='menu')return showMenu();if(a==='continue'||a==='review')return closeModal();if(a==='solo')return setup(false);if(a==='pvp')return setup(true);
    if(a==='option'){let v=el.dataset.v;if(['level','side'].includes(el.dataset.k))v=Number(v);if(el.dataset.k==='autoFlip')v=v==='true';OPT[el.dataset.k]=v;savePrefs();return setup(setupPvp)}
    if(a==='start')return newGame(setupPvp);if(a==='again'){const pvp=G.pvp;OPT.level=G.level;OPT.side=G.pvp?OPT.side:G.me;OPT.hc=G.hc;return newGame(pvp)}if(a==='resume')return resume();if(a==='rules')return showRules();
    if(a==='growth'){saveGame();location.href='growth.html?from=chess';return}if(a==='mates')return showMates();if(a==='tactics')return showTactics();if(a==='mate')return startMate(/^\d+$/.test(el.dataset.n)?Number(el.dataset.n):el.dataset.n,i);if(G&&G.mode==='mate'&&(a==='undo'||a==='resign')){if(a==='undo')return startMate(G.n,G.qi);return modal(`<h2 id="modalTitle">看解答</h2><p>要看這一題的解答示範嗎？看過解答的題目不算完成，之後可以再挑戰一次。</p><div class="actions"><button data-act="continue">繼續想</button><button class="pri" data-act="matedemo">看解答</button></div>`)}if(a==='matedemo')return startMate(G.n,G.qi,true);
    if(a==='hint')return hint();if(a==='undo')return undo();if(a==='flip'){if(!G||G.preview)return;G.view=-G.view;G.flipAnim=true;if(G.pvp)G.autoFlip=false;closePromo();sfx('tap');render();saveGame();return}
    if(a==='resign'){if(!G||G.over)return;return modal(`<h2 id="modalTitle">認輸</h2><p>確定要結束這盤對局嗎？</p><div class="actions"><button data-act="continue">繼續下棋</button><button class="danger" data-act="resignyes">確定認輸</button></div>`)}
    if(a==='resignyes')return finish(G.pvp?-G.p.side:-G.me,(G.pvp?(G.p.side>0?'白方':'黑方'):'你')+'認輸（Resign）');
    if(a==='stalemateno'){stalePending=0;selected=-1;return closeModal()}
    if(a==='stalemateyes'){const m=stalePending;stalePending=0;hideModal();lastTick=performance.now();if(m&&canPlay())play(m);return}
    if(a==='vocab')return showVocab();if(a==='say')return say(i);if(a==='flipcard'){const t=$('tab'+i);if(t){t.classList.toggle('flip');sfx('tap')}return}
    if(a==='vocabreset'){document.querySelectorAll('.tab.flip').forEach(t=>t.classList.remove('flip'));return}
    if(a==='vocabshuffle'){const v=$('box').querySelector('.vocab'),items=[...v.children];for(let k=items.length-1;k>0;k--){const j=Math.random()*(k+1)|0;[items[k],items[j]]=[items[j],items[k]]}items.forEach(e=>{e.classList.remove('flip');v.appendChild(e)});sfx('tap');return}
    if(a==='lessons')return showLessons();if(a==='lesson')return startLesson(i);if(a==='opening')return startOpening(i);if(a==='onext')return openNext();if(a==='oprev')return openPrev();if(a==='ohint')return openHint();
    if(a==='soon')return toast('這個模式還在製作中，下一批推出！');if(a==='classics'){saveGame();location.href='chess_classics.html';return}
    if(a==='rank')return showRank();if(a==='ranklevel'){rankLevel=i;return showRank()}if(a==='ranktab'){rankTab=el.dataset.v;return showRank()}if(a==='ranksubmitform')return showSubmit();if(a==='result')return showFinish();if(a==='export')return exportKifu();
    if(a==='evalinfo')return toast('形勢條由子力、位置與限時搜尋估計，並非實際勝率。')}
  document.addEventListener('click',e=>{if(finale&&e.target.closest('#boardWrap')){if(performance.now()-finale.t0>350)finale.skip();return}if(senseN&&e.target.closest('#self')&&!e.target.closest('button')){showBubble(senseN);return}const pr=e.target.closest('[data-promo]');if(pr)return choosePromo(Number(pr.dataset.promo));const sq=e.target.closest('[data-sq]');if(sq)return onSquare(Number(sq.dataset.sq));
    const el=e.target.closest('[data-act]');if(el&&!el.disabled)action(el.dataset.act,el);else if(promoPick&&!e.target.closest('#promo')&&!e.target.closest('.board3d'))closePromo()});
  document.addEventListener('pointerdown',function first(e){document.removeEventListener('pointerdown',first);ac();if(musicWanted&&!musicOn&&!e.target?.closest?.('[data-act=music]')){musicOn=true;music();render()}});
  document.addEventListener('submit',e=>{if(e.target.id==='nameForm')submitRank(e)});
  document.addEventListener('keydown',e=>{if(!$('modal').hidden){if(e.key==='Escape'){e.preventDefault();closeModal()}if(e.key==='Tab'){const a=[...$('box').querySelectorAll('button:not(:disabled),a,input,textarea')];if(!a.length)return;const f=a[0],l=a.at(-1);if(e.shiftKey&&(document.activeElement===f||document.activeElement===$('box'))){e.preventDefault();l.focus()}else if(!e.shiftKey&&document.activeElement===l){e.preventDefault();f.focus()}}return}
    if(e.target.matches('input,textarea'))return;if(e.key==='Escape'){if(promoPick)return closePromo();selected=-1;render()}if(e.key.toLowerCase()==='h')hint();if(e.key.toLowerCase()==='u')undo();if(e.key.toLowerCase()==='f')action('flip')});
  addEventListener('resize',boardSize);addEventListener('pagehide',()=>{tick();saveGame()});document.addEventListener('visibilitychange',()=>{tick();saveGame();if(!document.hidden&&G?.pending&&$('modal').hidden){const f=G.pending;G.pending=null;f()}});setInterval(tick,1000);setInterval(saveGame,10000);
  /* 深色格的剪裁路徑 */
  (function darkSquares(){let d='';for(let r=0;r<8;r++)for(let c=0;c<8;c++)if((r+c)&1)d+=`M${c*100} ${r*100}h100v100h-100z`;$('darkPath')?.setAttribute('d',d)})();
  window.__chessTest={startOpening,openNext,OPENINGS,startMate,MATES,TACS,get G(){return G},get v3(){return v3},get is3d(){return is3d},C,pushMove,settle,newGame,undo,finish,resume,choosePromo,onSquare,OPT};
  state(C.start(),'game',{preview:true});render();showMenu();init3D();
})();

/* 預熱：頁面空閒時先載好橫幅、提示會用到的字（網路字型是分片下載的），第一次跳出「將軍」等大字時不會閃一下或卡一下 */
addEventListener('load',()=>(window.requestIdleCallback||(f=>setTimeout(f,800)))(()=>{try{for(const w of ['400','700'])document.fonts&&document.fonts.load(w+' 1em "Noto Serif TC"','一上下不並中以估位作你使保個先入再出切到力勝勢升原取可台名后含和單回在失始子字存實將尋對局已式強形後悔想成戰批找推提換援搜支敗新是時暫最會有朗本框條棋榜標模機檔次步死沒法無照率用由留當的皇盤目看示稍算綠練績繼續置習腦與裝製複計詞試認語課請譜讀變負走軍載輪輸退送途這逼適選還重開限際電非音').catch(()=>{})}catch(e){}},{timeout:4000}));
