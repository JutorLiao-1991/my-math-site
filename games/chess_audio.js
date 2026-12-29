/* 鳩特西洋棋音效與配樂。
   - 落子：木頭棋子落在大理石棋盤上，清脆的「叩」；吃子：金屬相撞的「鏘」，接著刀光把被吃的棋子切開
   - Check：管鐘「噹」（真實取樣，載入前先用合成鐘聲）
   - 配樂：帕海貝爾〈D 大調卡農〉改編，教堂管風琴演奏（FluidR3_GM 音色庫取樣，CC BY 3.0）。
           Check 時進入「緊張模式」：加速、低音加入八度踏板與八分音符脈動。取樣載入失敗時改用合成管風琴。 */
(function(){
  'use strict';
  let ctx=null,master,sfxBus,musicBus,rev,noiseBuf=null;
  let musicOn=false,timer=0,schedTime=0,schedBeat=0,bpm=62,targetBpm=62,tense=0,score=[],evIdx=0,loopLen=0;
  const BASE_BPM=62,TENSE_BPM=92;

  function init(){
    if(ctx)return ctx;
    const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return null;
    try{ctx=new AC()}catch(e){return null}
    const comp=ctx.createDynamicsCompressor();comp.threshold.value=-12;comp.knee.value=6;comp.ratio.value=4;comp.attack.value=.003;comp.release.value=.2;
    master=ctx.createGain();master.gain.value=.8;master.connect(comp).connect(ctx.destination);
    rev=ctx.createConvolver();rev.buffer=impulse(3.4,2.2);const ro=ctx.createGain();ro.gain.value=.55;rev.connect(ro).connect(master);
    sfxBus=ctx.createGain();sfxBus.connect(master);const ss=ctx.createGain();ss.gain.value=.12;sfxBus.connect(ss).connect(rev);
    newMusicBus();return ctx}
  function newMusicBus(){musicBus=ctx.createGain();musicBus.gain.value=0;musicBus.connect(master);const s=ctx.createGain();s.gain.value=.5;musicBus.connect(s).connect(rev)}
  function unlock(){const a=init();if(a){if(window.JutorAudioGuard)JutorAudioGuard.wake(a);else if(a.state!=='running')Promise.resolve(a.resume()).catch(e=>console.warn('音效喚醒失敗：',e))}return a}
  /* 教堂殘響：較長、較亮 */
  function impulse(sec,decay){const r=ctx.sampleRate,n=Math.floor(r*sec),b=ctx.createBuffer(2,n,r);
    for(let c=0;c<2;c++){const d=b.getChannelData(c);let lp=0;for(let i=0;i<n;i++){const x=Math.random()*2-1;lp+=(x-lp)*.62;d[i]=lp*Math.pow(1-i/n,decay)*(i<r*.02?i/(r*.02):1)}}return b}
  function noise(){if(noiseBuf)return noiseBuf;const n=ctx.sampleRate*2;noiseBuf=ctx.createBuffer(1,n,ctx.sampleRate);const d=noiseBuf.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1;return noiseBuf}
  function env(g,t,peak,attack,decay){g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(.0002,peak),t+attack);g.gain.exponentialRampToValueAtTime(.0001,t+attack+decay)}
  function noiseHit(t,{freq=2000,q=2,vol=.5,decay=.05,type='bandpass',out=sfxBus,rate=1}={}){
    const s=ctx.createBufferSource();s.buffer=noise();s.playbackRate.value=rate*(.85+Math.random()*.3);
    const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=freq;f.Q.value=q;const g=ctx.createGain();env(g,t,vol,.0012,decay);
    s.connect(f).connect(g).connect(out);s.start(t,Math.random()*1.5);s.stop(t+decay+.06)}
  function tone(t,f0,f1,vol,decay,type='sine',out=sfxBus,attack=.0015){
    const o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.setValueAtTime(f0,t);if(f1!==f0)o.frequency.exponentialRampToValueAtTime(f1,t+Math.min(decay,.25));
    env(g,t,vol,attack,decay);o.connect(g).connect(out);o.start(t);o.stop(t+attack+decay+.05)}

  /* 木頭棋子（底部貼絨布）放在大理石上：短促、偏亮的「叩」，帶一點石頭的硬度 */
  function tock(t,{pitch=1,vol=1}={}){vol*=1.6;const p=pitch*(.95+Math.random()*.1);
    noiseHit(t,{freq:2900*p,q:2,vol:.42*vol,decay:.03});noiseHit(t,{freq:6200*p,q:4,vol:.12*vol,decay:.012});
    tone(t,1180*p,980*p,.2*vol,.045);tone(t,2350*p,2200*p,.06*vol,.025,'triangle');tone(t,240*p,140,.16*vol,.08);
    noiseHit(t+.035,{freq:3300*p,q:3,vol:.06*vol,decay:.016})}
  /* 吃子：金屬相撞的「鏘」——非整數倍泛音（像刀劍、鐵片），加上一點摩擦的嘶聲與殘響 */
  function clash(t,vol=1){noiseHit(t,{freq:6500,q:.7,vol:.6*vol,decay:.045,type:'highpass'});noiseHit(t,{freq:3200,q:6,vol:.35*vol,decay:.03});
    for(const [f,a,d] of [[1480,.5,.55],[2210,.42,.8],[3390,.32,.5],[4830,.24,.65],[6190,.15,.32],[8870,.09,.2]]){tone(t,f*1.006,f,a*.34*vol,d,'sine',sfxBus,.0008);tone(t,f*1.013,f*1.011,a*.16*vol,d*.7,'sine',sfxBus,.0008)}
    tone(t,320,190,.14*vol,.06);noiseHit(t+.018,{freq:5200,q:2.5,vol:.16*vol,decay:.12})}
  /* 刀光切開棋子：高頻氣流由高往低掃過 */
  function slice(t,vol=1){const s=ctx.createBufferSource();s.buffer=noise();const f=ctx.createBiquadFilter();f.type='bandpass';f.Q.value=3;f.frequency.setValueAtTime(9500,t);f.frequency.exponentialRampToValueAtTime(2200,t+.2);
    const g=ctx.createGain();g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.32*vol,t+.03);g.gain.exponentialRampToValueAtTime(.0001,t+.22);s.connect(f).connect(g).connect(sfxBus);s.start(t,Math.random());s.stop(t+.26);
    tone(t+.02,5400,5200,.05*vol,.35,'sine',sfxBus,.002)}
  function slide(t,dur=.45,vol=.5){const s=ctx.createBufferSource();s.buffer=noise();const f=ctx.createBiquadFilter();f.type='bandpass';f.frequency.setValueAtTime(1300,t);f.frequency.linearRampToValueAtTime(800,t+dur);f.Q.value=1;
    const g=ctx.createGain();g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(.08*vol,t+.04);g.gain.linearRampToValueAtTime(.045*vol,t+dur*.7);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    s.connect(f).connect(g).connect(sfxBus);s.start(t,Math.random());s.stop(t+dur+.05)}
  /* 合成鐘聲（取樣還沒載入時用） */
  function synthBell(t,f=1175,vol=.12,out=sfxBus){[[1,1,2.4],[2.0,.5,1.6],[2.76,.35,1.1],[5.4,.16,.6],[8.9,.06,.3]].forEach(([r,a,d])=>tone(t,f*r,f*r,vol*a,d,'sine',out,.002));noiseHit(t,{freq:6500,q:1,vol:vol*.6,decay:.02,type:'highpass',out})}

  /* ---------- 真實樂器取樣（FluidR3_GM，CC BY 3.0）：教堂管風琴、管鐘 ---------- */
  const NOTE_NAMES=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'],nn=m=>NOTE_NAMES[m%12]+(Math.floor(m/12)-1);
  const PCS=[2,4,6,7,9,11,1],range=(a,b)=>{const o=[];for(let m=a;m<=b;m++)if(PCS.includes(m%12))o.push(m);return o};
  const SAMPLE_SET={organ:range(38,86),bells:[74,78,81,86]};
  const bank={};let loading=null;
  const base=(()=>{try{const s=document.currentScript&&document.currentScript.src;return s?s.replace(/[^/]*$/,''):''}catch(e){return ''}})()+'audio/chess/';
  function loadSamples(){if(loading)return loading;if(!init())return Promise.reject();
    loading=Promise.all(Object.entries(SAMPLE_SET).flatMap(([inst,list])=>list.map(m=>fetch(base+inst+'/'+nn(m)+'.mp3').then(r=>{if(!r.ok)throw 0;return r.arrayBuffer()}).then(buf=>new Promise((res,rej)=>ctx.decodeAudioData(buf,res,rej))).then(ab=>{(bank[inst]=bank[inst]||{})[m]=ab}))))
      .then(()=>true).catch(()=>{loading=null;return false});return loading}
  function samp(inst,m,t,{vol=.3,dur=2,attack=.02,release=.3,out=musicBus,rate=1}={}){
    const set=bank[inst];if(!set)return false;let key=m;if(!set[key]){const ks=Object.keys(set).map(Number);key=ks.reduce((a,b)=>Math.abs(b-m)<Math.abs(a-m)?b:a)}
    const src=ctx.createBufferSource(),g=ctx.createGain();src.buffer=set[key];src.playbackRate.value=rate*Math.pow(2,(m-key)/12);
    const end=Math.min(t+dur,t+src.buffer.duration/src.playbackRate.value-.05);
    g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(vol,t+attack);g.gain.setValueAtTime(vol,Math.max(t+attack,end-release));g.gain.linearRampToValueAtTime(.0001,end);
    src.connect(g).connect(out);src.start(t);src.stop(end+.05);return true}
  /* 合成管風琴（備用）：幾個整數倍泛音疊起來，像拉出 8'、4'、2' 音栓 */
  function synthOrgan(t,m,dur,vol,out=musicBus){const f=440*Math.pow(2,(m-69)/12),g=ctx.createGain();g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(vol,t+.04);g.gain.setValueAtTime(vol,t+Math.max(.05,dur-.08));g.gain.linearRampToValueAtTime(.0001,t+dur+.05);
    const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=3200;g.connect(lp).connect(out);
    for(const [r,a] of [[1,1],[2,.55],[3,.18],[4,.28],[8,.08]]){const o=ctx.createOscillator(),og=ctx.createGain();o.type='sine';o.frequency.value=f*r;og.gain.value=a*.5;o.connect(og).connect(g);o.start(t);o.stop(t+dur+.1)}}
  function organ(m,t,dur,vol,out=musicBus){if(!samp('organ',m,t,{vol,dur:Math.min(dur,3),attack:.03,release:Math.min(.22,dur*.3),out}))synthOrgan(t,m,Math.min(dur,3),vol*.16,out)}

  /* ---------- 〈卡農〉：低音八個音一循環，上面疊各段變奏 ---------- */
  const BASS=[50,45,47,42,43,38,43,45];
  const PAD=[[54,57,62],[52,57,61],[54,59,62],[54,57,61],[55,59,62],[54,57,62],[55,59,62],[52,57,61]];
  const q=a=>a.map(m=>[m,1]),e=a=>a.map(m=>[m,.5]);
  const VAR=[
    [],
    q([78,76,74,73,71,69,71,73]),
    q([74,73,71,69,67,66,67,64]),
    e([74,78,81,79,78,74,78,76,74,71,74,81,79,83,81,79]),
    e([78,81,81,76,78,74,73,78,74,71,69,74,71,79,76,73]),
    q([78,76,74,73,71,69,71,73]).map(([m,l])=>[m,l,1]),
    [[81,2],[78,2],[74,2],[71,1],[73,1]]];
  const FORM=[0,1,2,3,4,5,6];
  function buildLoop(){const ev=[];let beat=0;
    for(const v of FORM){for(let i=0;i<8;i++){ev.push({beat:beat+i,bass:BASS[i]});ev.push({beat:beat+i,pad:PAD[i],soft:v===0?0:1})}
      let b=beat;for(const [m,len,dbl] of VAR[v]){ev.push({beat:b,m,len,dbl});b+=len}beat+=8}
    ev.sort((a,b)=>a.beat-b.beat);loopLen=beat;return ev}
  function scheduleEvent(ev,t,spb){
    if(ev.bass!=null){organ(ev.bass,t,spb*1.02,tense?.34:.28);if(tense){organ(ev.bass-12,t,spb*1.02,.24);organ(ev.bass,t+spb*.5,spb*.5,.18)}return}
    if(ev.pad){ev.pad.forEach(m=>organ(m,t,spb*1.04,ev.soft?.085:.12));return}
    organ(ev.m,t,ev.len*spb*.98,.24);if(ev.dbl)organ(ev.m-12,t,ev.len*spb*.98,.14)}
  function schedule(){
    if(!ctx||!musicOn)return;
    if(document.hidden||ctx.state!=='running'){schedTime=Math.max(schedTime,ctx.currentTime+.15);return}
    if(schedTime<ctx.currentTime)schedTime=ctx.currentTime+.08;
    const horizon=ctx.currentTime+.35;
    while(schedTime<horizon){
      if(!score.length){score=buildLoop();evIdx=0;schedBeat=0}
      bpm+=(targetBpm-bpm)*.12;const spb=60/bpm,step=.5,end=schedBeat+step;
      while(evIdx<score.length&&score[evIdx].beat<end){const ev=score[evIdx++];scheduleEvent(ev,schedTime+(ev.beat-schedBeat)*spb,spb)}
      schedTime+=step*spb;schedBeat=end;if(schedBeat>=loopLen&&evIdx>=score.length)score=[]}}
  function startScheduler(){if(timer||!musicOn)return;score=[];evIdx=0;schedBeat=0;bpm=targetBpm=tense?TENSE_BPM:BASE_BPM;schedTime=ctx.currentTime+.2;timer=setInterval(schedule,70);schedule()}
  function music(on){musicOn=!!on;if(!init())return;
    const t=ctx.currentTime;musicBus.gain.cancelScheduledValues(t);musicBus.gain.setValueAtTime(musicBus.gain.value,t);
    if(musicOn){unlock();musicBus.gain.linearRampToValueAtTime(1,t+.8);if(!timer){let started=false;const go=()=>{if(!started){started=true;startScheduler()}};loadSamples().then(go,go);setTimeout(go,2500)}}
    else{musicBus.gain.linearRampToValueAtTime(0,t+.5);clearInterval(timer);timer=0;const old=musicBus;setTimeout(()=>{if(!musicOn&&old===musicBus){old.disconnect();newMusicBus()}},650)}}
  function tension(on){tense=on?1:0;targetBpm=on?TENSE_BPM:BASE_BPM}

  /* ---------- 音效入口 ---------- */
  function bell(t,notes,vol=.5){loadSamples();let ok=true;for(const [m,d] of notes)ok=samp('bells',m,t+d,{vol,dur:3,attack:.002,release:1.2,out:sfxBus})&&ok;if(!ok)notes.forEach(([m,d])=>synthBell(t+d,440*Math.pow(2,(m-69)/12),.1))}
  function chord(t,ms,dur,vol){for(const m of ms)if(!samp('organ',m,t,{vol,dur,attack:.03,release:.5,out:sfxBus}))synthOrgan(t,m,dur,vol*.18,sfxBus)}
  function sfx(type){
    if(!init())return;unlock();
    if(window.JutorAudioGuard&&JutorAudioGuard.defer(ctx,()=>sfx(type)))return; /* 音效引擎醒了才播 */
    const t=ctx.currentTime+.01;
    switch(type){
      case 'tap':noiseHit(t,{freq:4200,q:3,vol:.14,decay:.016});tone(t,1600,1450,.045,.022);break;
      case 'lift':noiseHit(t,{freq:3000,q:2,vol:.06,decay:.02});break;
      case 'move':tock(t);break;
      case 'castle':tock(t);tock(t+.13,{pitch:.92,vol:.8});break;
      case 'slide':slide(t);break;
      case 'capture':clash(t);slice(t+.05,.9);break;
      case 'slam':{/* 將死砸棋：超低頻轟響＋大理石重擊＋全盤棋子跳動的連串碰撞 */const boom=ctx.createGain();boom.gain.value=1;boom.connect(sfxBus);const bs=ctx.createGain();bs.gain.value=.5;boom.connect(bs).connect(rev);
        tone(t,95,30,1.5,1.1,'sine',boom,.002);tone(t,190,55,.8,.45,'triangle',boom,.002);tone(t+.01,62,26,.85,1.4,'sine',boom,.004);
        noiseHit(t,{freq:2800,q:.7,vol:.9,decay:.09,out:boom});noiseHit(t,{freq:140,q:.5,vol:1.1,decay:.75,type:'lowpass',out:boom});
        tock(t,{pitch:.6,vol:1.6});clash(t,.8);for(let i=0;i<9;i++){const dt=.06+i*.05+Math.random()*.05;tock(t+dt,{pitch:.95+Math.random()*.5,vol:.5*Math.pow(.82,i)})}break}
      case 'promote':bell(t,[[81,0],[86,.09]],.32);break;
      case 'check':bell(t,[[86,0],[81,.02]],.55);tone(t,3300,3200,.06,.02);break;
      case 'wrong':tone(t,420,380,.16,.07,'triangle');tone(t+.12,360,320,.14,.08,'triangle');break;
      case 'lesson':bell(t,[[74,0],[78,.12],[81,.24]],.32);break;
      case 'win':loadSamples();chord(t,[50,62,66,69],.9,.22);chord(t+.55,[55,62,67,71],.9,.22);chord(t+1.1,[57,61,64,69],.9,.22);chord(t+1.65,[38,50,62,66,69,74],2.6,.26);bell(t+1.65,[[86,0],[81,.15],[78,.3]],.4);break;
      case 'lose':loadSamples();chord(t,[47,59,62,66],1.1,.2);chord(t+.8,[43,55,59,62],1.1,.2);chord(t+1.6,[42,54,57,61],2.4,.2);break;
      case 'draw':loadSamples();chord(t,[43,55,59,62],1,.2);chord(t+.8,[50,57,62,66],2.2,.2);break;
      default:noiseHit(t,{freq:3000,q:3,vol:.1,decay:.02});
    }}
  /* 預熱：頁面空閒時就先建好音效引擎（含殘響運算），第一次點畫面只要喚醒，不會卡一下 */
  try{const idle=window.requestIdleCallback||(f=>setTimeout(f,500));addEventListener('load',()=>idle(()=>{try{init()}catch(e){}},{timeout:2500}))}catch(e){}
  window.ChessAudio={sfx,music,unlock,tension,ctx:()=>ctx};
})();
