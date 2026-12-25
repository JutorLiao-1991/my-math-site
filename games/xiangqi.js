/* 鳩特象棋：與將棋相同的模式、操作與榮譽榜規格；棋盤固定，不隨回合翻轉。 */
(function(){
  'use strict';
  const X=window.Xiangqi,D=window.XiangqiLessons,BANK=window.XiangqiPuzzles,TAC=window.XiangqiTactics||{cats:{},list:[]},MAT=window.XiangqiMates||{cats:{},list:[]},STUDY=[...(window.XiangqiStudies||[]),...TAC.list,...MAT.list],$=id=>document.getElementById(id);
  const LEVELS=['嬰兒鳩特','幼年鳩特','青年鳩特','成年鳩特','大師鳩特'];
  const LEVEL_INFO=['先看眼前的吃子，偶爾會漏看，適合第一次下棋。','會比較吃子得失，開始留意對手的回應，偶爾還是會失手亂走一步。','會往前推算幾步，留意車馬炮的配合，但偶爾會粗心只看眼前。','認真計算攻防與交換，不輕易白送棋子。','會參考開局棋譜，記住算過的局面，深入推算攻防。每步最多思考約 4.5 秒。'];
  const LS={get(k,d){try{const s=localStorage.getItem(k);return s==null?d:JSON.parse(s)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const prefs=LS.get('xq_prefs',{}),OPT={level:2,side:1,hc:'none',face:true,...prefs};
  let G=null,selected=-1,epoch=0,lastFocus=null,toastTimer,bannerTimer,rankLevel=2,rankTab='cloud',rankRequest=0;
  let muted=!!OPT.muted,musicOn=false,musicWanted=!!OPT.music,guides=!!OPT.guides,lastTick=performance.now();
  const jobs=new Set(),RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt=ms=>{const sec=Math.floor(ms/1000);return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')};
  const progs=k=>LS.get('xq_progress_'+k,{});
  function completed(k,id){const p=progs(k);p[id]=true;LS.set('xq_progress_'+k,p)}
  /* 進度一律綁「內容的固定編號」，不綁題目順序：之後換題庫、增減題目都不會讓已完成的紀錄歸零。 */
  const hid=str=>{let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0).toString(36)};
  const pid=(n,i)=>{const q=BANK[n]&&BANK[n][i];return q?'p'+hid(Array.from(q.b).join(','))+'_'+n:'r'+n+'-'+i};
  (function migrate(){try{
    const lp=LS.get('xq_progress_lessons',{});if(!lp._v){const ids=D.lessons.map(l=>l.id),old13=['board','rook','horse','elephant','advisor','king','cannon-capture','pawn','pawn-river','kings-face','check','capture','free'];
      const idxs=Object.keys(lp).filter(k=>/^\d+$/.test(k)).map(Number),is16=idxs.some(i=>i>=13),next={_v:1};
      for(const k of Object.keys(lp)){if(/^\d+$/.test(k)){const id=(is16?ids:old13)[Number(k)];if(id)next[id]=true}else if(k!=='_v')next[k]=lp[k]}
      LS.set('xq_progress_lessons',next)}
    const pp=LS.get('xq_progress_puzzles',{});if(!pp._v){const next={_v:1};for(const k of Object.keys(pp)){const m=/^r(\d+)-(\d+)$/.exec(k);if(m){const id=pid(Number(m[1]),Number(m[2]));if(id[0]==='p')next[id]=true}else if(k!=='_v')next[k]=pp[k]}
      LS.set('xq_progress_puzzles',next)}
  }catch(e){}})();
  function savePrefs(){LS.set('xq_prefs',{...OPT,muted,guides,music:musicWanted})}
  function toast(s){$('toast').textContent=s;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2600)}
  function banner(s,cls=''){const b=$('banner'),c=[...s];b.innerHTML=c.map(x=>'<span>'+x+'</span>').join('');b.className=(c.length>2?'four':'two')+(cls?' '+cls:'');const r=(use3D()?$('b3host'):$('board')).getBoundingClientRect();if(r&&Number.isFinite(r.left)&&r.width){b.style.left=(r.left+r.width/2)+'px';b.style.top=(r.top+r.height/2)+'px'}void b.offsetWidth;b.classList.add('show');clearTimeout(bannerTimer);bannerTimer=setTimeout(()=>$('banner').classList.remove('show'),1400)}
  const SND=window.XiangqiAudio||{sfx(){},music(){},unlock(){},tension(){}};
  function ac(){SND.unlock();if(VO)VO.load()}
  function sfx(type){if(!muted)SND.sfx(type)}
  /* 國語語音（跟著音效開關）：queue 為真時排在前一句後面，不打斷 */
  function say(t,o){o=o||{};if(muted||!window.speechSynthesis)return false;try{const u=new SpeechSynthesisUtterance(t);u.lang='zh-TW';u.rate=o.rate||1;u.pitch=o.pitch||1;const vs=speechSynthesis.getVoices(),v=vs.find(v=>/^zh[-_]TW/i.test(v.lang))||vs.find(v=>/^zh[-_](CN|Hans)/i.test(v.lang))||vs.find(v=>/^zh/i.test(v.lang)&&!/HK|yue/i.test(v.lang));if(v)u.voice=v;if(!o.queue)speechSynthesis.cancel();speechSynthesis.speak(u);return true}catch(e){return false}}
  /* 真人錄音：將軍、一切都結束了、紅方勝／黑方勝；沒載好就用裝置語音 */
  const VO=window.JutorVoice?JutorVoice(()=>SND.ctx&&SND.ctx(),{jiang:'voice/xq_jiangjun.m4a',end:'voice/xq_end.m4a',red:'voice/xq_red_win.m4a',black:'voice/xq_black_win.m4a'}):null;
  function speak(k,t,o){if(muted)return;if(VO&&VO.play(k,o))return;say(t,o)}
  addEventListener('load',()=>setTimeout(()=>{try{if(VO)VO.load()}catch(e){}},2500));
  const winSay=w=>speak(w>0?'red':'black',w>0?'紅方勝':'黑方勝',{queue:true});
  /* 語音是否已經唸完（錄音或裝置語音） */
  const voiceIdle=()=>muted||!((VO&&VO.busy())||(window.speechSynthesis&&speechSynthesis.speaking));
  /* ---------- 3D 棋盤（xiangqi3d.js）：效能夠的裝置預設開；太慢自動切回 2D；教學固定 2D ---------- */
  let v3=null,loading3d=false,DIM=LS.get('xq_dim',''),CAM=LS.get('xq_cam','oblique')==='top'?'top':'oblique',P3D=null;
  function capable3D(){if(RM)return false;try{if(!document.createElement('canvas').getContext('webgl2'))return false}catch(e){return false}
    const hc=navigator.hardwareConcurrency||4,dm=navigator.deviceMemory||8;if(hc<4||dm<4)return false;if(navigator.connection&&navigator.connection.saveData)return false;return true}
  const want3D=()=>DIM==='3d'||(!DIM&&capable3D());
  const get3D=()=>P3D||(P3D=import('./xiangqi3d.js').catch(e=>{P3D=null;throw e}));
  function use3D(){return !!v3&&!!G&&G.mode!=='lesson'}
  function pend3D(on){const b=$('boardWrap');if(!b)return;clearTimeout(pend3D.t);b.classList.toggle('pending3d',on);if(on)pend3D.t=setTimeout(()=>b.classList.remove('pending3d'),4000)}
  function load3D(auto){if(loading3d||v3)return;loading3d=true;if(!G||G.mode!=='lesson')pend3D(true);
    get3D().then(mod=>{loading3d=false;pend3D(false);if(v3)return;const host=$('b3host');host.hidden=false;
      v3=mod.create(host,{cam:CAM,lowPower:auto&&(navigator.hardwareConcurrency||8)<6,onPick:sq=>{if(sq>=0)onSquare(sq);else if(selected>=0){selected=-1;render()}},onTap:()=>sfx('tap')});
      if(G)render();else host.hidden=true;
      /* 開局後 3D 才載好：還沒走棋、輪到玩家時補上擺棋動畫 */
      if(G&&G.mode==='game'&&!G.preview&&!G.moves.length&&!G.over&&!G.thinking&&!G.arranging&&!RM&&(G.pvp||G.p.side===G.me)){const g=G;g.arranging=true;render();v3.arrange(()=>{if(G!==g||!g.arranging)return;g.arranging=false;render()})}
      if(auto)setTimeout(()=>{if(!v3)return;v3.perfTest(avg=>{if(!v3||document.hidden||DIM)return;if(avg>42){off3D();toast('3D 不太順，已切回 2D')}},45)},900)})
    .catch(()=>{loading3d=false;pend3D(false);if(!auto)toast('3D 載入失敗');if(G)render()})}
  function off3D(){if(v3){v3.destroy();v3=null}$('b3host').hidden=true;$('boardWrap').classList.remove('is3d');if(G&&G.arranging){G.arranging=false;render();settle()}else if(G)render()}
  function toggle3D(){if(loading3d)return;if(v3){off3D();DIM='2d'}else{DIM='3d';load3D(false)}LS.set('xq_dim',DIM);syncDim()}
  function syncDim(){const b=$('dim3');if(!b)return;const on=!!v3||loading3d;b.setAttribute('aria-pressed',String(on));b.classList.toggle('off',!on);b.setAttribute('aria-label','3D 棋盤'+(on?'已開啟':'已關閉'))}
  function draw3D(targets,checked,hint,fallen){syncDim();const on=use3D();$('boardWrap').classList.toggle('is3d',on);$('b3host').hidden=!on;if(!on)return;const last=G.moves.at(-1)?.m;
    v3.update({board:G.p.b,view:G.view,face:!!(G.pvp&&G.face),selected,targets:[...targets],last:last!==undefined?[X.from(last),X.to(last)]:null,checked,goal:hint?[X.from(hint),X.to(hint)]:G.mode==='lesson'?[]:[],fallen,cam:CAM});
    document.querySelectorAll('#b3host .camseg button').forEach(b=>b.classList.toggle('on',b.dataset.v===CAM))}
  try{if(want3D()){get3D();load3D(!DIM)}}catch(e){}
  function music(){SND.music(musicOn)}
  function cancelJobs(){epoch++;for(const j of jobs){j.cancel()}jobs.clear();if(G){G.thinking=false;G.pending=null}}
  /* 斷網保護：引擎原始碼在連線時先讀進記憶體，之後用 Blob 開背景執行緒，不必再下載；若背景執行緒仍開不起來，改在主執行緒算（限時），絕不退回「第一個合法步」。 */
  let ENGINE_URL='xiangqi_engine.js';
  try{fetch('xiangqi_engine.js',{cache:'force-cache'}).then(r=>r.ok?r.text():Promise.reject()).then(t=>{ENGINE_URL=URL.createObjectURL(new Blob([t],{type:'text/javascript'}))}).catch(()=>{})}catch(e){}
  function ask(pos,opt){return new Promise(resolve=>{let done=false,worker,timer;const finish=r=>{if(done)return;done=true;clearTimeout(timer);worker?.terminate();jobs.delete(job);resolve(r)};const job={cancel:()=>finish(null)};jobs.add(job);
    const snap=X.clone(pos),local=()=>{if(done)return;worker?.terminate();worker=null;clearTimeout(timer);setTimeout(()=>{if(!done)try{finish(X.think(snap,{...opt,time:Math.min(opt.time||1200,opt.scan?300:1200)}))}catch(err){finish(null)}},20)};
    try{worker=new Worker(ENGINE_URL);worker.onmessage=e=>e.data.error?local():finish(e.data);worker.onerror=e=>{e?.preventDefault?.();local()};worker.postMessage({id:epoch,pos:{b:Array.from(pos.b),side:pos.side,quiet:pos.quiet},opt});timer=setTimeout(local,(opt.time||4500)+1800)}
    catch(e){local()}
  })}
  const paused=()=>$('modal').hidden===false||document.hidden;
  function hideModal(){$('modal').hidden=true;$('app').inert=false}
  /* emoji 互動（emoji_reactions.js）：真人座位才有按鈕；教學、殘局等模式不顯示 */
  const emo=window.JutorEmoji?JutorEmoji.create({muted:()=>muted,audio:()=>SND.ctx&&SND.ctx()}):null;
  function syncEmoji(name){if(emo)emo.setPlayers(G.mode!=='game'||G.preview?[]:[['opponent',-G.view],['self',G.view]].map(([id,s])=>({id:s===1?'red':'black',name:name(s),anchor:$(id),tip:$(id).querySelector('.player-mark'),canSend:G.pvp||s===G.me})))}
  function modal(html){emo?.close();lastFocus=document.activeElement;tick();$('box').innerHTML=html;$('modal').hidden=false;$('app').inert=true;$('box').focus();lastTick=performance.now()}
  function closeModal(){if(G?.preview)return showMenu();tick();hideModal();lastTick=performance.now();if(lastFocus?.isConnected)lastFocus.focus();if(G?.pending){const fn=G.pending;G.pending=null;fn()}else if(G?.mode==='game'&&!G.over&&!G.thinking)settle()}
  function tick(){const now=performance.now();if(G?.mode==='game'&&!G.preview&&!G.over&&!G.arranging&&!paused())G.elapsed+=Math.min(now-lastTick,1500);lastTick=now;if(G)$('clock').textContent=fmt(G.elapsed||0)}
  function state(pos,mode='game',extra={}){cancelJobs();emo?.clear();clearAnim();SND.tension(false);document.querySelectorAll?.('.petal').forEach(e=>e.remove());G={p:X.clone(pos),initial:X.clone(pos),mode,moves:[],history:[{key:X.key(pos)}],elapsed:0,me:1,pvp:false,view:1,level:OPT.level,hc:'none',over:false,thinking:false,hinted:false,undid:false,...extra};selected=-1;lastTick=performance.now();$('tipBox').hidden=true;return G}
  function fx(cls,x,y,life,setup){const e=document.createElement('i');e.className=cls;e.style.left=x+'%';e.style.top=y+'%';if(setup)setup(e);$('effects').appendChild(e);setTimeout(()=>e.remove(),life||600);return e}
  const animWait=()=>G&&G.anim?Math.max(0,G.anim.end-performance.now()):0;
  function later(fn,ms=0){const g=G;setTimeout(()=>{if(G===g)fn()},animWait()+ms)}
  function clearAnim(){if(finale)finale.kill();if(v3)v3.clear();if(G)G.anim=null;const fx=$('effects');if(fx&&fx.querySelectorAll)fx.querySelectorAll('.flyer:not(.leaving)').forEach(e=>e.remove())}
  function revealAnim(g,tok){if(g.anim!==tok)return;if(g.anim&&g.anim.to!=null){const el=$('points').querySelector(`[data-sq="${g.anim.to}"] .piece`);if(el)el.classList.remove('hold')}if(G===g){g.anim=null;render()}}
  function flyer(x,y,v,z){const e=document.createElement('div');e.className='flyer';e.style.left=x+'%';e.style.top=y+'%';e.style.zIndex=z;e.innerHTML=`<span class="piece ${v>0?'red':'black'}${G.pvp&&G.face&&v<0?' upside':''}">${X.names(v)}</span>`;$('effects').appendChild(e);return e}
  /* 走子動畫：棋子離開桌面→移動→落下。吃子時先飛到被吃子正上方，再壓下去相撞，被吃子接著被推出場外。
     炮吃子要「翻山」：拋物線飛得特別高，越過炮架。 */
  function planMove(f,t,v,cap){const rect=$('board').getBoundingClientRect();if(RM||!rect||!rect.width||!$('effects').animate)return null;const view=G.view,P=sq=>{const s=view===1?sq:89-sq;return {x:(s%9+.5)/9*100,y:((s/9|0)+.5)/10*100}},A=P(f),B=P(t);
    const sqW=rect.width/9,dx=(A.x-B.x)/100*rect.width,dy=(A.y-B.y)/100*rect.height,dist=Math.hypot(dx,dy),cannon=!!cap&&Math.abs(v)===X.C;
    const lift=cap?150:100,travel=Math.round(Math.min(cap?440:360,(cap?210:160)+dist*.42))+(cannon?160:0),hover=cap?90:0,drop=cap?110:90,total=lift+travel+hover+drop;
    return {sqW,dx,dy,cannon,lift,travel,hover,total}}
  function animateMove(f,t,v,cap,check,mate,fin){
    const g=G,tok0=g.anim,view=g.view,rect=$('board').getBoundingClientRect(),P=sq=>{const s=view===1?sq:89-sq;return {x:(s%9+.5)/9*100,y:((s/9|0)+.5)/10*100}},A=P(f),B=P(t);
    const impact=()=>{if(G!==g||(g.anim&&g.anim!==tok0))return;SND.tension(check&&!mate);sfx(cap?'capture':'move');if(check)setTimeout(()=>sfx('check'),cap?90:50);if(!RM)fx('ripple',B.x,B.y,520);if(mate)banner('將死','mate');else if(fin)banner('困斃','mate');else if(check){banner('將軍');speak('jiang','將軍')}
      if(fin){const w=g.p.side*-1;speak('end','一切都結束了',{rate:.8,pitch:.7});setTimeout(()=>{if(G===g)winSay(w)},1900)}};
    if(fin&&g.anim&&(g.anim.plan||g.anim.d3))return mateFinale(g,f,t,v,cap,mate);
    if(g.anim&&g.anim.d3&&v3){const tok=g.anim,dur=v3.move(f,t,v,cap);tok.end=performance.now()+dur;if(cap)sfx('lift');setTimeout(()=>{impact();revealAnim(g,tok)},dur);return}
    if(!g.anim||!g.anim.plan){g.anim=null;return impact()}
    const {sqW,dx,dy,cannon,lift,travel,hover,total}=g.anim.plan,tok=g.anim;
    const L=sqW*(cap?.48:.2),sh=h=>`drop-shadow(0 ${(4+h*.55).toFixed(1)}px ${(3+h*.5).toFixed(1)}px rgba(20,10,2,${(.5-h/sqW*.18).toFixed(2)}))`;
    const fl=flyer(B.x,B.y,v,12),k=[{offset:0,transform:`translate(${dx}px,${dy}px) scale(1)`,filter:sh(0)},{offset:lift/total,transform:`translate(${dx}px,${dy-L}px) scale(${cap?1.2:1.1})`,filter:sh(L),easing:cap?'cubic-bezier(.45,0,.4,1)':'ease-in-out'}];
    if(cannon){const H=L+sqW*1.55;k.push({offset:(lift+travel*.5)/total,transform:`translate(${dx/2}px,${dy/2-H}px) scale(1.5)`,filter:sh(H),easing:'cubic-bezier(.3,0,.6,1)'})}
    k.push({offset:(lift+travel)/total,transform:`translate(0px,${-L}px) scale(${cap?1.2:1.1})`,filter:sh(L),easing:'ease-out'});
    if(cap)k.push({offset:(lift+travel+hover)/total,transform:`translate(0px,${-L*1.28}px) scale(1.24)`,filter:sh(L*1.28),easing:'cubic-bezier(.6,0,.9,.6)'});
    k.push({offset:1,transform:'translate(0px,0px) scale(1)',filter:sh(0)});
    fl.animate(k,{duration:total,fill:'forwards'});
    if(cap){sfx('lift');const cg=flyer(B.x,B.y,cap,11),up=cap*view<0,gx=rect.width*(1-B.x/100)+sqW*.9,gy=up?-(rect.height*B.y/100)-sqW*.6:rect.height*(1-B.y/100)+sqW*.6;
      cg.animate([{transform:'none'},{offset:.25,transform:'translateY(4%) scale(1.04,.9)'},{offset:.6,transform:'translateX(-3%) rotate(-4deg)'},{transform:'none'}],{duration:170,delay:total-10});
      cg.animate([{transform:'translate(0,0) rotate(0)',opacity:1},{offset:.45,transform:`translate(${gx*.35}px,${gy*.15}px) rotate(${cap>0?-25:25}deg)`,opacity:1},{transform:`translate(${gx}px,${gy}px) rotate(${cap>0?-80:80}deg) scale(.55)`,opacity:0}],{duration:560,delay:total+150,easing:'cubic-bezier(.4,0,.7,1)',fill:'forwards'});
      setTimeout(()=>{if(G!==g)return;sfx('slide');for(let i=0;i<9;i++){const ang=Math.random()*Math.PI*2,r=rect.width*(.05+Math.random()*.07);fx('ink'+(cap>0?'':' dark'),B.x,B.y,700,e=>{e.style.setProperty('--dx',Math.cos(ang)*r+'px');e.style.setProperty('--dy',Math.sin(ang)*r+'px');e.style.width=(1.4+Math.random()*2.2)+'%'})}},total+60);
      cg.classList.add('leaving');setTimeout(()=>cg.remove(),total+760)}
    setTimeout(()=>{impact();revealAnim(g,tok);fl.remove()},total)}
  /* 終局演出（將死／困斃）：最後一子緩緩升高放大（一邊移到目標上方），到頂停一瞬再重重砸下；
     落下瞬間棋盤上下猛震、全盤棋子原地彈跳；輸方將／帥被震得比別人高三倍，空中不停翻面，最後背面「敗」朝上落下。點棋盤可略過。 */
  const FIN={RISE:1750,FALL:190,FLY:1150};FIN.HIT=FIN.RISE+FIN.FALL;FIN.END=FIN.HIT+1750;
  let finale=null;
  function mateFinale(g,f,t,v,cap,mate){
    const tok=g.anim,d3=!!(tok&&tok.d3&&v3),view=g.view,n=g.moves.length,winner=-g.p.side,kSq=X.king(g.p,g.p.side),timers=[],els=[],anims=[];
    const later2=(fn,ms)=>timers.push(setTimeout(()=>{if(G===g&&finale===me)fn()},ms));
    const slam=()=>{if(me.hit)return;me.hit=true;SND.tension(false);sfx('slam');banner(mate?'將死':'困斃','mate')};
    if(cap)sfx('lift');
    speak('end','一切都結束了',{rate:.8,pitch:.7});
    const me={g,hit:false,t0:performance.now(),kill(){timers.forEach(clearTimeout);anims.forEach(a=>{try{a.cancel()}catch(e){}});els.forEach(e=>e.remove());$('points').classList.remove('quake');if(d3&&v3)v3.finaleSkip();if(finale===me)finale=null},
      skip(){if(!me.hit){me.hit=true;sfx('slam');banner(mate?'將死':'困斃','mate')}me.kill();done()}};
    finale=me;
    function done(){if(G!==g)return;if(g.mode!=='game'){const w2=()=>{if(G!==g)return;if(!voiceIdle())return setTimeout(w2,120);setTimeout(()=>{if(G===g)winSay(winner)},2000)};w2()}g.fallen={sq:kSq,n};if(g.anim===tok){g.anim.end=performance.now();revealAnim(g,tok)}else render()}
    later2(()=>{me.kill();done()},FIN.END);
    if(d3){/* 3D：畫面交給 xiangqi3d.js，這裡只負責聲音與字幕的時間點 */
      v3.finale({f,t,v,cap,king:kSq});const d=Math.hypot(kSq%9-t%9,(kSq/9|0)-(t/9|0));
      later2(slam,FIN.HIT);later2(()=>sfx('move'),FIN.HIT+d*28+FIN.FLY*.82);return}
    /* 2D：最後一子緩緩升高放大（一邊移到目標上方），到頂停一瞬再重重砸下 */
    const board=$('board'),rect=board.getBoundingClientRect(),W=rect.width,H=rect.height,sqW=W/9,P=sq=>{const s=view===1?sq:89-sq;return {x:(s%9+.5)/9*100,y:((s/9|0)+.5)/10*100}},A=P(f),B=P(t);
    const dx=(A.x-B.x)/100*W,dy=(A.y-B.y)/100*H,by=B.y/100*H,rise=Math.min(sqW*1.6,by-sqW*.15);
    const sh=h=>`drop-shadow(0 ${(4+h*.6).toFixed(1)}px ${(3+h*.55).toFixed(1)}px rgba(20,10,2,${Math.max(.18,.5-h/sqW*.12).toFixed(2)}))`;
    const fl=flyer(B.x,B.y,v,14);els.push(fl);
    const K=[{offset:0,transform:`translate(${dx}px,${dy}px) scale(1)`,filter:sh(0)}];
    for(let i=1;i<=12;i++){const q=i/12,e=q<.85?(1-Math.cos(Math.PI*Math.min(1,q/.85)))/2:1,hov=q<.85?0:sqW*.05*Math.sin((q-.85)/.15*Math.PI);const hh=rise*e+hov;
      K.push({offset:q*FIN.RISE/FIN.HIT,transform:`translate(${dx*(1-e)}px,${dy*(1-e)-hh}px) scale(${1+.95*e}) rotate(${(v>0?-6:6)*e}deg)`,filter:sh(hh*1.6),easing:'linear'})}
    K.push({offset:1,transform:'translate(0px,0px) scale(1) rotate(0deg)',filter:sh(0)});
    K[K.length-2].easing='cubic-bezier(.7,0,1,.5)';
    anims.push(fl.animate(K,{duration:FIN.HIT,fill:'forwards'}));
    later2(()=>{slam();
      /* 被吃的子被砸飛 */
      if(cap){const cg=flyer(B.x,B.y,cap,11),up=cap*view<0,gx=W*(1-B.x/100)+sqW*.9,gy=up?-(H*B.y/100)-sqW*.6:H*(1-B.y/100)+sqW*.6;els.push(cg);
        anims.push(cg.animate([{transform:'translate(0,0) rotate(0)',opacity:1},{offset:.4,transform:`translate(${gx*.3}px,${gy*.12-sqW*.8}px) rotate(${cap>0?-40:40}deg)`,opacity:1},{transform:`translate(${gx}px,${gy}px) rotate(${cap>0?-120:120}deg) scale(.55)`,opacity:0}],{duration:700,easing:'cubic-bezier(.3,0,.7,1)',fill:'forwards'}))}
      /* 衝擊波、墨點 */
      fx('ripple big',B.x,B.y,800);for(let i=0;i<16;i++){const ang=Math.random()*Math.PI*2,r=W*(.06+Math.random()*.12);fx('ink'+(v>0?'':' dark'),B.x,B.y,900,e=>{e.style.setProperty('--dx',Math.cos(ang)*r+'px');e.style.setProperty('--dy',Math.sin(ang)*r+'px');e.style.width=(1.6+Math.random()*2.6)+'%'})}
      /* 棋盤上下猛震 */
      anims.push(board.animate([0,11,-9,7,-5,3,-2,0].map(y=>({transform:`translateY(${y}px)`})),{duration:520,easing:'ease-out'}));
      /* 全盤棋子換成替身原地彈跳（render 重畫也不會打斷） */
      const pts=$('points');pts.classList.add('quake');
      for(const el of pts.querySelectorAll('.point')){const sq=+el.dataset.sq,pc=el.querySelector('.piece');if(!pc||sq===t)continue;const Q=P(sq),d=Math.hypot((Q.x-B.x)/100*9,(Q.y-B.y)/100*10),c=document.createElement('div');c.className='flyer';c.style.left=Q.x+'%';c.style.top=Q.y+'%';c.style.zIndex=sq===kSq?13:10;
        const pc2=pc.cloneNode(true);pc2.classList.remove('hold');els.push(c);$('effects').appendChild(c);
        if(sq===kSq){/* 輸方將帥：飛三倍高、翻兩圈半，背面「敗」朝上 */
          const flip=document.createElement('div');flip.className='flip';const back=pc2.cloneNode(true);back.classList.add('back');back.textContent='敗';flip.append(pc2,back);c.classList.add('kingfly');c.appendChild(flip);
          const hk=3*sqW*(.5-.03*Math.min(d,9)),toC=(50-Q.y)/100*H*.22,frames=[],fs=[];
          for(let i=0;i<=36;i++){const u=i/36,uu=Math.min(1,u/.82),y=u<.82?hk*Math.sin(Math.PI*uu):hk*.09*Math.abs(Math.sin((u-.82)/.18*Math.PI*2))*(1-u)/.18,spin=1-Math.pow(1-uu,2),arc=Math.sin(Math.PI*uu);
            frames.push({offset:u,transform:`translate(0px,${toC*arc-y}px) scale(${1+.35*y/hk})`,filter:sh(y)});fs.push({offset:u,transform:`rotateY(${900*spin}deg) rotateZ(${(winner>0?1:-1)*40*Math.sin(spin*Math.PI)}deg)`})}
          const delay=d*28;anims.push(c.animate(frames,{duration:FIN.FLY,delay,fill:'forwards'}),flip.animate(fs,{duration:FIN.FLY,delay,fill:'forwards'}));
          later2(()=>sfx('move'),delay+FIN.FLY*.82)}
        else{c.appendChild(pc2);const h=sqW*(.5-.03*Math.min(d,9)),fr=[];for(let i=0;i<=24;i++){const u=i/24,lt=u*900,y=Math.abs(Math.sin(lt/900*Math.PI*4.2))*h*Math.exp(-lt/230);fr.push({offset:u,transform:`translateY(${-y}px) scale(${1+.12*y/sqW}) rotate(${Math.sin(lt*.05+sq)*4*Math.exp(-lt/250)}deg)`,filter:sh(y)})}
          anims.push(c.animate(fr,{duration:900,delay:d*28,fill:'forwards'}))}}},FIN.HIT)}
  function pushMove(m,animate=true){const p=G.p,f=X.from(m),t=X.to(m),v=p.b[f],txt=X.notation(p,m),mover=p.side,rec=X.make(p,m),check=X.inCheck(p),fin=!X.legal(p).length,mate=check&&fin;
    clearAnim();G.moves.push({m,txt,mover,cap:rec.cap,check});G.history.push({key:X.key(p),mover,check});selected=-1;G.newCap=!!rec.cap&&animate;G.tip=null;$('tipBox').hidden=true;
    const d3=animate&&use3D()&&!RM,plan=animate&&!d3?planMove(f,t,v,rec.cap):null;G.anim=d3?{to:t,end:performance.now()+(fin?FIN.END:2000),d3:true}:plan?{to:t,end:performance.now()+(fin?FIN.END:plan.total),plan}:null;render();
    if(animate)animateMove(f,t,v,rec.cap,check,mate,fin);else SND.tension(check&&!mate);
    saveGame();return {v,cap:rec.cap,check};
  }
  function rebuild(n){const old=G.moves.slice(0,n);G.p=X.clone(G.initial);G.moves=[];G.history=[{key:X.key(G.p)}];for(const h of old){const mover=G.p.side,txt=X.notation(G.p,h.m),rec=X.make(G.p,h.m),check=X.inCheck(G.p);G.moves.push({m:h.m,txt,mover,cap:rec.cap,check});G.history.push({key:X.key(G.p),mover,check})}G.over=false;G.result=null;selected=-1;G.tip=null}
  function newGame(pvp=false,free=false){saveGame();const me=free?1:OPT.side===0?(Math.random()<.5?1:-1):OPT.side,p=X.start();const hc=pvp||free?'none':OPT.hc;
    if(hc==='horse')p.b[me===1?1:88]=0;if(hc==='rook')p.b[me===1?0:89]=0;if(hc==='two'){p.b[me===1?0:89]=0;p.b[me===1?8:81]=0}
    state(p,'game',{pvp,me:pvp?1:me,view:pvp?1:me,level:free?0:OPT.level,hc,lessonFree:free,face:OPT.face});hideModal();render();saveGame();
    if(use3D()&&!RM){const g=G;g.arranging=true;render();v3.arrange(()=>{if(G!==g||!g.arranging)return;g.arranging=false;render();settle()})}else settle()}
  function bookCandidates(){const m=G.moves.map(h=>h.m);return D.openings.filter(o=>o.moves.length>m.length&&m.every((v,i)=>o.moves[i]===v)).map(o=>o.moves[m.length])}
  async function aiTurn(){if(!G||G.over||G.thinking||paused())return;const g=G,e=epoch,k=X.key(g.p);g.thinking=true;render();const lapse=g.level===2&&(Math.floor(g.moves.length/2)+1)%15===0;/* 青年鳩特：每走 15 步，會有一步只算眼前（粗心） */const result=await ask(g.p,{level:g.level,book:g.level===4?bookCandidates():[],lapse});
    if(G!==g||epoch!==e||X.key(g.p)!==k)return;const apply=()=>{if(G!==g)return;const w=animWait();if(w>0)return setTimeout(apply,w+120);g.thinking=false;const legal=X.legal(g.p);if(!legal.length)return settle();const m=result&&legal.includes(result.m)?result.m:legal[0];pushMove(m);settle()};if(paused())g.pending=apply;else apply()}
  async function requestEval(){if(!G||G.mode!=='game'||G.over||G.thinking)return;const g=G,e=epoch,k=X.key(g.p),side=g.p.side;const r=await ask(g.p,{level:3,time:180,depth:3});if(r&&G===g&&epoch===e&&X.key(g.p)===k){g.eval=r.score*side;renderEval()}}
  /* ---------- 新手鼓勵：嬰兒、幼年、青年鳩特對局時，輪到玩家且有「連將殺」（每步都將軍）就從玩家這側冒出對話框，只說幾步殺，不說怎麼走 ---------- */
  let senseTok=0,senseKey='',senseN=0,senseT=0;
  function bubbleEl(){let b=$('mateBubble');if(!b){b=document.createElement('div');b.id='mateBubble';b.className='mate-bubble';b.setAttribute('role','status');b.hidden=true;$('self').appendChild(b)}return b}
  function hideBubble(){clearTimeout(senseT);const b=$('mateBubble');if(!b||b.hidden)return;b.classList.add('out');senseT=setTimeout(()=>{b.hidden=true;b.classList.remove('out')},300)}
  function showBubble(n){const b=bubbleEl();clearTimeout(senseT);b.classList.remove('out');b.innerHTML=`看來我可以 <b>${n}</b> 步殺……`;b.hidden=false;b.style.animation='none';void b.offsetWidth;b.style.animation='';senseT=setTimeout(hideBubble,6500)}
  function mateSense(){senseTok++;senseN=0;hideBubble();const g=G;if(!g||g.mode!=='game'||g.pvp||g.over||g.level>2||g.p.side!==g.me)return;const tok=senseTok,k=X.key(g.p);
    ask(g.p,{scan:5,time:1500}).then(r=>{if(tok!==senseTok||G!==g||g.over||X.key(g.p)!==k||!r||!r.mate)return;senseKey=k;senseN=r.mate;setTimeout(()=>{if(tok===senseTok&&G===g&&!g.over&&X.key(g.p)===k)showBubble(r.mate)},250)})}
  function settle(){if(!G||G.preview||G.mode!=='game'||G.over)return;const r=X.status(G.p,G.history);if(r.over)return finish(r.winner,r.reason);render();mateSense();if(!G.pvp&&G.p.side!==G.me){if(!paused())aiTurn()}else requestEval()}
  function renderEval(){const v=G?.eval??0,percent=100/(1+Math.exp(-v/650));$('evalFill').style.width=percent+'%';$('evalText').textContent=Math.abs(v)<100?'均勢':Math.abs(v)>X.MATE-1000?(v>0?'紅方勝勢':'黑方勝勢'):(v>0?'紅方稍優':'黑方稍優');$('evaluation').hidden=G?.mode!=='game'}
  function boardSize(){const w=innerWidth,land=w>760&&innerWidth>innerHeight,head=document.querySelector('header').getBoundingClientRect().height;const extra=['opponent','self','evaluation','filesTop','files'].reduce((a,id)=>a+($(id)?.getBoundingClientRect().height||0),0)+(innerHeight<=650?30:62);let b=land?Math.min((innerHeight-head-extra)*.9,w-400,640):Math.min(w-24,520);b=Math.max(180,b);document.documentElement.style.setProperty('--board',Math.floor(b)+'px')}
  function render(){if(!G)return;if(senseN&&(G.mode!=='game'||G.over||X.key(G.p)!==senseKey)){senseN=0;senseTok++;hideBubble()}const p=G.p,ms=X.legal(p),selectedMoves=selected>=0?ms.filter(m=>X.from(m)===selected):[],targets=new Set(selectedMoves.map(X.to)),checked=X.inCheck(p)?X.king(p,p.side):-1,last=G.moves.at(-1)?.m,can=canPlay(),hint=G.tip;
    const fallen=G.fallen&&G.fallen.n===G.moves.length&&Math.abs(p.b[G.fallen.sq])===X.K?G.fallen.sq:-1;let html='';for(let v=0;v<90;v++){const sq=G.view===1?v:89-v,c=p.b[sq],classes=['point'];if(last!==undefined&&(sq===X.from(last)||sq===X.to(last)))classes.push('last');if(selected===sq)classes.push('selected');if(targets.has(sq))classes.push(c?'capture':'target');if(checked===sq&&fallen!==sq)classes.push('checked');if(hint&&(sq===X.from(hint)||sq===X.to(hint)))classes.push('goal');
      if(G.mode==='lesson'&&!G.lessonDone&&(sq===X.from(D.lessons[G.li].move)||sq===X.to(D.lessons[G.li].move)))classes.push('goal');
      const side=c>0?'紅方':'黑方',label=c?side+X.names(c):'空位';
      html+=`<button class="${classes.join(' ')}" data-sq="${sq}" style="left:${(v%9+.5)/9*100}%;top:${((v/9|0)+.5)/10*100}%" aria-label="${label}，第 ${sq%9+1} 路第 ${(sq/9|0)+1} 線" ${!can?'aria-disabled="true"':''}>${c?`<span class="piece ${c>0?'red':'black'}${G.pvp&&G.face&&c<0?' upside':''}${G.anim&&G.anim.to===sq?' hold':''}${fallen===sq?' fallen':''}">${fallen===sq?'敗':X.names(c)}</span>`:''}</button>`}
    $('points').innerHTML=html;const cn=['九','八','七','六','五','四','三','二','一'],an=['1','2','3','4','5','6','7','8','9'];$('files').innerHTML=(G.view===1?cn:an).map(t=>'<span>'+t+'</span>').join('');$('filesTop').innerHTML=(G.view===1?an:cn).map(t=>'<span>'+t+'</span>').join('');
    const top=-G.view,bottom=G.view,name=s=>G.mode!=='game'?(s===1?'你・紅方':'黑方'):G.pvp?(s===1?'紅方':'黑方'):s===G.me?'你':LEVELS[G.level];
    $('opponentName').textContent=name(top);$('selfName').textContent=name(bottom);$('opponentSide').textContent=(top===1?'紅方・先手':'黑方・後手');$('selfSide').textContent=(bottom===1?'紅方・先手':'黑方・後手');
    const aiSide=G.mode==='game'&&!G.pvp?-G.me:0;for(const [id,s] of [['opponent',top],['self',bottom]]){const m=$(id).querySelector('.player-mark');if(m){m.className='player-mark '+(s===1?'red':'black');m.textContent=s===1?'帥':'將'}$(id).classList.toggle('active',p.side===s&&!G.over);$(id).classList.toggle('thinking',!!G.thinking&&s===aiSide)}
    const lastCap=G.moves.at(-1)?.cap||0,captured=s=>{const list=G.moves.filter(h=>h.cap*s>0).map(h=>h.cap).sort((a,b)=>Math.abs(b)-Math.abs(a)||0);return list.map((c,i)=>`<span class="mini ${c>0?'red':'black'}${lastCap*s>0&&i===list.indexOf(lastCap)&&G.newCap?' new" style="animation-delay:'+Math.round(animWait()+650)+'ms':''}">${X.names(c)}</span>`).join('')};
    $('takenTop').innerHTML=captured(top);$('takenBottom').innerHTML=captured(bottom);G.newCap=false;const turnTxt=s=>p.side!==s||G.over?'':G.thinking&&s===aiSide?'思考中':'行棋中';$('topTurn').textContent=turnTxt(top);$('bottomTurn').textContent=turnTxt(bottom);
    const guideTexts={1:'帥／將：九宮內直走一格，不能走進攻擊線，也不能與對方主帥照面。',2:'仕／士：九宮內斜走一格。',3:'相／象：走田字，象眼不能有棋子，不能過河。',4:'傌／馬：走日字，先看直走一格的馬腿有沒有被擋住。',5:'俥／車：橫直不限格，中間不能跳過棋子。',6:'炮／包：移動像車，吃子必須恰好隔一顆炮架。',7:'兵／卒：向前一格，過河後可左右走，不能後退。'};let mg=$('moveGuide');if(!mg){mg=document.createElement('p');mg.id='moveGuide';mg.className='move-guide';$('status').after(mg)}mg.hidden=!guides||selected<0;mg.textContent=selected>=0?guideTexts[Math.abs(p.b[selected])]||'':'';
    const tag={game:G.pvp?'雙人對戰':'對戰鳩特',lesson:'新手教學',puzzle:G.n+' 手殺',study:'戰術學習',tactic:'戰術學習'}[G.mode];$('modeTag').textContent=tag;$('modeLabel').textContent=G.mode==='game'?(G.pvp?'同機雙人・盤面固定':LEVELS[G.level]):G.mode==='study'?STUDY[G.si].t:tag;
    $('status').textContent=G.arranging?'擺棋中…（點棋盤可略過）':G.over?G.result?.reason||'挑戰完成':G.thinking?(G.mode==='game'?'鳩特思考中…':'正在推算…'):G.busy?'看看黑方怎麼應對…':G.mode==='lesson'&&G.lessonDone?'這一步，學會了！':G.mode==='study'?(G.sdone?'這一課，學會了！':G.swait?'輪到你走':'跟著示範看'):(p.side===1?'紅方':'黑方')+(checked>=0?'被將軍，請解將':'行棋');
    $('kifu').innerHTML=G.moves.map((h,i)=>`<li class="${h.mover>0?'r':'b'}"><span class="num">${h.mover>0||!i?Math.floor(i/2)+1+'.':''}</span>${h.txt}${h.check?'<span class="check-tag">將</span>':''}</li>`).join('');const k=$('kifu');k.scrollTop=k.scrollHeight;
    const ib=(id,icon,label,on,state)=>{$(id).innerHTML=`<svg class="ic"><use href="#${icon}"/></svg><span class="lbl">${label}</span>`;$(id).setAttribute('aria-pressed',String(on));$(id).setAttribute('aria-label',label+state);$(id).classList.toggle('off',!on)};
    ib('guides','i-guide','走法',guides,guides?'提示開啟':'提示關閉');ib('sound',muted?'i-mute':'i-sound','音效',!muted,muted?'已關閉':'已開啟');ib('music',musicOn?'i-music':'i-music-off','配樂',musicOn,musicOn?'已開啟':'已關閉');
    $('hintBtn').disabled=G.over||G.thinking||G.busy||G.mode==='lesson'||G.mode==='study'&&!G.swait;$('undoBtn').disabled=!G.moves.length||G.over||G.thinking||G.busy||G.mode!=='game';$('resignBtn').hidden=G.mode!=='game';const gt=document.querySelector('.game-tools');if(gt)gt.hidden=G.mode==='study';$('resignBtn').disabled=G.over||G.thinking;$('exportBtn').disabled=!G.moves.length;
    const rec=LS.get('xq_record',{}),r=rec[G.level]||{w:0,l:0,d:0};$('battleRecord').textContent=G.mode==='game'&&!G.pvp?`對${LEVELS[G.level]}：${r.w} 勝 ${r.l} 敗 ${r.d} 和`:'每一手，都是下一步的伏筆。';renderStudy();renderEval();$('clock').textContent=fmt(G.elapsed||0);syncEmoji(name);boardSize();draw3D(targets,checked,hint,fallen);
  }
  function canPlay(){return G&&!G.preview&&!G.over&&!G.thinking&&!G.busy&&!G.arranging&&!(G.anim&&performance.now()<G.anim.end)&&(G.mode==='game'?(G.pvp||G.p.side===G.me):G.mode==='lesson'?!G.lessonDone:G.mode==='study'?G.swait&&G.p.side===1:G.p.side===1)}
  function onSquare(sq){if(!canPlay()||!$('modal').hidden)return;const p=G.p,c=p.b[sq];if(c*p.side>0){const keep=G.tip&&X.from(G.tip)===sq;selected=selected===sq&&!keep?-1:sq;if(!keep)G.tip=null;sfx('tap');return render()}
    if(selected<0)return;const m=X.legal(p).find(m=>X.from(m)===selected&&X.to(m)===sq);if(!m){sfx('wrong');return toast(X.inCheck(p)?'這一步無法解將，請換個走法。':'這一步不合法，留意馬腿、炮架與將帥照面。')}
    if(G.mode==='lesson')return lessonMove(m);if(G.mode==='study')return studyMove(m);if(G.mode==='puzzle'||G.mode==='tactic')return puzzleMove(m);cancelJobs();pushMove(m);settle()}
  function saveGame(){if(!G||G.preview||G.mode!=='game'||G.over)return;LS.set('xq_save',{v:1,level:G.level,me:G.me,pvp:G.pvp,view:G.view,face:G.face,hc:G.hc,initial:{b:Array.from(G.initial.b),side:G.initial.side,quiet:0},moves:G.moves.map(h=>h.m),elapsed:G.elapsed,hinted:G.hinted,undid:G.undid,lessonFree:G.lessonFree})}
  function resume(){if(G?.mode==='game'&&!G.preview&&!G.over){render();return closeModal()}const s=LS.get('xq_save',null);if(!s||s.v!==1)return toast('沒有可以繼續的對局。');
    try{if(!Array.isArray(s.initial?.b)||s.initial.b.length!==90||!s.initial.b.every(v=>Number.isInteger(v)&&Math.abs(v)<=7)||![1,-1].includes(s.me)||!Number.isInteger(s.level)||s.level<0||s.level>4||!Array.isArray(s.moves)||s.moves.length>3000)throw Error();
      const pos={b:Int8Array.from(s.initial.b),side:s.initial.side,quiet:0};if(X.king(pos,1)<0||X.king(pos,-1)<0)throw Error();state(pos,'game',{level:s.level,me:s.me,pvp:!!s.pvp,view:s.me,face:!!s.face,hc:s.hc,elapsed:Math.max(0,Number(s.elapsed)||0),hinted:!!s.hinted,undid:!!s.undid,lessonFree:!!s.lessonFree});
      for(const m of s.moves){if(!X.legal(G.p).includes(m))throw Error();const mover=G.p.side,txt=X.notation(G.p,m),u=X.make(G.p,m),check=X.inCheck(G.p);G.moves.push({m,mover,txt,cap:u.cap,check});G.history.push({key:X.key(G.p),mover,check})}
      hideModal();render();settle();toast('已繼續上次的對局。')
    }catch(e){LS.del('xq_save');state(X.start(),'game',{preview:true});render();showMenu();toast('存檔無法讀取，請重新開始。')}}
  function undo(){if(!G||G.mode!=='game'||G.over||G.thinking||!G.moves.length)return;cancelJobs();let n=G.moves.length-1;if(!G.pvp){while(n>0&&G.moves[n-1].mover===G.me)n--;if(n===0&&G.initial.side!==G.me)return toast('輪到你走，還沒有可以悔的棋。')}
    G.undid=true;rebuild(n);$('tipBox').hidden=true;render();saveGame();settle();toast('已退回你走之前的局面。')}
  async function hint(){if(!G||G.over||G.thinking||G.busy)return;let m=0;if(G.mode==='study')return studyHint();
    if(G.mode==='puzzle'||G.mode==='tactic')m=X.mateMoves(G.p,G.remaining)[0]||0;else if(G.mode==='game'){
      if(!G.pvp&&G.p.side!==G.me)return;cancelJobs();const g=G,e=epoch,k=X.key(g.p);g.thinking=true;render();const r=await ask(g.p,{level:4,time:1000});if(G!==g||epoch!==e||X.key(g.p)!==k)return;g.thinking=false;if(!r){render();return toast('暫時無法推算，請再試一次。')}m=r.m;g.hinted=true;saveGame();}
    if(!m)return;G.tip=m;selected=X.from(m);render();const txt=X.notation(G.p,m),piece=X.names(G.p.b[X.from(m)]);$('tipBox').hidden=false;$('tipBox').innerHTML=`<h3>破題點</h3><p>先看這顆「${piece}」與對方九宮、子力的關係。綠圈標示建議走法：<b>${txt}</b>。</p>${G.mode==='game'?'<p class="muted">這是限時搜尋的建議；形勢會隨後續應對改變。使用提示的對局不列入最少手數榜。</p>':'<p class="muted">你可以照著試，也可以先自己想一想。</p>'}`}
  function showMenu(){saveGame();const current=G&&!G.preview&&!G.over,sv=LS.get('xq_save',null);modal(`<div class="hero"><svg class="hero-art" viewBox="0 0 230 200" aria-hidden="true"><defs><radialGradient id="heroPc" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#fff8e4"/><stop offset=".5" stop-color="#ecd09a"/><stop offset="1" stop-color="#b98848"/></radialGradient></defs><g stroke="#e0b25a" stroke-opacity=".3" fill="none" stroke-width="1.4"><path d="M20 20H230M20 70H230M20 120H230M20 170H230M20 20V200M70 20V200M120 20V200M170 20V200M220 20V200M120 70l100 100M220 70 120 170"/></g><g><circle cx="98" cy="149" r="33" fill="#4a2a10"/><circle cx="95" cy="143" r="33" fill="url(#heroPc)"/><circle cx="95" cy="143" r="26" fill="none" stroke="#b4241a" stroke-width="2.2"/><text x="95" y="145" fill="#b4241a" font-size="34" text-anchor="middle" dominant-baseline="central">帥</text></g><g><circle cx="173" cy="77" r="28" fill="#4a2a10"/><circle cx="170" cy="72" r="28" fill="url(#heroPc)"/><circle cx="170" cy="72" r="22" fill="none" stroke="#1f2a2c" stroke-width="2"/><text x="170" y="74" fill="#1f2a2c" font-size="29" text-anchor="middle" dominant-baseline="central">將</text></g></svg>
    <div class="brand"><div class="emblem" aria-hidden="true"><span>鳩</span></div><div><small>楚河漢界・方寸之爭</small><h2 id="modalTitle">鳩特象棋</h2></div></div><p class="brand-sub">標準九路十線，紅方先手。和五位鳩特對弈，或從新手教學一步步學起。</p></div>
    ${G?.mode==='game'&&G.over?'<button class="pri wide" data-act="result">查看對局結算</button>':''}${current?'<button class="pri wide" data-act="continue">繼續目前的'+(G.mode==='game'?'對局':'練習')+'</button>':''}${sv&&(!current||G?.mode!=='game')?'<button class="wide" data-act="resume">繼續上次的對局</button>':''}
    <div class="modes"><button class="mode big" data-act="solo"><span class="mode-ic red">帥</span><b>對戰鳩特</b><small>五位電腦鳩特，從嬰兒下到大師</small></button><button class="mode" data-act="pvp"><span class="mode-ic black">將</span><b>雙人對戰</b><small>同一台裝置，盤面固定</small></button><button class="mode" data-act="lessons"><span class="mode-ic jade">學</span><b>新手教學</b><small>16 課，從俥傌炮學起</small></button><button class="mode" data-act="puzzles"><span class="mode-ic red">殺</span><b>殺局挑戰</b><small>實戰一、三、五、七手殺各 100 題</small></button><button class="mode" data-act="studies"><span class="mode-ic black">謀</span><b>戰術學習</b><small>開局、中盤、終盤</small></button><button class="mode" data-act="classics" style="grid-column:1/3"><span class="mode-ic red">譜</span><b>著名棋譜</b><small>先選一本古譜，再選一局：逐步觀看、自動播放，或自己背譜</small></button></div>
    <div class="actions left menu-links"><button data-act="rank"><svg class="ic"><use href="#i-trophy"/></svg>最少手數榜</button><button data-act="rules"><svg class="ic"><use href="#i-book"/></svg>玩法與規則</button><button data-act="growth"><svg class="ic"><use href="#i-trophy"/></svg>我的成長</button></div><p class="note">標準九路十線・紅方先手・自動存檔</p>`)}
  function opt(k,values){return `<div class="opts">${values.map(([v,t])=>`<button data-act="option" data-k="${k}" data-v="${v}" aria-pressed="${OPT[k]===v}">${t}</button>`).join('')}</div>`}
  let setupPvp=false;
  function setup(pvp=false){setupPvp=pvp;modal(`<h2 id="modalTitle">${pvp?'雙人對戰':'對戰鳩特'}</h2><p class="note">標準象棋，九路十線。紅先黑後，吃掉的棋子不能放回棋盤。</p>${pvp?'<h3>棋子朝向</h3>'+opt('face',[[true,'面對面'],[false,'並肩看']])+'<p class="note">盤面固定；面對面時黑方棋子朝向對面。</p>':'<h3>對手</h3><div class="level-grid">'+LEVELS.map((n,i)=>`<button data-act="option" data-k="level" data-v="${i}" aria-pressed="${OPT.level===i}"><span class="lv">${'嬰幼青成師'[i]}</span>${n}<span class="stars" aria-hidden="true">${'★'.repeat(i+1)}</span></button>`).join('')+'</div>'+`<p class="note">${LEVEL_INFO[OPT.level]}</p><h3>你執哪一方</h3>`+opt('side',[[1,'紅方・先手'],[-1,'黑方・後手'],[0,'隨機']])+'<h3>電腦讓子</h3>'+opt('hc',[['none','不讓'],['horse','讓一馬'],['rook','讓一車'],['two','讓雙車']])+'<p class="note">讓子只移除電腦的棋子。新手可以從讓一車開始。</p>'}<div class="actions"><button data-act="menu">返回</button><button class="pri" data-act="start">開始對局</button></div>`)}
  function showRules(){modal(`<h2 id="modalTitle">玩法與規則</h2><ul class="rules"><li>紅方先行，雙方輪流走一步。點棋子，再點目的地；綠點是合法落點，紅圈是可以吃的子。</li><li><b>俥／車</b>走直線；<b>傌／馬</b>走日，注意蹩馬腿；<b>相／象</b>走田，不能塞象眼或過河。</li><li><b>仕／士</b>斜走一格，<b>帥／將</b>直走一格，都不能出九宮。將帥不能在沒有棋子阻隔的同一路照面。</li><li><b>炮／包</b>不吃子時走直線；吃子必須恰好隔一顆炮架。<b>兵／卒</b>向前一格，過河後可橫走，永遠不能後退。</li><li>被將軍必須先解將。<b>將死、困斃（沒有合法走法）都算輸。</b></li><li>本遊戲採休閒對局重複規則：第三次同局面時，單方面持續將軍者判負；其他重複局面判和。複雜長捉、將捉循環等賽事裁決不在本版自動判定範圍。</li><li>連續六十回合未吃子或挺兵，或雙方只剩將帥與仕相，判和。</li><li>殺局的「三手」是你走、黑方應對、你再走，且每一步都必須將軍。走錯會演示黑方的逃脫，再自動退回。</li><li>形勢條是局面分數估計，並非實際勝率。電腦在瀏覽器內運算。</li><li>最少手數榜按雙方合計步數排名，同手數比用時。只收不讓子、紅方先手、未悔棋、未用提示的電腦對局勝局。</li><li class="credit">配樂使用 FluidR3_GM 音色庫的笛子、筝、弦樂取樣（<a href="https://creativecommons.org/licenses/by/3.0/us/" target="_blank" rel="noopener">CC BY 3.0</a>），旋律只用宮商角徵羽五聲音階。</li></ul><p class="note">走子與勝負依 <a href="https://www.wxf-xiangqi.org/images/xiangqi-intro/xiangqi-introduction-for-wxf.pdf" target="_blank" rel="noopener">世界象棋聯合會入門規則</a>。對局、教學進度會記在這台裝置。</p><div class="actions"><button class="pri" data-act="menu">回選單</button></div>`)}
  /* ===== 戰術學習（比照將棋：逐步講解、遇到「換你走」自己下） ===== */
  const SECN={open:'開局戰法',mid:'中盤戰術',end:'殘局殺法'},SECD={open:'開局跟著棋譜一步一步走，紅方的關鍵手換你走。',mid:'先看三個經典範例，再挑戰引擎挖出的中盤戰術題：白吃無根子、以小換大、將軍得子、連環吃子等。',end:'先看經典範例，再用大師實戰殺局，依最後將死的形狀分類練習：重炮、馬後炮、雙車錯、臥槽馬、白臉將、悶宮、雙將、兵殺。'};
  const CN='一二三四五六七八九';
  const ucci=u=>X.move((9-Number(u[1]))*9+u.charCodeAt(0)-97,(9-Number(u[3]))*9+u.charCodeAt(2)-97);
  const stSteps=S=>S.steps||S.line.split(' ').map((u,i)=>({u,y:i%2===0?1:0,s:S.s[i]}));
  function stPos(S){if(S.std)return X.start();const b=new Int8Array(90),code={K:1,A:2,B:3,N:4,R:5,C:6,P:7};for(const t of S.pcs.split(/\s+/)){const L=t[0];b[(9-Number(t[2]))*9+t.charCodeAt(1)-97]=code[L.toUpperCase()]*(L===L.toUpperCase()?1:-1)}return {b,side:1,quiet:0}}
  function qFrom(n){const front=/^[前後]/.test(n),pc=front?n[1]:n[0],from=front?(n[0]==='前'?'前面那個':'後面那個'):n[1]+'路的',act=n[2],to=n[3];
    if(act==='平')return `把${from}${pc}橫移到${to}路。`;if('馬相仕'.includes(pc))return `把${from}${pc}${act==='進'?'往前':'往後'}${pc==='馬'?'跳':pc==='相'?'飛':'斜走'}到${to}路。`;
    return pc==='兵'?`把${from}兵往前推${to==='一'?'一格':to+'格'}。`:`把${from}${pc}往${act==='進'?'前':'後'}走${to}格。`}
  function showStudies(){const p=progs('studies');
    const btn=(S,i,idx)=>`<button class="${p[S.id]?'done':''}" data-act="study" data-i="${i}"><span class="index">${p[S.id]?'✓':idx}</span><b>${S.t}</b><small>${p[S.id]?'已完成':S.sec==='open'?stSteps(S).length+' 手':'練習題'}</small></button>`;
    const sec=k=>{const plain=STUDY.map((S,i)=>S.sec!==k||S.cat?'':btn(S,i,CN[STUDY.filter((x,j)=>j<=i&&x.sec===k&&!x.cat).length-1]||'')).join('');
      let groups='';const SRC=k==='mid'?TAC:k==='end'?MAT:null;if(SRC)for(const c of Object.keys(SRC.cats)){const ids=STUDY.map((S,i)=>S.cat===c?i:-1).filter(i=>i>=0);if(!ids.length)continue;const done=ids.filter(i=>p[STUDY[i].id]).length;
        groups+=`<details class="pz-sec"><summary><b>${SRC.cats[c]}</b><span>${done} / ${ids.length}</span></summary><div class="slist">${ids.map((i,n)=>btn(STUDY[i],i,n+1)).join('')}</div></details>`}
      return `<h3>${SECN[k]}</h3><p class="note">${SECD[k]}</p><div class="slist">${plain}</div>${groups}`};
    modal(`<h2 id="modalTitle">戰術學習</h2><p class="note">按「開始」或「下一步」看示範，遇到「輪到你」就自己下下看；提示會標出要動的棋子。</p>${sec('open')}${sec('mid')}${sec('end')}<div class="actions"><button data-act="menu">返回</button></div>`)}
  function startStudy(i){const S=STUDY[i];if(!S)return showStudies();saveGame();state(stPos(S),'study',{si:i,step:0,swait:false,sdone:false,stxt:S.d});hideModal();render()}
  const stepText=i=>{const st=stSteps(STUDY[G.si])[i],h=G.moves[i];return `<b>${h?h.txt:''}</b>：${st.s||''}`};
  const youText=st=>`<b class="you">輪到你：</b>${st.q||qFrom(X.notation(G.p,ucci(st.u)))}`;
  function studyAuto(st){const ms=X.legal(G.p),m=ucci(st.u);if(ms.includes(m))return m;return X.escape(G.p,2)||ms[0]||0}
  function studyNext(){if(!G||G.mode!=='study'||G.swait||G.sdone||G.busy||animWait()>0)return;const st=stSteps(STUDY[G.si])[G.step];if(!st)return;
    if(st.y){G.swait=true;G.stxt=youText(st);sfx('tap');return render()}
    const m=studyAuto(st);if(!m)return toast('這一步走不了');pushMove(m);G.step++;G.stxt=stepText(G.step-1);if(!studyEnd())render()}
  function studyOk(st,m){if(st.k==='mate3')return X.mateMoves(G.p,3).includes(m);if(st.k==='mate'){const q=X.clone(G.p);X.make(q,m);return X.inCheck(q)&&!X.legal(q).length}return m===ucci(st.u)||(st.alt||[]).some(a=>ucci(a)===m)}
  function studyMove(m){const S=STUDY[G.si],steps=stSteps(S),st=steps[G.step];if(!G.swait||!st)return;
    if(!studyOk(st,m)){sfx('wrong');selected=-1;render();return toast(st.k==='mate'?'這步還沒將死，再想想。':st.k==='mate3'?'這步沒辦法連將到底，再想想。':'不是這一步，再想想。')}
    pushMove(m);G.swait=false;G.tip=null;G.step++;G.stxt=`<b class="ok">正確！</b>${stepText(G.step-1)}`;
    if(studyEnd())return;const nx=steps[G.step];render();
    if(nx&&!nx.y){const g=G;g.busy=true;render();later(()=>{if(G!==g)return;g.busy=false;studyNext()},1400)}}
  function studyEnd(){const S=STUDY[G.si],n=stSteps(S).length;if(G.step<n)return false;G.sdone=true;completed('studies',S.id);
    const mate=X.inCheck(G.p)&&!X.legal(G.p).length;G.stxt+=`<br><span class="done">${S.sec==='open'?'這段開局走完了！':mate?'這一課完成！':'完成！'}</span>`;render();later(()=>sfx('lesson'),mate?700:150);return true}
  function studyPrev(){if(!G||G.mode!=='study'||G.busy||animWait()>0)return;const S=STUDY[G.si],steps=stSteps(S);
    if(G.swait){G.swait=false;G.tip=null;selected=-1;G.stxt=G.step?stepText(G.step-1):S.d;return render()}
    if(!G.step)return;G.sdone=false;rebuild(G.moves.length-1);clearAnim();SND.tension(false);G.step--;const pv=steps[G.step];
    if(pv.y){G.swait=true;G.stxt=youText(pv)}else G.stxt=G.step?stepText(G.step-1):S.d;render()}
  function studyHint(){if(!G||G.mode!=='study'||!G.swait)return;const st=stSteps(STUDY[G.si])[G.step];const m=st.k==='mate'?X.mateMoves(G.p,1)[0]:st.k==='mate3'?X.mateMoves(G.p,3)[0]:ucci(st.u);if(!m)return;G.tip=m;selected=X.from(m);sfx('tap');render()}
  function studyHTML(){const S=STUDY[G.si],n=stSteps(S).length,st=stSteps(S)[G.step],nx=STUDY.findIndex((x,j)=>j>G.si&&x.sec===S.sec);
    const btns=G.sdone?`<button data-act="study" data-i="${G.si}">重來</button><button data-act="studies">課程列表</button>${nx>=0?`<button class="pri" data-act="study" data-i="${nx}">下一課</button>`:''}`
      :`<button data-act="sprev" ${G.step||G.swait?'':'disabled'}>上一步</button>${G.swait?'<button data-act="shint">提示</button>':''}<button class="pri" data-act="snext" ${G.swait||G.busy?'disabled':''}>${G.step?'下一步':'開始'}</button>`;
    return `<div class="study-top"><span>${SECN[S.sec]}</span><span>${Math.min(G.step,n)} / ${n}</span></div><div class="study-bar"><i style="width:${Math.min(G.step,n)/n*100}%"></i></div><h3>${S.t}</h3><p class="study-text">${G.stxt}</p>${!G.sdone&&!G.swait&&st&&!G.busy?`<p class="study-next">${st.y?'下一步輪到你，按「下一步」看提示。':'按「'+(G.step?'下一步':'開始')+'」看'+(G.p.side===1?'紅方':'黑方')+'怎麼走。'}</p>`:''}<div class="study-actions">${btns}</div>`}
  function showLessons(){const p=progs('lessons');modal(`<h2 id="modalTitle">新手教學</h2><p class="note">每課練一件事。跟著綠圈操作，最後用完整棋盤實戰。</p><div class="list">${D.lessons.map((l,i)=>`<button data-act="lesson" data-i="${i}" class="${p[l.id]?'done':''}"><span class="index">${i+1}</span><b>${l.title}</b><small>${p[l.id]?'已完成':'練一手'}</small></button>`).join('')}</div><div class="actions"><button data-act="menu">返回</button></div>`)}
  function startLesson(i){if(D.lessons[i].free){newGame(false,true);return toast('實戰練習開始：可以使用提示與悔棋。')}saveGame();state(D.lessons[i].pos,'lesson',{li:i});hideModal();render()}
  function lessonMove(m){const l=D.lessons[G.li];if(m!==l.move){sfx('wrong');return toast('先照這一課的目標，試試綠圈標示的走法。')}pushMove(m);G.lessonDone=true;completed('lessons',l.id);setTimeout(()=>sfx('lesson'),300);render()}
  const PN=[1,3,5,7],PNAME={1:'一手殺・一擊收網',3:'三手殺・看穿應對',5:'五手殺・步步進逼',7:'七手殺・長考絕殺'},pkey=pid,nextN=n=>PN[PN.indexOf(n)+1];
  function showPuzzles(open){const p=progs('puzzles'),cur=open||(G&&G.mode==='puzzle'?G.n:1);modal(`<h2 id="modalTitle">殺局挑戰</h2><p class="note">全部取自大師實戰對局。紅方先行，每一步都要將軍；每題只有一個能保證成功的首手，三手殺以上黑方會實際應對。</p>${PN.map(n=>{const done=BANK[n].filter((_,i)=>p[pkey(n,i)]).length,tot=BANK[n].length;return `<details class="pz-sec" ${n===cur?'open':''}><summary><b>${PNAME[n]}</b><span>${done} / ${tot}</span></summary><p class="progress-line"><i><b style="width:${done/tot*100}%"></b></i></p><div class="tgrid">${BANK[n].map((q,i)=>`<button data-act="puzzle" data-n="${n}" data-i="${i}" class="${p[pkey(n,i)]?'done':''}" aria-label="${n} 手殺第 ${i+1} 題${p[pkey(n,i)]?'，已完成':''}">${i+1}</button>`).join('')}</div></details>`}).join('')}<p class="note credit">題目來源：wukong-xiangqi 實戰殺局（MIT 授權）。</p><div class="actions"><button data-act="menu">返回</button></div>`)}
  function startPuzzle(n,i,tactic=-1){saveGame();state({b:BANK[n][i].b,side:1,quiet:0},tactic<0?'puzzle':'tactic',{n,qi:i,remaining:n,ti:tactic});hideModal();render()}
  function puzzleMove(m){if(G.busy)return;const g=G,e=epoch,n=g.moves.length,winning=X.mateMoves(g.p,g.remaining).includes(m);pushMove(m);
    if(!winning){g.busy=true;render();const replies=X.legal(g.p),r=X.escape(g.p,Math.max(0,g.remaining-2));const message=!X.inCheck(g.p)?'這一步沒有將軍，還沒形成指定的殺局。':'黑方有辦法化解，看看它怎麼走。';toast(message);sfx('wrong');
      later(()=>{if(G!==g||epoch!==e)return;if(r&&replies.includes(r)){pushMove(r);later(()=>banner('逃出生天'),0)}later(()=>{if(G!==g||epoch!==e)return;rebuild(n);clearAnim();g.busy=false;SND.tension(false);render();toast('已退回原位，再想想看。')},800)},300);return}
    const replies=X.legal(g.p);if(!replies.length){g.over=true;g.result={reason:'殺局完成'};if(g.mode==='puzzle')completed('puzzles',pkey(g.n,g.qi));else completed('tactics',g.ti);render();later(()=>sfx('win'),250);return}
    g.remaining-=2;g.busy=true;render();const reply=replies.find(r=>Math.abs(g.p.b[X.from(r)])===X.K)||replies[0];later(()=>{if(G!==g||epoch!==e)return;pushMove(reply);g.busy=false;render();later(()=>toast(g.remaining>1?'黑方已應對，繼續將軍。':'黑方已應對，輪到你最後一擊。'),0)},350)}
  function puzzleNextBtn(fallback){const nn=nextN(G.n);return G.qi<BANK[G.n].length-1?`<button class="pri" data-act="puzzle" data-n="${G.n}" data-i="${G.qi+1}">下一題</button>`:nn?`<button class="pri" data-act="puzzle" data-n="${nn}" data-i="0">挑戰${'一三五七'[PN.indexOf(nn)]}手殺</button>`:fallback}
  let nextKey='';
  function renderNextBar(){const bar=$('nextBar');if(!bar)return;let msg='',btns='',sub='';
    if(G.mode==='puzzle'&&G.over){msg='挑戰成功！';btns=`<button data-act="retry">重試</button>${puzzleNextBtn('<button class="pri" data-act="puzzles">題目列表</button>')}`}
    else if(G.mode==='lesson'&&G.lessonDone){msg='這一課完成！';btns=G.li+1<D.lessons.length?`<button class="pri" data-act="lesson" data-i="${G.li+1}">下一課</button>`:'<button class="pri" data-act="lessons">課程列表</button>'}
    else if(G.mode==='study'&&G.sdone){const S=STUDY[G.si],nx=STUDY.findIndex((x,j)=>j>G.si&&x.sec===S.sec);msg='這一課學會了！';btns=`<button data-act="study" data-i="${G.si}">重來</button>${nx>=0?`<button class="pri" data-act="study" data-i="${nx}">下一課</button>`:'<button class="pri" data-act="studies">課程列表</button>'}`}
    else if(G.mode==='study'&&!G.preview){msg=G.swait?'輪到你走':G.busy?'看黑方應對…':'看示範';if(G.swait){const st=stSteps(STUDY[G.si])[G.step];sub=st?(st.q||qFrom(X.notation(G.p,ucci(st.u)))):''}btns=`<button data-act="sprev" ${G.step||G.swait?'':'disabled'}>上一步</button>${G.swait?'<button data-act="shint">提示</button>':`<button class="pri" data-act="snext" ${G.busy?'disabled':''}>${G.step?'下一步':'開始'}</button>`}`}
    const show=!!msg,key=msg+sub+btns,cl=document.body&&document.body.classList;if(!show){bar.hidden=true;nextKey='';if(cl)cl.remove('has-next');return}
    if(nextKey!==key){bar.innerHTML=`<span class="nb-txt"><b>${msg}</b>${sub?`<small>${sub}</small>`:''}</span><span class="nb-btns">${btns}</span>`;nextKey=key;bar.style.animationDelay=Math.round(animWait()+350)+'ms'}bar.hidden=false;if(cl)cl.add('has-next')}
  function renderStudy(){const box=$('study');box.hidden=G.mode==='game';renderNextBar();if(box.hidden)return;
    if(G.mode==='lesson'){const l=D.lessons[G.li];box.innerHTML=`<div class="study-top"><span>新手教學</span><span>${G.li+1} / ${D.lessons.length}</span></div><h3>${l.title}</h3><p>${G.lessonDone?l.why:l.desc}</p><p class="${G.lessonDone?'good':'you'}">${G.lessonDone?'完成！可以進入下一課。':'換你走：點棋子，再點綠圈。'}</p><div class="study-actions"><button data-act="lessons">課程列表</button>${G.lessonDone?`<button class="pri" data-act="lesson" data-i="${G.li+1}">下一課</button>`:''}</div>`;return}
    if(G.mode==='study'){box.innerHTML=studyHTML();return}
    const q=BANK[G.n][G.qi],t=null;box.innerHTML=`<div class="study-top"><span>${t?'戰術練習':G.n+' 手殺'}</span><span>${t?'':`第 ${G.qi+1} / ${BANK[G.n].length} 題`}</span></div><h3>${t?t.title:q.title}</h3><p>${G.over?'完成！你已封住黑方所有合法應手。':G.moves.length?(G.remaining>1?`黑方已應對，還剩 ${G.remaining} 手，繼續將軍。`:'黑方已應對，請找出最後一手將死。'):t?t.desc:(q.source?`出自「${q.source}」實戰對局。`:'')+(G.n===1?'找出一步將死。先觀察黑將的逃路，再決定怎麼將軍。':`紅方先走、黑方應對，紅方每一手都要將軍，共 ${G.n} 手將死黑方。無論黑方怎麼應對，都要能完成。`)}</p><p class="${G.over?'good':'you'}">${G.over?'挑戰成功':G.busy?'觀察黑方的回應…':'剩下 '+G.remaining+' 手・每一步都要將軍'}</p><div class="study-actions"><button data-act="${t?'studies':'puzzles'}">${t?'課程列表':'題目列表'}</button><button data-act="retry">重試</button>${G.over?(t?(G.ti+1<tactics.length?`<button class="pri" data-act="tactic" data-i="${G.ti+1}">下一課</button>`:''):puzzleNextBtn('')):''}</div>`;
  }
  function finish(winner,reason){if(!G||G.over)return;tick();cancelJobs();G.over=true;G.result={winner,reason};LS.del('xq_save');
    if(!G.pvp){const all=LS.get('xq_record',{}),r=all[G.level]||{w:0,l:0,d:0};r[winner===0?'d':winner===G.me?'w':'l']++;all[G.level]=r;LS.set('xq_record',all)}
    if(G.lessonFree)completed('lessons','free');const eligible=!G.pvp&&!G.lessonFree&&winner===G.me&&G.me===1&&G.hc==='none'&&!G.undid&&!G.hinted;
    if(eligible){G.rankRec={level:G.level,moves:G.moves.length,sec:Math.floor(G.elapsed/1000)};const local=LS.get('xq_local_rank',{}),l=local[G.level]||[];l.push({...G.rankRec,date:Date.now()});local[G.level]=l.sort((a,b)=>a.moves-b.moves||a.sec-b.sec).slice(0,10);LS.set('xq_local_rank',local)}render();const g=G,snd=winner===0?'draw':g.pvp||winner===g.me?'win':'lose',show=()=>{if(G!==g||!g.over)return;sfx(snd);showFinish();if(snd==='win')petals()};SND.tension(false);if(G.fallen||finale){/* 絕殺：等動畫跑完、語音唸完，再隔兩秒才宣布「紅方勝」並跳出結果 */const wait=()=>{if(G!==g)return;if(animWait()>0||finale||!voiceIdle())return setTimeout(wait,120);setTimeout(()=>{if(G!==g)return;if(winner)winSay(winner);show()},2000)};wait()}else if(reason==='將死'&&!RM)setTimeout(show,animWait()+1050);else if(!RM&&animWait())setTimeout(show,animWait()+250);else show()}
  function petals(){if(RM||!document.body)return;for(let i=0;i<26;i++){const e=document.createElement('i');e.className='petal';e.style.left=(Math.random()*100)+'vw';e.style.animationDuration=(3.2+Math.random()*2.6)+'s';e.style.animationDelay=(Math.random()*1.4)+'s';e.style.setProperty('--px',(Math.random()*200-100)+'px');e.style.setProperty('--pr',(Math.random()*720-360)+'deg');e.style.scale=String(.6+Math.random()*.8);document.body.appendChild(e);setTimeout(()=>e.remove(),6500)}}
  function showFinish(){const g=G,w=g.result.winner,cls=w===0?'draw':g.pvp||w===g.me?'win':'lose',big=w===0?'和棋':g.pvp?(w===1?'紅勝':'黑勝'):w===g.me?'勝利':'敗北';modal(`<div class="finish ${cls}"><small class="eyebrow">鳩特象棋・對局結束</small><h2 id="modalTitle" class="finish-title">${big}</h2><p>${esc(g.result.reason)}</p><div class="stats"><div class="stat"><b>${g.moves.length}</b><small>雙方合計手數</small></div><div class="stat"><b>${fmt(g.elapsed)}</b><small>對局用時</small></div></div><span class="finish-seal">${w===0?'以棋會友':'鳩特棋局'}</span>${g.rankRec?'<p class="note">符合最少手數榜資格，本機成績已記錄。</p>':''}<div class="actions">${g.rankRec?'<button class="pri" data-act="ranksubmitform">登上榮譽榜</button>':''}<button data-act="review">查看棋局</button><button data-act="again">再下一局</button><button data-act="menu">選單</button></div></div>`)}
  const DB='https://element-uno-default-rtdb.firebaseio.com';
  // 與將棋共用 sg_rank 的規則；xq_ 前綴將象棋分榜，不改動將棋資料。
  async function rankFetch(level,record){const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),7000);try{
      const SEA=window.JutorSeason,path=DB+'/'+(SEA?SEA.path('sg_rank','xq_'+level):'sg_rank/xq_'+level)+'.json',url=record?path:path+'?orderBy=%22s%22&limitToFirst=10',res=await fetch(url,{signal:ctrl.signal,...record?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...record,t:{'.sv':'timestamp'}})}:{}});
      if(!res.ok)throw new Error(res.status===401||res.status===403?'permission':'network');const data=await res.json();if(record)return data.name;
      return Object.entries(data||{}).map(([id,v])=>({id,n:String(v.n||'').slice(0,12),s:v.s,t:v.t||0})).filter(x=>Number.isSafeInteger(x.s)&&x.s>=0&&(!SEA||SEA.inSeason(x))).sort((a,b)=>a.s-b.s||a.t-b.t).slice(0,10)
    }finally{clearTimeout(timer)}}
  const rankScore=r=>r.moves*100000+Math.min(r.sec,99999);
  function rankRows(list,hi=''){return list.length?'<ol class="rkl">'+list.map((r,i)=>`<li class="medal m${i<3?i+1:i<5?4:5}${r.id===hi?' me':''}"><span>${i+1}</span><span class="nm">${esc(r.n)}</span><span class="tm">${Math.floor(r.s/100000)} 手<small>${r.s%100000} 秒</small></span></li>`).join('')+'</ol>':'<p class="note">這個難度還沒有人上榜，搶第一吧！</p>'}
  async function showRank(){const req=++rankRequest;modal(`<h2 id="modalTitle">最少手數榜</h2><p class="note">不讓子、執紅先手、不悔棋、不用提示，打贏電腦就能挑戰。雙方每走一步計一手，同手數比用時，各級取前十名。</p><div class="opts rank-tabs">${LEVELS.map((n,i)=>`<button data-act="ranklevel" data-i="${i}" aria-pressed="${rankLevel===i}">${n}</button>`).join('')}</div><div class="opts"><button data-act="ranktab" data-v="cloud" aria-pressed="${rankTab==='cloud'}">全站榮譽榜</button><button data-act="ranktab" data-v="local" aria-pressed="${rankTab==='local'}">這台裝置</button></div><div class="rank-status" id="rankList"><p class="note">讀取中…</p></div><div class="actions"><button data-act="menu">返回</button></div>`);
    if(rankTab==='local'){const list=(LS.get('xq_local_rank',{})[rankLevel]||[]).map((r,i)=>({n:new Date(r.date).toLocaleDateString('zh-TW'),s:rankScore(r),id:String(i)}));$('rankList').innerHTML=rankRows(list);return}
    try{const list=await rankFetch(rankLevel);if(req===rankRequest&&$('rankList')){$('rankList').innerHTML=rankRows(list);window.JutorSeason?.decorate($('rankList'),'xiangqi','xq_'+rankLevel)}}catch(e){if(req===rankRequest&&$('rankList'))$('rankList').innerHTML='<p class="note">'+(String(e).includes('permission')?'全站榮譽榜尚未開通。':'目前連不上全站榮譽榜，請稍後再試。')+' 本機成績仍會保留。</p>'}}
  async function showSubmit(){const g=G,r=g?.rankRec;if(!r)return;const req=++rankRequest;modal(`<h2 id="modalTitle">登上榮譽榜</h2><p>${LEVELS[r.level]}・${r.moves} 手・${r.sec} 秒</p><div id="submitArea"><p class="note">正在確認榜單…</p></div><div class="actions"><button data-act="result">回結算</button></div>`);
    try{const list=await rankFetch(r.level);if(G!==g||req!==rankRequest||!$('submitArea'))return;const qualifies=list.length<10||rankScore(r)<list.at(-1).s;$('submitArea').innerHTML=(qualifies?`<p class="good">你擠進前十名了！留下名字：</p><form class="name-form" id="nameForm"><input id="rankName" aria-label="排行榜名字" maxlength="12" required value="${esc(LS.get('xq_name',''))}" placeholder="名字（最多 12 字）"><button class="pri" type="submit">上榜</button></form>`:'<p class="note">這次還差一點點，下一局再挑戰！</p>')+`<div id="submitList">${rankRows(list)}</div>`}
    catch(e){if(G===g&&req===rankRequest&&$('submitArea'))$('submitArea').innerHTML='<p class="note">目前無法連上全站榮譽榜。這次成績已保存在「這台裝置」，你也可以稍後再送出。</p><button data-act="ranksubmitform">重試</button>'}}
  async function submitRank(ev){ev.preventDefault();const g=G,r=g?.rankRec,input=$('rankName'),n=input?.value.trim();if(!r||!n)return;if(badName(n)){input.focus();return toast('名字含有不適當的字詞，請換一個。')}const button=ev.target.querySelector('button');button.disabled=true;LS.set('xq_name',n);
    try{const id=await rankFetch(r.level,{n,s:rankScore(r)});if(G!==g)return;g.rankRec=null;$('nameForm')?.remove();if($('submitArea'))$('submitArea').insertAdjacentHTML('afterbegin','<p class="good">已送出成績！</p>');sfx('win');try{const list=await rankFetch(r.level);if(G===g&&$('submitList'))$('submitList').innerHTML=rankRows(list,id)}catch(e){toast('成績已送出，榜單暫時無法重新載入。')}}catch(e){if(button.isConnected)button.disabled=false;toast('送出失敗，本機成績已保留，請稍後再試。')}}
  // 與既有遊戲一致的名字檢查；先正規化，再比對常見不雅字。
  function badName(v){const t=String(v).normalize('NFKC').toLowerCase().replace(/[\s._\-~*+=#^%&/\\,，。．、·'"`()（）\[\]{}<>《》「」『』:：;；?？\u200b]/g,'');return /幹你|幹妳|靠北|靠杯|靠夭|操你|雞巴|雞掰|機掰|智障|白癡|白痴|腦殘|去死|死全家|婊|賤人|他媽|你媽|媽的|三小|北七|王八|廢物|畜生|做愛|強姦|陰莖|陰道|色情|屁眼|fuck|fuk|fck|shit|bitch|cunt|dick|pussy|asshole|bastard|nigg|retard|porn|penis|vagina|stfu|kys/i.test(t)}
  async function exportKifu(){const text='鳩特象棋\n'+G.moves.map((h,i)=>(i+1)+'. '+h.txt+(h.check?'（將軍）':'')).join('\n');try{await navigator.clipboard.writeText(text);toast('棋譜已複製。')}catch(e){modal(`<h2 id="modalTitle">棋譜</h2><p class="note">可以選取下方文字複製。</p><textarea id="kifuText" readonly style="width:100%;height:260px;font:16px/1.8 monospace">${esc(text)}</textarea><div class="actions"><button data-act="continue">返回棋盤</button></div>`);$('kifuText').select()}}
  function action(a,el){ac();if(a==='dim3')return toggle3D();if(a==='cam'){CAM=el.dataset.v==='top'?'top':'oblique';LS.set('xq_cam',CAM);return render()}const i=Number(el?.dataset.i);if(a==='growth'){saveGame();location.href='growth.html?from=xiangqi';return}if(a==='sound'){muted=!muted;savePrefs();render();return}if(a==='music'){musicOn=!musicOn;musicWanted=musicOn;savePrefs();music();render();return}if(a==='guides'){guides=!guides;savePrefs();render();return}
    if(a==='menu')return showMenu();if(a==='continue'||a==='review')return closeModal();if(a==='solo')return setup(false);if(a==='pvp')return setup(true);if(a==='option'){let v=el.dataset.v;if(['level','side'].includes(el.dataset.k))v=Number(v);if(el.dataset.k==='face')v=v==='true';OPT[el.dataset.k]=v;savePrefs();return setup(setupPvp)}
    if(a==='start')return newGame(setupPvp);if(a==='again'){const pvp=G.pvp,free=G.lessonFree;OPT.level=G.level;OPT.side=G.me;OPT.hc=G.hc;return newGame(pvp,free)}if(a==='resume')return resume();if(a==='rules')return showRules();if(a==='hint')return hint();if(a==='undo')return undo();
    if(a==='resign'){if(!G||G.over)return;return modal(`<h2 id="modalTitle">認輸</h2><p>確定要結束這盤對局嗎？</p><div class="actions"><button data-act="continue">繼續下棋</button><button class="danger" data-act="resignyes">確定認輸</button></div>`)}if(a==='resignyes')return finish(G.pvp?-G.p.side:-G.me,'認輸');
    if(a==='lessons')return showLessons();if(a==='lesson')return startLesson(i);if(a==='puzzles')return showPuzzles();if(a==='puzzle')return startPuzzle(Number(el.dataset.n),i);if(a==='studies')return showStudies();if(a==='classics'){location.href='xiangqi_classics.html';return}if(a==='study')return startStudy(i);if(a==='snext')return studyNext();if(a==='sprev')return studyPrev();if(a==='shint')return studyHint();
    if(a==='retry')return startPuzzle(G.n,G.qi,G.mode==='tactic'?G.ti:-1);if(a==='rank')return showRank();if(a==='ranklevel'){rankLevel=i;return showRank()}if(a==='ranktab'){rankTab=el.dataset.v;return showRank()}if(a==='ranksubmitform')return showSubmit();if(a==='result')return showFinish();if(a==='export')return exportKifu();
    if(a==='evalinfo')return toast('形勢條由子力、位置與限時搜尋估計，並非實際勝率。')}
  window.__xqTest={get G(){return G},X,settle,newGame,pushMove,render,get finale(){return finale},get v3(){return v3},toggle3D};
  document.addEventListener('click',e=>{if(finale&&e.target.closest('#board,#b3host')){/* 3D 是 pointerup 就走棋，同一下點擊的 click 不能算成「略過」 */if(performance.now()-finale.t0>350)finale.skip();return}if(senseN&&e.target.closest('#self')&&!e.target.closest('button')){showBubble(senseN);return}const sq=e.target.closest('[data-sq]');if(sq)return onSquare(Number(sq.dataset.sq));const el=e.target.closest('[data-act]');if(el&&!el.disabled)action(el.dataset.act,el)});
  document.addEventListener('pointerdown',function first(e){document.removeEventListener('pointerdown',first);ac();if(musicWanted&&!musicOn&&!e.target?.closest?.('[data-act=music]')){musicOn=true;music();render()}});
  document.addEventListener('submit',e=>{if(e.target.id==='nameForm')submitRank(e)});
  document.addEventListener('keydown',e=>{if(!$('modal').hidden){if(e.key==='Escape'){e.preventDefault();closeModal()}if(e.key==='Tab'){const a=[...$('box').querySelectorAll('button:not(:disabled),a,input,textarea')];if(!a.length)return;const f=a[0],l=a.at(-1);if(e.shiftKey&&(document.activeElement===f||document.activeElement===$('box'))){e.preventDefault();l.focus()}else if(!e.shiftKey&&document.activeElement===l){e.preventDefault();f.focus()}}return}
    if(e.target.matches('input,textarea'))return;if(e.key==='Escape'){selected=-1;render()}if(e.key.toLowerCase()==='h')hint();if(e.key.toLowerCase()==='u')undo()});
  addEventListener('resize',boardSize);addEventListener('pagehide',()=>{tick();saveGame()});document.addEventListener('visibilitychange',()=>{tick();saveGame();if(!document.hidden&&G?.pending&&$('modal').hidden){const f=G.pending;G.pending=null;f()}});setInterval(tick,1000);setInterval(saveGame,10000);
  const stars=$('stars');for(const [x,y] of [[1,2],[7,2],[1,7],[7,7],...[0,2,4,6,8].flatMap(x=>[[x,3],[x,6]])]){let d='';for(const dx of [-1,1])for(const dy of [-1,1])if(x+dx>=0&&x+dx<=8)d+=`M${50+x*100+dx*8} ${50+y*100+dy*21}v${-dy*13}h${dx*13}`;const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',d);stars.appendChild(path)}
  state(X.start(),'game',{preview:true});render();showMenu();
})();

/* 預熱：頁面空閒時先載好橫幅、提示會用到的字（網路字型是分片下載的），第一次跳出「將軍」等大字時不會閃一下或卡一下 */
addEventListener('load',()=>(window.requestIdleCallback||(f=>setTimeout(f,800)))(()=>{try{for(const w of ['400','700'])document.fonts&&document.fonts.load(w+' 1em "LXGW WenKai TC"','一上不並之了以估位你使保個先入再出切到前力勝勢原取可名含和單回困圈天太失始子字存實將尋對局已形後悔想成戰推提換搜敗斃新方時暫有本條棋榜標機檔次步死沒法無照率生用由留當的目看示稍算紅綠練績繼續置習與製複計詞試課請譜讀走軍載輪退送逃這適還重開限際非面順黑').catch(()=>{})}catch(e){}},{timeout:4000}));
