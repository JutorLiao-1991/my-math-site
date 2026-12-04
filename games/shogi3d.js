/* 鳩特將棋：3D 棋盤畫面層（three.js）。
   只負責「畫」與「點」：規則、電腦、存檔、持駒都在 shogi.html，切回 2D 時棋局不中斷。
   座標：一格寬 1；格子編號 sq = 列 × W + 行（列 0 在最遠端 z 最小，先手從 +z 那側看）。
   棋子是真正的五角楔形木駒：底邊厚、尖端薄，黃楊木紋加黑漆刻字；升變時整顆翻面露出背面的紅字。
   盤是榧木足付き盤：厚盤身、黑漆格線、四顆星點、四隻梔子形盤腳。 */
import * as THREE from './vendor/three/three.module.js';
import {RoomEnvironment} from './vendor/three/RoomEnvironment.js';

const ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2,easeIn=t=>t*t*t,easeOut=t=>1-Math.pow(1-t,3);
const clk=()=>performance.now()/(window.__SHOGI3D_SLOW||1);
const SERIF='"Hiragino Mincho ProN","Yu Mincho","Noto Serif TC","Noto Serif CJK TC","Songti TC","PMingLiU",serif';

/* ---------- 木紋：用畫布畫，不靠圖檔 ---------- */
function rnd(seed){let s=seed>>>0||1;return()=>((s=Math.imul(s^s>>>15,2246822507)^Math.imul(s^s>>>13,3266489909))>>>0)/4294967296}
function grain(x,w,h,o){const r=rnd(o.seed||7);const g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,o.c1);g.addColorStop(1,o.c2);x.fillStyle=g;x.fillRect(0,0,w,h);
  /* 柾目：沿長邊的細紋，偶爾一條深一點 */
  for(let i=0;i<o.lines;i++){const p=r()*(o.vertical?w:h),wd=.6+r()*2.2,a=o.alpha*(.4+r()*.9);x.strokeStyle=`rgba(${o.ink},${a})`;x.lineWidth=wd;x.beginPath();
    for(let t=0;t<=1.0001;t+=.05){const q=t*(o.vertical?h:w),wob=Math.sin(t*6.3+p*.03)*o.wave+Math.sin(t*17+p)*o.wave*.3;if(o.vertical)(t?x.lineTo:x.moveTo).call(x,p+wob,q);else (t?x.lineTo:x.moveTo).call(x,q,p+wob)}x.stroke()}
  /* 細小的木孔與光澤 */
  for(let i=0;i<o.dots;i++){x.fillStyle=`rgba(${o.ink},${.05+r()*.08})`;x.fillRect(r()*w,r()*h,1+r()*2,1+r()*4)}}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}

/* ---------- 棋盤上表面：榧木＋黑漆格線＋星點＋邊緣座標 ---------- */
function boardCanvas(W,M){const S=1024,u=S/(W+2*M),o=M*u,c=canvas(S,S),x=c.getContext('2d');
  grain(x,S,S,{c1:'#e4b96f',c2:'#d29e52',lines:260,alpha:.17,ink:'120,74,24',wave:5,vertical:true,dots:900,seed:11});
  const sh=x.createRadialGradient(S/2,S/2,S*.2,S/2,S/2,S*.75);sh.addColorStop(0,'rgba(255,240,200,.12)');sh.addColorStop(1,'rgba(90,50,10,.18)');x.fillStyle=sh;x.fillRect(0,0,S,S);
  x.strokeStyle='rgba(24,14,6,.92)';x.lineCap='square';
  for(let i=0;i<=W;i++){x.lineWidth=(i===0||i===W)?4.2:2.6;x.beginPath();x.moveTo(o+i*u,o);x.lineTo(o+i*u,o+W*u);x.stroke();x.beginPath();x.moveTo(o,o+i*u);x.lineTo(o+W*u,o+i*u);x.stroke()}
  x.fillStyle='rgba(24,14,6,.95)';if(W===9)for(const [a,b] of [[3,3],[3,6],[6,3],[6,6]]){x.beginPath();x.arc(o+a*u,o+b*u,u*.07,0,Math.PI*2);x.fill()}
  /* 座標：上緣的數字（由左到右 W…1）、右緣的漢字（一…） */
  const KJ='一二三四五六七八九';x.fillStyle='rgba(60,34,10,.62)';x.textAlign='center';x.textBaseline='middle';x.font=`600 ${Math.round(o*.5)}px ${SERIF}`;
  for(let i=0;i<W;i++){x.fillText(String(W-i),o+(i+.5)*u,o*.5);x.fillText(KJ[i],S-o*.5,o+(i+.5)*u)}
  return c}

/* ---------- 木駒的貼圖：正面黑字、背面紅字（升變後的字），可加「走法」小點 ---------- */
const HP={0:[50,15],1:[78,25],2:[87,58],3:[84,87],4:[50,89],5:[16,87],6:[13,58],7:[22,25],8:[34,17],9:[66,17]},ANG=[0,45,90,135,0,45,90,135];
function komaCanvas(ch,red,marks,promoted){const w=256,h=284,c=canvas(w,h),x=c.getContext('2d');
  grain(x,w,h,{c1:'#fbe9c2',c2:'#efd193',lines:70,alpha:.12,ink:'150,96,30',wave:2.2,vertical:true,dots:120,seed:ch.charCodeAt(0)});
  const big=ch.length>1;x.textAlign='center';x.textBaseline='middle';x.font=`900 ${big?92:150}px ${SERIF}`;
  const ty=h*.6;
  /* 漆字有一點厚度：先畫淡淡的陰影，再畫字 */
  const draw=(dx,dy,col)=>{x.fillStyle=col;if(big){x.fillText(ch[0],w/2+dx,h*.43+dy);x.fillText(ch[1],w/2+dx,h*.76+dy)}else x.fillText(ch,w/2+dx,ty+dy)};
  draw(2.5,3.5,'rgba(70,40,10,.35)');draw(0,0,red?'#b4231a':'#1b1209');
  if(!red&&!promoted){x.globalCompositeOperation='source-atop';const s=x.createLinearGradient(0,0,w,h);s.addColorStop(0,'rgba(255,255,255,.08)');s.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=s;x.fillRect(0,0,w,h);x.globalCompositeOperation='source-over'}
  if(marks){x.fillStyle='rgba(176,40,26,.85)';x.strokeStyle='rgba(176,40,26,.85)';
    for(const d of marks.step){const [px,py]=HP[d];x.beginPath();x.arc(px/100*w,py/100*h,d>7?9:11,0,Math.PI*2);x.fill()}
    for(const d of marks.slide){const [px,py]=HP[d];x.save();x.translate(px/100*w,py/100*h);x.rotate(ANG[d]*Math.PI/180);x.lineWidth=7;x.lineCap='round';x.beginPath();x.moveTo(-10,6);x.lineTo(0,-6);x.lineTo(10,6);x.moveTo(-10,-6);x.lineTo(0,-18);x.lineTo(10,-6);x.stroke();x.restore()}}
  return c}

/* ---------- 木駒幾何：五角形外框，底邊厚、尖端薄，上緣有小倒角 ---------- */
function komaGeometry(s){const w=.84*s,L=.93*s,hb=.25*s,ht=.17*s,bev=.035*s;
  const out=[[0,-L/2],[.34*w,-L/2+.14*L],[.5*w,L/2],[-.5*w,L/2],[-.34*w,-L/2+.14*L]];
  const cx=0,cz=out.reduce((a,p)=>a+p[1],0)/5,inner=out.map(([x,z])=>{const dx=x-cx,dz=z-cz,d=Math.hypot(dx,dz);return [x-dx/d*bev*1.2,z-dz/d*bev*1.2]});
  const H=z=>ht+(hb-ht)*((z+L/2)/L);
  const pos=[],uv=[],groups=[];let n=0;
  const tri=(a,b,c,ua,ub,uc)=>{pos.push(...a,...b,...c);uv.push(...ua,...ub,...uc);n+=3};
  const U=([x,z],mirror)=>[mirror?1-(x+w/2)/w:(x+w/2)/w,(L/2-z)/L];
  /* 上表面（材質 0） */
  let s0=n;for(let i=1;i<4;i++){const a=inner[0],b=inner[i+1],c=inner[i];tri([a[0],H(a[1]),a[1]],[b[0],H(b[1]),b[1]],[c[0],H(c[1]),c[1]],U(a),U(b),U(c))}groups.push([s0,n-s0,0]);
  /* 底面（材質 1，翻面後朝上，所以貼圖左右鏡像） */
  s0=n;for(let i=1;i<4;i++){const a=out[0],b=out[i],c=out[i+1];tri([a[0],0,a[1]],[b[0],0,b[1]],[c[0],0,c[1]],U(a,true),U(b,true),U(c,true))}groups.push([s0,n-s0,1]);
  /* 倒角與側面（材質 2） */
  s0=n;for(let i=0;i<5;i++){const j=(i+1)%5,A=out[i],B=out[j],a=inner[i],b=inner[j],yA=H(A[1])-bev,yB=H(B[1])-bev;
    const P=(p,y)=>[p[0],y,p[1]],len=Math.hypot(B[0]-A[0],B[1]-A[1]);
    tri(P(A,yA),P(B,yB),P(b,H(b[1])),[0,0],[len,0],[len,.06]);tri(P(A,yA),P(b,H(b[1])),P(a,H(a[1])),[0,0],[len,.06],[0,.06]);
    tri(P(A,0),P(B,0),P(B,yB),[0,0],[len,0],[len,.3]);tri(P(A,0),P(B,yB),P(A,yA),[0,0],[len,.3],[0,.3])}
  groups.push([s0,n-s0,2]);
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  for(const [st,c,m] of groups)g.addGroup(st,c,m);g.computeVertexNormals();g.userData={hb,w,L};return g}

export function create(host,opts={}){
  const W=opts.W||9,M=.38,HALF=W/2+M,PROMO=opts.promoOf||{},CH=opts.chars||{},BASE=opts.base||{},STEP=opts.step||{},SLIDE=opts.slide||{},SC=opts.scale||{};
  const wx=sq=>sq%W-(W-1)/2,wz=sq=>Math.floor(sq/W)-(W-1)/2;
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,opts.lowPower?1.25:2));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  const cv=renderer.domElement;cv.className='board3d';cv.setAttribute('aria-hidden','true');host.appendChild(cv);
  const scene=new THREE.Scene(),pmrem=new THREE.PMREMGenerator(renderer);scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;scene.environmentIntensity=.42;
  const camera=new THREE.PerspectiveCamera(30,1,.1,100);
  scene.add(new THREE.HemisphereLight(0xfff1dc,0x2a1d14,.6));
  const key=new THREE.DirectionalLight(0xffeccc,1.9);key.position.set(-6,9.5,5.5);key.castShadow=true;key.shadow.mapSize.set(1024,1024);Object.assign(key.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:1,far:30});key.shadow.bias=-.0008;scene.add(key);
  const rim=new THREE.DirectionalLight(0xc9d8ff,.45);rim.position.set(5,6,-7);scene.add(rim);
  const tex=c=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t};

  /* 盤：盤身、盤腳、地面陰影 */
  const TH=.9,bw=W+2*M;
  const sideC=canvas(512,128);grain(sideC.getContext('2d'),512,128,{c1:'#c99550',c2:'#b47c38',lines:90,alpha:.22,ink:'90,50,14',wave:3,vertical:false,dots:200,seed:5});
  const sideMat=new THREE.MeshStandardMaterial({map:tex(sideC),roughness:.55});
  const topMat=new THREE.MeshPhysicalMaterial({map:tex(boardCanvas(W,M)),roughness:.5,clearcoat:.18,clearcoatRoughness:.5});
  const slab=new THREE.Mesh(new THREE.BoxGeometry(bw,TH,bw),[sideMat,sideMat,topMat,sideMat,sideMat,sideMat]);slab.position.y=-TH/2;slab.castShadow=true;slab.receiveShadow=true;scene.add(slab);
  const legProfile=[[0,0],[.3,0],[.34,.05],[.26,.14],[.36,.26],[.3,.36],[.18,.42],[0,.42]].map(([r,y])=>new THREE.Vector2(r*W/9*1.25,y*W/9*1.6));
  const legG=new THREE.LatheGeometry(legProfile,28),legMat=new THREE.MeshStandardMaterial({color:0xa86e30,roughness:.5}),legH=.42*W/9*1.6;
  for(const [a,b] of [[-1,-1],[1,-1],[-1,1],[1,1]]){const l=new THREE.Mesh(legG,legMat);l.position.set(a*(bw/2-.95*W/9),-TH-legH,b*(bw/2-.95*W/9));l.castShadow=true;scene.add(l)}
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(40,40),new THREE.ShadowMaterial({opacity:.38}));floor.rotation.x=-Math.PI/2;floor.position.y=-TH-legH;floor.receiveShadow=true;scene.add(floor);

  /* 木駒：每種棋子一個幾何（大小依種類），貼圖依字與「走法」開關快取 */
  const geos={},texCache={},sideKoma=new THREE.MeshStandardMaterial({color:0xf0d29a,roughness:.48}),plainBack=new THREE.MeshStandardMaterial({color:0xf3dcaa,roughness:.5});
  const geoOf=ty=>geos[ty]||(geos[ty]=komaGeometry(SC[ty]||.9));
  let marksOn=!!opts.hints;
  function faceMat(ch,red,marks,promoted){const k=ch+'|'+(red?1:0)+'|'+(marks?JSON.stringify(marks):'');if(!texCache[k])texCache[k]=new THREE.MeshStandardMaterial({map:tex(komaCanvas(ch,red,marks,promoted)),roughness:.42,metalness:0});return texCache[k]}
  const charOf=(ty,owner)=>ty===8?(owner>0?'玉':'王'):CH[ty]||'?';
  const marksOf=ty=>marksOn?{step:STEP[ty]||[],slide:SLIDE[ty]||[]}:null;
  /* 一顆棋子：上面是現在的字；底面是「翻面後」的字（沒升變的棋子才有紅字背面） */
  function komaMesh(v){const owner=v>0?1:-1,ty=Math.abs(v),base=BASE[ty]||ty,promoted=ty!==base,up=PROMO[base];
    const top=faceMat(charOf(ty,owner),promoted,marksOf(ty),promoted),bottom=promoted?faceMat(charOf(base,owner),false,marksOf(base)):(up?faceMat(CH[up],true,marksOf(up),true):ty===8?faceMat('投了',false,null,true):plainBack);
    const m=new THREE.Mesh(geoOf(base),[top,bottom,sideKoma]);m.castShadow=true;m.receiveShadow=true;
    const g=new THREE.Group();g.add(m);g.rotation.y=owner>0?0:Math.PI;g.userData.v=v;return g}

  /* 標示：上一步、選取、可走、可吃、王手、提示 */
  const flat=(geo,color,op)=>{const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color,transparent:true,opacity:op,depthWrite:false}));m.rotation.x=-Math.PI/2;m.renderOrder=2;return m};
  const sqG=new THREE.PlaneGeometry(.97,.97),dotG=new THREE.CircleGeometry(.13,32),ringG=new THREE.RingGeometry(.4,.48,4,1,Math.PI/4),goalG=new THREE.RingGeometry(.4,.48,40);
  const glowTex=(()=>{const c=canvas(128,128),x=c.getContext('2d'),g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,59,34,1)');g.addColorStop(.35,'rgba(255,59,34,.7)');g.addColorStop(1,'rgba(255,59,34,0)');x.fillStyle=g;x.fillRect(0,0,128,128);return new THREE.CanvasTexture(c)})();
  const pieces=new THREE.Group(),marks=new THREE.Group(),temps=new THREE.Group();scene.add(pieces,marks,temps);
  let state=null,dirty=true,view=1,yaw=0,camAnim=null,anims=[],raf=0,perf=null,prev=new Map(),hidden=new Set(),inflight=new Map();/* inflight：還在飛的棋子要落到哪一格（落地前那格不畫正式棋子） */

  /* 依棋子編號比對前後局面：移動的棋子飛過去、打入的從上方落下、被吃的飛向對方的駒台 */
  function update(s){state=s;if(!!s.hints!==marksOn){marksOn=!!s.hints}
    const b=s.board,ids=s.ids,now=new Map();for(let sq=0;sq<W*W;sq++){const v=b[sq];if(v)now.set(ids[sq]||-(sq+1),{sq,v})}
    let moved=[],dropped=[],captured=[];
    if(s.animate!==false&&prev.size){for(const [pid,o] of now){const p=prev.get(pid);if(!p)dropped.push([pid,o]);else if(p.sq!==o.sq||p.v!==o.v)moved.push([pid,p,o])}for(const [pid,p] of prev)if(!now.has(pid))captured.push([pid,p])}
    if(moved.length+dropped.length>2||captured.length>1){moved=[];dropped=[];captured=[]}
    const start=clk(),fly=sq=>inflight.set(sq,(inflight.get(sq)||0)+1);
    /* 吃子（跟象棋同樣的手感）：吃的駒飛到對方正上方停一下再壓下，壓下瞬間才把被吃的駒撞飛進自己的駒台 */
    const capAt=new Map(captured.map(([pid,p])=>[p.sq,p]));
    for(const [pid,p,o] of moved){fly(o.sq);const cp=capAt.get(o.sq),land=animMove(p,o,start,!!cp);if(cp){capAt.delete(o.sq);animCapture(cp,start+land,o.sq)}}
    for(const [pid,o] of dropped){fly(o.sq);animDrop(o,start)}
    hidden=new Set(inflight.keys());
    for(const [,p] of capAt)animCapture(p,start+260);
    if(arr)for(const q of arr.pending)hidden.add(q);else if(s.arranging)for(const [,o] of now)hidden.add(o.sq);
    if(s.mate){const k=s.mate.to+':'+s.mate.king;if(!mateFx||mateFx.key!==k)startMate(s.mate,Math.sign(s.board[s.mate.king])||1,s.board[s.mate.to])}else mateFx=null;
    prev=now;build();
    if(s.view!==view)setView(s.view,!!s.animateView);if(s.cam)setCam(s.cam,true);dirty=true;kick()}
  function build(){const s=state;if(!s)return;pieces.clear();marks.clear();const b=s.board;
    for(let sq=0;sq<W*W;sq++){const v=b[sq];if(!v||hidden.has(sq))continue;const g=komaMesh(v);g.position.set(wx(sq),0,wz(sq));g.userData.sq=sq;pieces.add(g)}
    const at=(m,sq,y=.004)=>{m.position.set(wx(sq),y,wz(sq));marks.add(m)};
    if(s.last)for(const q of s.last)if(q>=0)at(flat(sqG,0xffc24a,.34),q,.003);
    if(s.selected>=0)at(flat(sqG,0x3f8fe0,.42),s.selected,.0035);
    for(const q of s.targets||[]){if(b[q])at(flat(ringG,0xd8402f,.95),q,.3);else at(flat(dotG,0x2a6fd6,.85),q,.006)}
    if(s.checked>=0){const m=new THREE.Mesh(new THREE.PlaneGeometry(1.3,1.3),new THREE.MeshBasicMaterial({map:glowTex,transparent:true,depthWrite:false,opacity:.85}));m.rotation.x=-Math.PI/2;m.renderOrder=3;at(m,s.checked,.008)}
    if(s.goal>=0)at(flat(goalG,0x3fbf9a,.95),s.goal,.31);
    dirty=true}
  function settle(sq){const n=(inflight.get(sq)||0)-1;if(n>0)inflight.set(sq,n);else inflight.delete(sq);hidden.delete(sq);if(inflight.has(sq))hidden.add(sq);build()}
  function tmp(v,x,z){const g=komaMesh(v);g.position.set(x,0,z);temps.add(g);return g}
  /* 走子：拿起、滑過去、落下；升變時在空中翻面 */
  function animMove(p,o,t0,cap){const base=Math.abs(p.v),flip=Math.abs(o.v)!==base,g=tmp(p.v,wx(p.sq),wz(p.sq)),fx=wx(p.sq),fz=wz(p.sq),tx=wx(o.sq),tz=wz(o.sq),dist=Math.hypot(tx-fx,tz-fz);
    /* 吃子時：抬高、飛到對方正上方停一下、再壓下（travel → hover → drop）；一般走子照舊 */
    const lift=cap||flip?.75:.28+.04*dist,travel=cap?300+65*Math.min(dist,7)+(flip?260:0):320+70*Math.min(dist,6)+(flip?260:0),hover=cap?110:0,drop=cap?120:0,dur=Math.round(travel+hover+drop);
    anims.push({t0,dur,target:o.sq,g,v:p.v,fromX:fx,fromZ:fz,step(q){const ms=q*dur,qt=Math.min(1,ms/travel),e=ease(qt);
      if(!cap)g.position.set(fx+(tx-fx)*e,lift*Math.sin(Math.PI*Math.min(1,qt*1.05)),fz+(tz-fz)*e);
      else if(ms<travel)g.position.set(fx+(tx-fx)*e,lift*Math.sin(Math.PI/2*Math.min(1,qt*1.6)),fz+(tz-fz)*e);
      else if(ms<travel+hover)g.position.set(tx,lift+.12*Math.sin(Math.PI*(ms-travel)/hover),tz);
      else{const u=(ms-travel-hover)/drop;g.position.set(tx,lift*(1-u*u),tz)}
      if(flip){const f=Math.min(1,Math.max(0,(qt-.12)/.62)),e2=ease(f),hb=geoOf(base).userData.hb;g.children[0].rotation.z=Math.PI*e2;g.children[0].position.y=hb*e2+hb*.6*Math.sin(Math.PI*e2)}},
      end(){temps.remove(g);if(cap)opts.onCapture?.();settle(o.sq);if(flip)sparkle(o.sq)}});
    return dur}
  /* 打入：從上方落下，輕輕一頓 */
  function animDrop(o,t0){const g=tmp(o.v,wx(o.sq),wz(o.sq));g.position.y=1.4;
    anims.push({t0,dur:380,target:o.sq,g,v:o.v,drop:true,step(q){g.position.y=1.4*(1-easeIn(q));g.rotation.x=(1-q)*.25*(o.v>0?1:-1)},end(){temps.remove(g);settle(o.sq)}})}
  /* 被吃：在原地等吃的駒壓下來，被撞得彈起、空中翻滾，飛進吃子那方的駒台（右手邊），淡出 */
  function animCapture(p,t0,at){const capt=p.v>0?-1:1,g=tmp(p.v,wx(p.sq),wz(p.sq)),fx=wx(p.sq),fz=wz(p.sq),tx=capt*(HALF+.9),tz=capt*(HALF-1.2),sx=tx>fx?1:-1;
    g.traverse(o=>{if(o.isMesh){o.material=o.material.map(m=>{const c=m.clone();c.transparent=true;return c})}});
    anims.push({t0,dur:720,capAt:at,g,step(q){const e=easeOut(q);g.position.set(fx+(tx-fx)*e,1.1*Math.sin(Math.PI*Math.min(1,q*1.3))+.05,fz+(tz-fz)*e);g.rotation.y=(p.v>0?0:Math.PI)+Math.PI*e;g.children[0].rotation.z=sx*Math.PI*1.6*e;g.children[0].material.forEach(m=>m.opacity=q<.55?1:1-(q-.55)/.45)},end(){temps.remove(g)}})}
  /* ---------- 開局排駒（大橋流）：先玉，再由中央往兩側、左先右後（金、銀、桂、香），接著角、飛，最後九枚步從中央往外；雙方同時排 ---------- */
  let arr=null;
  function arrange(done){const s=state;if(!s){done&&done();return}const b=s.board,c=(W-1)/2,list={1:[],[-1]:[]};
    for(let sq=0;sq<W*W;sq++){const v=b[sq];if(!v)continue;const o=v>0?1:-1,x=sq%W,y=Math.floor(sq/W),rank=o>0?W-1-y:y,lx=o>0?x:W-1-x;list[o].push({sq,v,k:rank*100+Math.abs(lx-c)*2+(lx<c?0:1)})}
    for(const o of [1,-1])list[o].sort((a,b2)=>a.k-b2.k);
    const n=Math.max(list[1].length,list[-1].length),gap=170,t0=clk()+250;arr={pending:new Set([...list[1],...list[-1]].map(e=>e.sq)),done,items:[]};hidden=new Set(arr.pending);build();
    for(let i=0;i<n;i++)for(const o of [1,-1]){const e=list[o][i];if(!e)continue;const it={t0:t0+i*gap,dur:300,arr:true,g:null,
      step(q){if(!this.g){this.g=tmp(e.v,wx(e.sq),wz(e.sq))}const back=o>0?1:-1;this.g.position.set(wx(e.sq),.55*(1-easeIn(q))+.02*Math.sin(Math.PI*q),wz(e.sq)+back*.35*(1-easeOut(q)))},
      end(){if(this.g)temps.remove(this.g);if(!arr)return;arr.pending.delete(e.sq);settle(e.sq);if(o===1)opts.onTap?.();if(!arr.pending.size){const d=arr.done;arr=null;d&&d()}}};anims.push(it)}
    kick()}
  function skipArrange(){if(!arr)return false;for(const a of anims.slice())if(a.arr){if(a.g)temps.remove(a.g);anims.splice(anims.indexOf(a),1)}const d=arr.done;arr=null;hidden=new Set();build();opts.onTap?.();d&&d();return true}

  /* ---------- 將死：最後一手的棋子緩緩升高（打入的從持駒那側一邊移上盤一邊升高），再加速甩下；
     落下瞬間全盤棋子原地上下彈跳、畫面上下猛震、木屑與塵圈散開，配重重的駒音；之後輸方玉將後滑翻面（投了） ---------- */
  let mateFx=null,shake=0;
  const RISE=1750,FALL=190,HIT=RISE+FALL,PEAK=3.5;
  const chipTex=(()=>{const c=canvas(64,64),x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,236,200,1)');g.addColorStop(1,'rgba(255,236,200,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)})();
  function startMate(m,owner,v){const now=clk(),to=m.to,mover=v>0?1:-1;let fx=wx(to),fz=wz(to),fy=0;
    /* 接手還在飛的最後一手：從它目前的位置開始；打入的從持駒那一側（盤外）開始 */
    const a=anims.find(x=>x.target===to);
    /* 被吃的駒等最後一下砸下才被撞飛 */
    for(const c of anims)if(c.capAt===to)c.t0=now+HIT;
    if(a){anims.splice(anims.indexOf(a),1);if(a.g){fx=a.g.position.x;fz=a.g.position.z;fy=a.g.position.y;temps.remove(a.g)}if(a.drop){fx=wx(to)*.5+mover*1.6;fz=mover*(HALF+.9);fy=.2}}
    else{inflight.set(to,(inflight.get(to)||0)+1);hidden.add(to)}
    const g=tmp(v,fx,fz);g.position.y=fy;const tz=wz(to),vd=view===1?1:-1,c=tz*vd;
    /* 升高時往看棋的人這側靠：越靠對面的格子拉得越多，升到最高也不會跑出畫面上緣 */
    const pz=camName==='top'?tz*.8:vd*(c<-1.1?-1.1+(c+1.1)*.15:c);
    mateFx={key:to+':'+m.king,to,king:m.king,owner,t0:now,hit:false,g,fx,fy,fz,tx:wx(to),tz,pz,mover};opts.onMate?.()}
  function impact(sq){const x=wx(sq),z=wz(sq),now=clk();opts.onSlam?.();
    const ring=new THREE.Mesh(new THREE.RingGeometry(.46,.62,56),new THREE.MeshBasicMaterial({color:0xfff0c8,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));ring.rotation.x=-Math.PI/2;ring.position.set(x,.02,z);temps.add(ring);
    anims.push({t0:now,dur:700,step(p){const s2=1+6*easeOut(p);ring.scale.set(s2,s2,1);ring.material.opacity=.9*(1-p)},end(){temps.remove(ring)}});
    const dust=new THREE.Mesh(new THREE.CircleGeometry(1,48),new THREE.MeshBasicMaterial({color:0x6b4318,transparent:true,depthWrite:false}));dust.rotation.x=-Math.PI/2;dust.position.set(x,.015,z);temps.add(dust);
    anims.push({t0:now,dur:900,step(p){const s2=.4+2.6*easeOut(p);dust.scale.set(s2,s2,1);dust.material.opacity=.35*(1-p)},end(){temps.remove(dust)}});
    const cnt=70,pos=new Float32Array(cnt*3),vel=[];for(let i=0;i<cnt;i++){pos.set([x,.05,z],i*3);const a=Math.random()*Math.PI*2,sp=1.6+Math.random()*3.2;vel.push([Math.cos(a)*sp,1.6+Math.random()*3.4,Math.sin(a)*sp])}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));const pm=new THREE.PointsMaterial({color:0xd0954a,size:.085,map:chipTex,transparent:true,depthWrite:false}),pts=new THREE.Points(geo,pm);temps.add(pts);
    anims.push({t0:now,dur:950,step(p){const t=p*.95,a=geo.attributes.position;for(let i=0;i<cnt;i++){const v=vel[i];a.setXYZ(i,x+v[0]*t,Math.max(0,.05+v[1]*t-7*t*t),z+v[2]*t)}a.needsUpdate=true;pm.opacity=1-p*p},end(){temps.remove(pts);geo.dispose()}});
    shake=now}
  function applyMate(now){if(!mateFx)return false;const f=mateFx,t=now-f.t0,find=sq=>pieces.children.find(o=>o.userData.sq===sq);
    /* 1. 緩緩升高（同時移到目標格上方，往後仰）→ 2. 加速甩下 */
    /* 升得慢又高：頂點稍微偏向盤中央，靠邊的格子也不會升出畫面；到頂後幾乎停住一瞬，再重重甩下 */
    if(f.g){if(t<RISE){const q=t/RISE,e=q<.85?ease(q/.85):1,hov=q<.85?0:.06*Math.sin((q-.85)/.15*Math.PI);f.g.position.set(f.fx+(f.tx-f.fx)*e,f.fy+(PEAK-f.fy)*e+hov,f.fz+(f.pz-f.fz)*e);f.g.children[0].rotation.x=.6*e*f.mover}
      else if(t<HIT){const u=(t-RISE)/FALL,c=u*u*u;f.g.position.set(f.tx,PEAK*(1-c),f.pz+(f.tz-f.pz)*c);f.g.children[0].rotation.x=.6*(1-u)*f.mover}
      else{temps.remove(f.g);f.g=null;settle(f.to)}}
    if(t>=HIT&&!f.hit){f.hit=true;impact(f.to)}
    /* 3. 全盤棋子原地彈跳：離落點越近跳越高、越早跳 */
    if(f.hit){const tx=wx(f.to),tz=wz(f.to);for(const o of pieces.children){const sq=o.userData.sq;if(sq===f.king)continue;const d=Math.hypot(wx(sq)-tx,wz(sq)-tz),lt=t-HIT-d*28;
      if(lt>0&&lt<900){const h=(.55-.035*Math.min(d,9))*Math.exp(-lt/230);o.position.y=Math.abs(Math.sin(lt/900*Math.PI*4.2))*h;o.rotation.z=Math.sin(lt*.05+sq)*.06*Math.exp(-lt/250)}else{o.position.y=0;o.rotation.z=0}}}
    /* 4. 輸方玉將：被震得比其他棋子高三倍，在空中不停翻面旋轉，最後背面朝上落下——背面寫著「投了」 */
    const k=find(f.king);if(k){const d=Math.hypot(wx(f.king)-wx(f.to),wz(f.king)-wz(f.to)),lt=t-HIT-d*28,FLY=1150;
      if(lt<=0){k.position.set(wx(f.king),0,wz(f.king));k.rotation.set(0,f.owner>0?0:Math.PI,0);k.children[0].rotation.set(0,0,0);k.children[0].position.y=0}
      else{const u=Math.min(1,lt/FLY),H=3*(.55-.035*Math.min(d,9)),hb=k.children[0].geometry.userData.hb,back=f.owner>0?1:-1,room=Math.max(0,Math.min(.35,HALF-.5-Math.abs(wz(f.king))));
        /* 拋物線飛起，落地後再小彈兩下 */
        const y=u<.82?H*Math.sin(Math.PI*u/.82):H*.09*Math.abs(Math.sin((u-.82)/.18*Math.PI*2))*(1-u)/.18;
        const spin=easeOut(Math.min(1,u/.82)),flip=Math.PI*5*spin;   /* 翻兩圈半＝最後背面朝上 */
        /* 飛行中往盤中央偏一點，免得靠邊的玉飛出畫面；落下時轉成讓看棋的人讀得到「投了」的方向 */
        const arc=Math.sin(Math.PI*Math.min(1,u/.82)),kz=wz(f.king),toC=-Math.sign(kz)*Math.min(1.4,Math.abs(kz))*arc,y0=f.owner>0?0:Math.PI,yT=view===1?0:Math.PI;
        k.position.set(wx(f.king),y,kz+toC+back*room*spin);k.rotation.set(0,y0+((yT-y0)+Math.PI*4)*spin,0);
        k.children[0].rotation.set(.35*Math.sin(spin*Math.PI*3)*(1-spin),0,flip);k.children[0].position.y=hb*(1-Math.cos(flip))/2}}
    return t<HIT+1700}
  /* 升變的光點 */
  function sparkle(sq){const cnt=22,x=wx(sq),z=wz(sq),pos=new Float32Array(cnt*3),seed=[];for(let i=0;i<cnt;i++){seed.push({a:Math.random()*Math.PI*2,r:.2+Math.random()*.25,v:.8+Math.random()});pos.set([x,0,z],i*3)}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));const pm=new THREE.PointsMaterial({color:0xffd27a,size:.07,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}),pts=new THREE.Points(geo,pm);temps.add(pts);
    anims.push({t0:clk(),dur:900,step(q){const a=geo.attributes.position;for(let i=0;i<cnt;i++){const d=seed[i],ang=d.a+q*3.5;a.setXYZ(i,x+Math.cos(ang)*d.r,.1+d.v*q,z+Math.sin(ang)*d.r)}a.needsUpdate=true;pm.opacity=1-q},end(){temps.remove(pts);geo.dispose()}})}

  /* 相機：「斜視」從自己這一側斜看；「俯瞰」幾乎正上方。翻轉時繞盤轉半圈 */
  const CAMS={oblique:{h:14,r:11.2,ty:-.9,tz:.7},top:{h:18,r:3,ty:-.2,tz:.2}},fitK={oblique:1,top:1};
  let camName=opts.cam==='top'?'top':'oblique',camMix=null;
  function camParams(){const b={...CAMS[camName],k:fitK[camName]};if(!camMix)return b;const a={...CAMS[camMix.from],k:fitK[camMix.from]},t=camMix.e,o={};for(const k in b)o[k]=a[k]+(b[k]-a[k])*t;return o}
  function placeCam(){const c=camParams(),s=W/9,sp=shake?Math.max(0,1-(clk()-shake)/620):0,j=sp?.05*sp*Math.sin(clk()*.11):0,j2=sp?.55*sp*sp*Math.sin(clk()*.075):0;if(shake&&!sp)shake=0;camera.position.set(Math.sin(yaw)*c.r*c.k*s+j,c.h*c.k*s+j2,Math.cos(yaw)*c.r*c.k*s);camera.lookAt(Math.sin(yaw)*c.tz*s+j,c.ty*s+j2,Math.cos(yaw)*c.tz*s)}
  function fit(){const sy=yaw,sn=camName,sm=camMix,v=new THREE.Vector3();yaw=0;camMix=null;
    for(const name of Object.keys(CAMS)){camName=name;for(let i=0;i<6;i++){placeCam();camera.updateMatrixWorld();let mx=0,my=0;
      for(const [x,y,z] of [[-HALF,0,-HALF],[HALF,0,-HALF],[-HALF,-TH,HALF],[HALF,-TH,HALF],[0,.3,-HALF]]){v.set(x,y,z).project(camera);mx=Math.max(mx,Math.abs(v.x));my=Math.max(my,Math.abs(v.y))}
      fitK[name]*=Math.max(mx/.97,my/.95)}}
    yaw=sy;camName=sn;camMix=sm}
  function setCam(name,animate=true){name=name==='top'?'top':'oblique';if(name===camName)return;camMix=animate?{from:camName,t0:clk(),dur:700,e:0}:null;camName=name;dirty=true;kick()}
  function setView(v,animate){view=v;const target=v===1?0:Math.PI;if(!animate){yaw=target;camAnim=null;dirty=true;return}camAnim={from:yaw,to:yaw+Math.PI,t0:clk(),dur:800};kick()}

  /* 點擊：木駒是扁的，直接算出點到哪一格 */
  const ray=new THREE.Raycaster(),ndc=new THREE.Vector2(),hit=new THREE.Vector3();let down=null;
  function pick(e){const r=cv.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ndc,camera);
    for(const y of [.2,0]){if(ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-y),hit)){const c=Math.floor(hit.x+W/2),rr=Math.floor(hit.z+W/2);if(c>=0&&c<W&&rr>=0&&rr<W){const sq=rr*W+c;if(y===0||state?.board?.[sq])return sq}}}return -1}
  cv.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY}});
  cv.addEventListener('pointerup',e=>{if(!down)return;const moved=Math.hypot(e.clientX-down.x,e.clientY-down.y);down=null;if(moved>12)return;if(skipArrange())return;opts.onPick?.(pick(e),e)});

  function resize(){const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();fit();dirty=true;kick()}
  const ro=new ResizeObserver(resize);ro.observe(host);
  function frame(){clearTimeout(wd);const now=clk();raf=0;let busy=false;
    if(camMix){const p=Math.min(1,(now-camMix.t0)/camMix.dur);camMix.e=ease(p);if(p>=1)camMix=null;busy=true}
    if(camAnim){const p=Math.min(1,(now-camAnim.t0)/camAnim.dur);yaw=camAnim.from+(camAnim.to-camAnim.from)*ease(p);if(p>=1){yaw=view===1?0:Math.PI;camAnim=null}busy=true}
    if(applyMate(now))busy=true;if(shake)busy=true;
    for(const a of anims.slice()){if(now<a.t0){busy=true;continue}const p=Math.min(1,(now-a.t0)/a.dur);try{a.step(p);if(p>=1){anims.splice(anims.indexOf(a),1);a.end()}else busy=true}catch(e){const i=anims.indexOf(a);if(i>=0)anims.splice(i,1);busy=true;dirty=true;console.error(e)}}
    placeCam();renderer.render(scene,camera);dirty=false;
    if(perf){perf.frames.push(now);if(perf.frames.length>=perf.n){const f=perf.frames,avg=(f.at(-1)-f[0])/(f.length-1),cb=perf.cb;perf=null;cb(avg)}else busy=true}
    /* 動畫結束時可能接著開始下一段（例如被吃的子被撞飛），還有動畫在排就要繼續跑，不然會停在半路直到下一次點擊 */
    if(busy||dirty||anims.length)kick()}
  /* 保險：有些手機偶爾會漏掉畫面更新（requestAnimationFrame 沒回來），動畫就卡在半路；超過 0.25 秒沒更新就主動補一格 */
  let wd=0;function kick(){if(!raf)raf=requestAnimationFrame(frame);clearTimeout(wd);wd=setTimeout(()=>{if(document.hidden)return;if(raf){cancelAnimationFrame(raf);raf=0}frame()},250)}
  function perfTest(cb,n=45){perf={frames:[],n,cb};kick()}
  function destroy(){cancelAnimationFrame(raf);clearTimeout(wd);ro.disconnect();renderer.dispose();pmrem.dispose();cv.remove()}
  function screenOf(sq){placeCam();camera.updateMatrixWorld();const v=new THREE.Vector3(wx(sq),0,wz(sq)).project(camera),r=cv.getBoundingClientRect();return {x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height}}
  resize();
  /* 預熱：頁面空閒時先把之後才會出現的特效（標示、光暈、衝擊波、木屑火花）的著色器與貼圖準備好，第一次出現時不會卡一下 */
  function warmUp(list){const g=new THREE.Group();for(const o of list){o.position.set(0,-40,0);o.traverse(c=>{c.frustumCulled=false});g.add(o)}scene.add(g);
    const fin=()=>{try{renderer.render(scene,camera)}catch(e){}scene.remove(g);g.traverse(o=>{if(o.geometry)o.geometry.dispose()});dirty=true;kick()};
    try{(renderer.compileAsync?renderer.compileAsync(scene,camera):Promise.resolve()).then(fin,fin)}catch(e){fin()}}
  const wPts=(m)=>{const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(3),3));return new THREE.Points(geo,m)};
  const wQuad=m=>new THREE.Mesh(new THREE.PlaneGeometry(.1,.1),m);
  (window.requestIdleCallback||(f=>setTimeout(f,400)))(()=>warmUp([wQuad(new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.5,depthWrite:false})),wQuad(new THREE.MeshBasicMaterial({map:glowTex,transparent:true,depthWrite:false})),wQuad(new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending})),wPts(new THREE.PointsMaterial({color:0xd0954a,size:.085,map:chipTex,transparent:true,depthWrite:false})),wPts(new THREE.PointsMaterial({color:0xffd27a,size:.07,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}))]),{timeout:1500});
  return {update,arrange,skipArrange,get arranging(){return !!arr},setView,setCam,perfTest,destroy,canvas:cv,resize,screenOf,W}
}
