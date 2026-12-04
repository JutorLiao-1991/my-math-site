/* 鳩特象棋：3D 棋盤畫面層（three.js）。
   只負責「畫」與「點」：規則、電腦、存檔都在 xiangqi.js，切回 2D 時棋局不中斷。
   座標：棋子站在交叉點上，一路寬 1；點編號 sq = 線 × 9 + 路（線 0 在最遠端 z 最小，紅方從 +z 那側看）。
   棋子是象牙質感的圓餅：側面有倒角，正面刻字填紅漆／墨漆；將帥背面刻著「敗」。
   盤是木紋厚盤：墨線、九宮斜線、楚河漢界、炮位兵位的花記。 */
import * as THREE from './vendor/three/three.module.js';
import {RoomEnvironment} from './vendor/three/RoomEnvironment.js';

const ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2,easeIn=t=>t*t*t,easeOut=t=>1-Math.pow(1-t,3);
const clk=()=>performance.now()/(window.__XQ3D_SLOW||1);
const KAI='"LXGW WenKai TC","Kaiti TC","BiauKai","DFKai-SB","STKaiti","KaiTi","Noto Serif TC","Noto Serif CJK TC","PMingLiU",serif';
const NAMES={1:['帥','將'],2:['仕','士'],3:['相','象'],4:['傌','馬'],5:['俥','車'],6:['炮','包'],7:['兵','卒']};
export const FIN={RISE:1750,FALL:190,FLY:1150};FIN.HIT=FIN.RISE+FIN.FALL;FIN.END=FIN.HIT+1750;

function rnd(seed){let s=seed>>>0||1;return()=>((s=Math.imul(s^s>>>15,2246822507)^Math.imul(s^s>>>13,3266489909))>>>0)/4294967296}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
/* 木紋：用畫布畫，不靠圖檔 */
function grain(x,w,h,o){const r=rnd(o.seed||7);const g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,o.c1);g.addColorStop(1,o.c2);x.fillStyle=g;x.fillRect(0,0,w,h);
  for(let i=0;i<o.lines;i++){const p=r()*(o.vertical?w:h),wd=.6+r()*2.2,a=o.alpha*(.4+r()*.9);x.strokeStyle=`rgba(${o.ink},${a})`;x.lineWidth=wd;x.beginPath();
    for(let t=0;t<=1.0001;t+=.05){const q=t*(o.vertical?h:w),wob=Math.sin(t*6.3+p*.03)*o.wave+Math.sin(t*17+p)*o.wave*.3;if(o.vertical)(t?x.lineTo:x.moveTo).call(x,p+wob,q);else (t?x.lineTo:x.moveTo).call(x,q,p+wob)}x.stroke()}
  for(let i=0;i<o.dots;i++){x.fillStyle=`rgba(${o.ink},${.05+r()*.08})`;x.fillRect(r()*w,r()*h,1+r()*2,1+r()*4)}}

/* ---------- 盤面：木紋、墨線、九宮、楚河漢界、花記、路數（字朝向看棋的人） ---------- */
const M=1,BW=8+2*M,BD=9+2*M;
function boardCanvas(view){const S=1024,u=S/BW,H=Math.round(BD*u),o=M*u,c=canvas(S,H),x=c.getContext('2d');
  grain(x,S,H,{c1:'#eecb8a',c2:'#ddb06a',lines:240,alpha:.16,ink:'120,74,24',wave:6,vertical:true,dots:800,seed:23});
  const sh=x.createRadialGradient(S*.42,H*.38,S*.15,S/2,H/2,S*.8);sh.addColorStop(0,'rgba(255,244,214,.16)');sh.addColorStop(1,'rgba(90,50,10,.2)');x.fillStyle=sh;x.fillRect(0,0,S,H);
  const X=i=>o+i*u,Y=j=>o+j*u;x.strokeStyle='rgba(60,34,12,.9)';x.lineCap='square';
  const L=(a,b,c2,d,w)=>{x.lineWidth=w;x.beginPath();x.moveTo(a,b);x.lineTo(c2,d);x.stroke()};
  for(let j=0;j<10;j++)L(X(0),Y(j),X(8),Y(j),2.6);
  for(let i=0;i<9;i++){if(i===0||i===8)L(X(i),Y(0),X(i),Y(9),2.6);else{L(X(i),Y(0),X(i),Y(4),2.6);L(X(i),Y(5),X(i),Y(9),2.6)}}
  L(X(3),Y(0),X(5),Y(2),2.4);L(X(5),Y(0),X(3),Y(2),2.4);L(X(3),Y(7),X(5),Y(9),2.4);L(X(5),Y(7),X(3),Y(9),2.4);
  x.lineWidth=5;x.strokeRect(X(0)-u*.16,Y(0)-u*.16,8*u+u*.32,9*u+u*.32);
  /* 炮位、兵位的花記 */
  const mark=(i,j)=>{const g=u*.08,l=u*.2;x.lineWidth=2.2;for(const sx of [-1,1]){if(i+sx<0||i+sx>8)continue;for(const sy of [-1,1]){const cx=X(i)+sx*g,cy=Y(j)+sy*g;x.beginPath();x.moveTo(cx+sx*l,cy);x.lineTo(cx,cy);x.lineTo(cx,cy+sy*l);x.stroke()}}};
  for(const [i,j] of [[1,2],[7,2],[1,7],[7,7],[0,3],[2,3],[4,3],[6,3],[8,3],[0,6],[2,6],[4,6],[6,6],[8,6]])mark(i,j);
  /* 字：盤面朝向看棋的人（黑方視角就整張轉 180°） */
  x.save();if(view!==1){x.translate(S,H);x.rotate(Math.PI)}
  x.fillStyle='rgba(96,56,20,.82)';x.textAlign='center';x.textBaseline='middle';x.font=`700 ${Math.round(u*.62)}px ${KAI}`;
  const river=view===1?['楚　河','漢　界']:['楚　河','漢　界'];x.fillText(river[0],X(2),Y(4.5));x.fillText(river[1],X(6),Y(4.5));
  x.fillStyle='rgba(70,40,12,.66)';x.font=`700 ${Math.round(o*.42)}px ${KAI}`;
  const cn=['九','八','七','六','五','四','三','二','一'],an=['1','2','3','4','5','6','7','8','9'],bottom=view===1?cn:an,top=view===1?an:cn;
  for(let i=0;i<9;i++){x.fillText(top[i],X(i),o*.42);x.fillText(bottom[i],X(i),H-o*.42)}
  x.restore();return c}

/* ---------- 象牙棋子：正面刻字（紅漆／墨漆），背面素面；將帥背面刻「敗」 ---------- */
function ivory(x,w,seed){const r=rnd(seed),g=x.createRadialGradient(w*.4,w*.34,w*.05,w/2,w/2,w*.56);g.addColorStop(0,'#fff8e8');g.addColorStop(.6,'#f5e8cc');g.addColorStop(1,'#e4cfa4');x.fillStyle=g;x.fillRect(0,0,w,w);
  /* 象牙的細緻年輪與紋理 */
  for(let i=0;i<26;i++){x.strokeStyle=`rgba(170,140,90,${.035+r()*.05})`;x.lineWidth=.8+r()*1.6;x.beginPath();x.arc(w*(.5+(r()-.5)*.2),w*(.5+(r()-.5)*.2),w*(.08+r()*.5),0,Math.PI*2);x.stroke()}
  for(let i=0;i<40;i++){x.fillStyle=`rgba(150,120,80,${.04+r()*.05})`;x.fillRect(r()*w,r()*w,1+r()*2,1+r()*3)}}
function pieceCanvas(ch,red,back){const w=256,c=canvas(w,w),x=c.getContext('2d');ivory(x,w,ch?ch.charCodeAt(0):3);
  if(back){x.translate(w,w);x.rotate(Math.PI)}  /* 底面翻上來時是轉了 180°，先把字倒過來畫 */
  const ink=red?'#ad1f17':'#16302a';
  /* 刻出的圓框：深色凹線＋下緣一道亮邊 */
  const ring=(r,wd)=>{x.lineWidth=wd;x.strokeStyle='rgba(255,255,255,.7)';x.beginPath();x.arc(w/2+1.2,w/2+1.6,r,0,Math.PI*2);x.stroke();x.strokeStyle=ink;x.globalAlpha=.85;x.beginPath();x.arc(w/2,w/2,r,0,Math.PI*2);x.stroke();x.globalAlpha=1};
  if(ch){ring(w*.415,5);x.textAlign='center';x.textBaseline='middle';x.font=`700 ${Math.round(w*.56)}px ${KAI}`;x.lineJoin='round';
    x.fillStyle='rgba(255,255,255,.75)';x.fillText(ch,w/2+2,w/2+7);x.fillStyle='rgba(40,20,5,.45)';x.fillText(ch,w/2-1.5,w/2+3);x.fillStyle=ink;x.strokeStyle=ink;x.lineWidth=3.5;x.strokeText(ch,w/2,w/2+5);x.fillText(ch,w/2,w/2+5)}
  else{x.lineWidth=3;x.strokeStyle='rgba(170,140,90,.25)';x.beginPath();x.arc(w/2,w/2,w*.4,0,Math.PI*2);x.stroke()}
  return c}

export function create(host,opts={}){
  const R=.44,HC=.21,BV=.04,wx=sq=>sq%9-4,wz=sq=>Math.floor(sq/9)-4.5;
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,opts.lowPower?1.25:2));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  const cv=renderer.domElement;cv.className='board3d';cv.setAttribute('aria-hidden','true');host.appendChild(cv);
  const scene=new THREE.Scene(),pmrem=new THREE.PMREMGenerator(renderer);scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;scene.environmentIntensity=.5;
  const camera=new THREE.PerspectiveCamera(30,1,.1,100);
  scene.add(new THREE.HemisphereLight(0xfff1dc,0x2a1d14,.62));
  const key=new THREE.DirectionalLight(0xffeccc,1.8);key.position.set(-6,10,6);key.castShadow=true;key.shadow.mapSize.set(1024,1024);Object.assign(key.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:1,far:32});key.shadow.bias=-.0008;scene.add(key);
  const rim=new THREE.DirectionalLight(0xc9d8ff,.45);rim.position.set(5,6,-7);scene.add(rim);
  const tex=c=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t};

  /* 盤：厚盤身與地面陰影 */
  const TH=.5;
  const sideC=canvas(512,128);grain(sideC.getContext('2d'),512,128,{c1:'#c99550',c2:'#a86f30',lines:90,alpha:.22,ink:'90,50,14',wave:3,vertical:false,dots:200,seed:5});
  const sideMat=new THREE.MeshStandardMaterial({map:tex(sideC),roughness:.55});
  const boardTex={},topMat=new THREE.MeshPhysicalMaterial({roughness:.5,clearcoat:.2,clearcoatRoughness:.45});
  const boardMap=v=>boardTex[v]||(boardTex[v]=tex(boardCanvas(v)));topMat.map=boardMap(1);
  const slab=new THREE.Mesh(new THREE.BoxGeometry(BW,TH,BD),[sideMat,sideMat,topMat,sideMat,sideMat,sideMat]);slab.position.y=-TH/2;slab.castShadow=true;slab.receiveShadow=true;scene.add(slab);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(44,44),new THREE.ShadowMaterial({opacity:.4}));floor.rotation.x=-Math.PI/2;floor.position.y=-TH-.25;floor.receiveShadow=true;scene.add(floor);

  /* 棋子幾何：倒角側面（lathe）＋上下兩片圓面 */
  const sideG=new THREE.LatheGeometry([[R-BV,0],[R-BV*.25,BV*.35],[R,BV],[R,HC-BV],[R-BV*.25,HC-BV*.35],[R-BV,HC]].map(([r,y])=>new THREE.Vector2(r,y)),48);
  const topG=new THREE.CircleGeometry(R-BV,48);topG.rotateX(-Math.PI/2);topG.translate(0,HC,0);
  const botG=new THREE.CircleGeometry(R-BV,48);botG.rotateX(Math.PI/2);
  const sideIvory=new THREE.MeshPhysicalMaterial({color:0xeedcb8,roughness:.32,clearcoat:.5,clearcoatRoughness:.3,sheen:.4,sheenColor:new THREE.Color(0xfff6e0)});
  let texCache={};
  const faceMat=(ch,red,back)=>{const k=(ch||'')+'|'+(red?1:0)+'|'+(back?1:0);return texCache[k]||(texCache[k]=new THREE.MeshPhysicalMaterial({map:tex(pieceCanvas(ch,red,back)),roughness:.3,clearcoat:.55,clearcoatRoughness:.25}))};
  const nameOf=v=>NAMES[Math.abs(v)][v>0?0:1];
  let faceMode=false,viewYaw=0;
  const yawOf=v=>viewYaw+(faceMode&&v<0?Math.PI:0);
  /* 一顆棋子：外層管位置與朝向，內層 children[0] 管翻面 */
  function pieceMesh(v){const red=v>0,inner=new THREE.Group(),top=new THREE.Mesh(topG,faceMat(nameOf(v),red,false)),bot=new THREE.Mesh(botG,Math.abs(v)===1?faceMat('敗',red,true):faceMat('',red,true)),side=new THREE.Mesh(sideG,sideIvory);
    for(const m of [top,bot,side]){m.castShadow=true;m.receiveShadow=true;inner.add(m)}
    const g=new THREE.Group();g.add(inner);g.rotation.y=yawOf(v);g.userData.v=v;return g}
  const setFallen=g=>{g.children[0].rotation.z=Math.PI;g.children[0].position.y=HC};

  /* 字型載入後重畫棋子貼圖 */
  try{document.fonts?.load(`700 64px "LXGW WenKai TC"`,'帥將仕士相象傌馬俥車炮包兵卒敗楚河漢界').then(()=>{texCache={};for(const k in boardTex)delete boardTex[k];topMat.map=boardMap(view);topMat.needsUpdate=true;build()}).catch(()=>{})}catch(e){}

  /* 標示 */
  const flat=(geo,color,op)=>{const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color,transparent:true,opacity:op,depthWrite:false}));m.rotation.x=-Math.PI/2;m.renderOrder=2;return m};
  const discG=new THREE.CircleGeometry(.5,40),dotG=new THREE.CircleGeometry(.12,32),ringG=new THREE.RingGeometry(.44,.52,48),goalG=new THREE.RingGeometry(.46,.54,48);
  const glowTex=(()=>{const c=canvas(128,128),x=c.getContext('2d'),g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,59,34,1)');g.addColorStop(.35,'rgba(255,59,34,.7)');g.addColorStop(1,'rgba(255,59,34,0)');x.fillStyle=g;x.fillRect(0,0,128,128);return new THREE.CanvasTexture(c)})();
  const pieces=new THREE.Group(),marks=new THREE.Group(),temps=new THREE.Group();scene.add(pieces,marks,temps);
  let state=null,dirty=true,view=1,yaw=0,camAnim=null,anims=[],raf=0,perf=null,hidden=new Set(),inflight=new Map();

  function update(s){state=s;faceMode=!!s.face;if(s.view!==view)setView(s.view,!!s.animateView);if(s.cam)setCam(s.cam,true);build();kick()}
  function build(){const s=state;if(!s)return;pieces.clear();marks.clear();const b=s.board;hidden=new Set(inflight.keys());if(arr)for(const q of arr.pending)hidden.add(q);
    for(let sq=0;sq<90;sq++){const v=b[sq];if(!v||hidden.has(sq))continue;const g=pieceMesh(v);g.position.set(wx(sq),0,wz(sq));g.userData.sq=sq;if(s.fallen===sq&&!mateFx){setFallen(g);g.rotation.y=viewYaw}pieces.add(g)}
    const at=(m,sq,y=.004)=>{m.position.set(wx(sq),y,wz(sq));marks.add(m)};
    if(s.last)for(const q of s.last)if(q>=0)at(flat(discG,0xffc24a,.4),q,.003);
    if(s.selected>=0)at(flat(discG,0x2fa287,.5),s.selected,.0035);
    for(const q of s.targets||[]){if(b[q])at(flat(ringG,0xd8402f,.95),q,HC+.012);else at(flat(dotG,0x2a8f74,.9),q,.006)}
    if(s.checked>=0&&s.checked!==s.fallen){const m=new THREE.Mesh(new THREE.PlaneGeometry(1.5,1.5),new THREE.MeshBasicMaterial({map:glowTex,transparent:true,depthWrite:false,opacity:.85}));m.rotation.x=-Math.PI/2;m.renderOrder=3;at(m,s.checked,.008)}
    for(const q of s.goal||[])if(q>=0)at(flat(goalG,0x3fbf9a,.95),q,HC+.014);
    dirty=true}
  function settle(sq){const n=(inflight.get(sq)||0)-1;if(n>0)inflight.set(sq,n);else inflight.delete(sq);build()}
  function tmp(v,x,z){const g=pieceMesh(v);g.position.set(x,0,z);temps.add(g);return g}
  const fade=g=>g.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.transparent=true}});
  const setOp=(g,a)=>g.traverse(o=>{if(o.isMesh)o.material.opacity=a});

  /* ---------- 走子：拿起、滑過去、落下；吃子時先停在對方正上方再壓下，被吃的子被撞飛出盤外；炮翻山時拋得特別高 ---------- */
  function move(f,t,v,cap){const fx=wx(f),fz=wz(f),tx=wx(t),tz=wz(t),dist=Math.hypot(tx-fx,tz-fz),cannon=!!cap&&Math.abs(v)===6;
    const travel=300+65*Math.min(dist,7)+(cannon?200:0),hover=cap?110:0,drop=cap?120:0,dur=Math.round(travel+hover+drop),lift=cannon?1.2:cap?.75:.3+.04*dist,t0=clk();
    inflight.set(t,(inflight.get(t)||0)+1);const g=tmp(v,fx,fz);let cg=null;if(cap){cg=tmp(cap,tx,tz)}
    const inX=cannon?-Math.sign(fx+tx)*Math.min(.9,Math.abs(fx+tx)/2*.25):0;  /* 炮翻山：弧線往盤內偏，靠邊的炮不會看起來飛出盤外 */
    anims.push({t0,dur,target:t,g,step(q){const ms=q*dur;if(ms<travel){const e=ease(ms/travel),arc=Math.sin(Math.PI*e);g.position.set(fx+(tx-fx)*e+inX*arc,cap?lift*Math.sin(Math.PI/2*Math.min(1,ms/travel*1.6))+(cannon?.5*arc:0):lift*Math.sin(Math.PI*Math.min(1,ms/travel*1.04)),fz+(tz-fz)*e)}
        else if(ms<travel+hover){g.position.set(tx,lift+.12*Math.sin(Math.PI*(ms-travel)/hover),tz)}
        else{const u=(ms-travel-hover)/drop;g.position.set(tx,lift*(1-u*u),tz)}},
      end(){temps.remove(g);if(cg)knock(cg,tx,tz,v);settle(t)}});
    build();kick();return dur}
  function knock(cg,x,z,by){fade(cg);const dir=by>0?-1:1,sx=x>=0?1:-1,t0=clk();
    anims.push({t0,dur:720,step(q){const e=easeOut(q);cg.position.set(x+sx*(2.2+1.6*e)*e,1.1*Math.sin(Math.PI*Math.min(1,q*1.3))+.05,z+dir*1.4*e);cg.children[0].rotation.z=sx*Math.PI*1.6*e;cg.rotation.x=dir*.6*e;setOp(cg,q<.55?1:1-(q-.55)/.45)},end(){temps.remove(cg)}})}

  /* ---------- 開局擺棋：先帥將，再由中央往兩側（仕、相、傌、俥），接著炮，最後兵卒；雙方同時擺 ---------- */
  let arr=null;
  function arrange(done){const s=state;if(!s){done&&done();return}const b=s.board,order={1:0,2:1,3:2,4:3,5:4,6:5,7:6},list={1:[],[-1]:[]};
    for(let sq=0;sq<90;sq++){const v=b[sq];if(!v)continue;const o=v>0?1:-1;list[o].push({sq,v,k:order[Math.abs(v)]*100+Math.abs(sq%9-4)*2+((o>0?sq%9<4:sq%9>4)?0:1)})}
    for(const o of [1,-1])list[o].sort((a,b2)=>a.k-b2.k);
    const n=Math.max(list[1].length,list[-1].length),gap=150,t0=clk()+250;arr={pending:new Set([...list[1],...list[-1]].map(e=>e.sq)),done};build();
    for(let i=0;i<n;i++)for(const o of [1,-1]){const e=list[o][i];if(!e)continue;
      anims.push({t0:t0+i*gap,dur:300,arr:true,g:null,step(q){if(!this.g)this.g=tmp(e.v,wx(e.sq),wz(e.sq));const back=o>0?1:-1;this.g.position.set(wx(e.sq),.6*(1-easeIn(q))+.02*Math.sin(Math.PI*q),wz(e.sq)+back*.35*(1-easeOut(q)))},
        end(){if(this.g)temps.remove(this.g);if(!arr)return;arr.pending.delete(e.sq);build();if(o===1)opts.onTap?.();if(!arr.pending.size){const d=arr.done;arr=null;d&&d()}}})}
    kick()}
  function skipArrange(){if(!arr)return false;for(const a of anims.slice())if(a.arr){if(a.g)temps.remove(a.g);anims.splice(anims.indexOf(a),1)}const d=arr.done;arr=null;build();opts.onTap?.();d&&d();return true}

  /* ---------- 終局：最後一子緩緩升高（頂點往看棋的人這側靠），到頂停一瞬再加速砸下；
     落下瞬間全盤棋子原地彈跳、鏡頭上下猛震、木屑與塵圈散開；輸方將帥飛三倍高、翻兩圈半，背面「敗」朝上 ---------- */
  let mateFx=null,shake=0;const RISE=FIN.RISE,HIT=FIN.HIT,PEAK=3.5;
  const chipTex=(()=>{const c=canvas(64,64),x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,236,200,1)');g.addColorStop(1,'rgba(255,236,200,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)})();
  function finale(m){/* m={f,t,v,cap,king} */const now=clk(),t=m.t,mover=m.v>0?1:-1;
    for(const a of anims.slice())if(a.target===t){anims.splice(anims.indexOf(a),1);if(a.g)temps.remove(a.g)}
    if(!inflight.has(t))inflight.set(t,1);
    const fx=wx(m.f),fz=wz(m.f),tz=wz(t),vd=view===1?1:-1,c=tz*vd,pz=camName==='top'?tz*.8:vd*(c<-1.1?-1.1+(c+1.1)*.15:c);
    const g=tmp(m.v,fx,fz),cg=m.cap?tmp(m.cap,wx(t),tz):null;
    mateFx={t,king:m.king,owner:-mover,t0:now,hit:false,g,cg,fx,fz,tx:wx(t),tz,pz,mover,v:m.v};build();kick()}
  function impact(sq){const x=wx(sq),z=wz(sq),now=clk();opts.onSlam?.();
    const ring=new THREE.Mesh(new THREE.RingGeometry(.46,.62,56),new THREE.MeshBasicMaterial({color:0xfff0c8,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));ring.rotation.x=-Math.PI/2;ring.position.set(x,.02,z);temps.add(ring);
    anims.push({t0:now,dur:700,step(p){const s2=1+6*easeOut(p);ring.scale.set(s2,s2,1);ring.material.opacity=.9*(1-p)},end(){temps.remove(ring)}});
    const dust=new THREE.Mesh(new THREE.CircleGeometry(1,48),new THREE.MeshBasicMaterial({color:0x6b4318,transparent:true,depthWrite:false}));dust.rotation.x=-Math.PI/2;dust.position.set(x,.015,z);temps.add(dust);
    anims.push({t0:now,dur:900,step(p){const s2=.4+2.6*easeOut(p);dust.scale.set(s2,s2,1);dust.material.opacity=.35*(1-p)},end(){temps.remove(dust)}});
    const cnt=70,pos=new Float32Array(cnt*3),vel=[];for(let i=0;i<cnt;i++){pos.set([x,.05,z],i*3);const a=Math.random()*Math.PI*2,sp=1.6+Math.random()*3.2;vel.push([Math.cos(a)*sp,1.6+Math.random()*3.4,Math.sin(a)*sp])}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));const pm=new THREE.PointsMaterial({color:0xd0954a,size:.085,map:chipTex,transparent:true,depthWrite:false}),pts=new THREE.Points(geo,pm);temps.add(pts);
    anims.push({t0:now,dur:950,step(p){const tt=p*.95,a=geo.attributes.position;for(let i=0;i<cnt;i++){const v=vel[i];a.setXYZ(i,x+v[0]*tt,Math.max(0,.05+v[1]*tt-7*tt*tt),z+v[2]*tt)}a.needsUpdate=true;pm.opacity=1-p*p},end(){temps.remove(pts);geo.dispose()}});
    shake=now}
  function applyMate(now){if(!mateFx)return false;const f=mateFx,t=now-f.t0,find=sq=>pieces.children.find(o=>o.userData.sq===sq);
    if(f.g){if(t<RISE){const q=t/RISE,e=q<.85?ease(q/.85):1,hov=q<.85?0:.06*Math.sin((q-.85)/.15*Math.PI);f.g.position.set(f.fx+(f.tx-f.fx)*e,PEAK*e+hov,f.fz+(f.pz-f.fz)*e);f.g.children[0].rotation.x=.6*e*f.mover}
      else if(t<HIT){const u=(t-RISE)/FIN.FALL,c=u*u*u;f.g.position.set(f.tx,PEAK*(1-c),f.pz+(f.tz-f.pz)*c);f.g.children[0].rotation.x=.6*(1-u)*f.mover}
      else{temps.remove(f.g);f.g=null;settle(f.t)}}
    if(t>=HIT&&!f.hit){f.hit=true;impact(f.t);if(f.cg){knock(f.cg,f.tx,f.tz,f.v);f.cg=null}}
    /* 全盤彈跳：離落點越近跳越高、越早跳 */
    if(f.hit){for(const o of pieces.children){const sq=o.userData.sq;if(sq===f.king)continue;const d=Math.hypot(wx(sq)-f.tx,wz(sq)-f.tz),lt=t-HIT-d*28;
      if(lt>0&&lt<900){const h=(.55-.035*Math.min(d,9))*Math.exp(-lt/230);o.position.y=Math.abs(Math.sin(lt/900*Math.PI*4.2))*h;o.rotation.z=Math.sin(lt*.05+sq)*.06*Math.exp(-lt/250)}else{o.position.y=0;o.rotation.z=0}}}
    /* 輸方將帥：飛三倍高、空中不停翻面，最後背面「敗」朝上，轉成讓看棋的人讀得到的方向 */
    const k=find(f.king);if(k){const d=Math.hypot(wx(f.king)-f.tx,wz(f.king)-f.tz),lt=t-HIT-d*28,FLY=FIN.FLY,y0=yawOf(f.owner),yT=viewYaw;
      if(lt<=0){k.position.set(wx(f.king),0,wz(f.king));k.rotation.set(0,y0,0);k.children[0].rotation.set(0,0,0);k.children[0].position.y=0}
      else{const u=Math.min(1,lt/FLY),H=3*(.55-.035*Math.min(d,9)),uu=Math.min(1,u/.82);
        const y=u<.82?H*Math.sin(Math.PI*uu):H*.09*Math.abs(Math.sin((u-.82)/.18*Math.PI*2))*(1-u)/.18;
        const spin=easeOut(uu),flip=Math.PI*5*spin,arc=Math.sin(Math.PI*uu),kz=wz(f.king),toC=-Math.sign(kz)*Math.min(1.4,Math.abs(kz))*arc;
        k.position.set(wx(f.king),y,kz+toC);k.rotation.set(0,y0+((yT-y0)+Math.PI*4)*spin,0);
        k.children[0].rotation.set(.35*Math.sin(spin*Math.PI*3)*(1-spin),0,flip);k.children[0].position.y=HC*(1-Math.cos(flip))/2}}
    if(t>=FIN.END){mateFx=null;build();return false}
    return true}
  function finaleSkip(){if(!mateFx)return;const f=mateFx;if(f.g)temps.remove(f.g);if(f.cg)temps.remove(f.cg);inflight.delete(f.t);if(!f.hit){f.hit=true;impact(f.t)}mateFx=null;build();kick()}
  /* 全部動畫停下（新局、悔棋、換題） */
  function clear(){for(const a of anims.slice()){anims.splice(anims.indexOf(a),1);if(a.g)temps.remove(a.g)}arr=null;temps.clear();inflight.clear();mateFx=null;shake=0;build();kick()}

  /* 相機：「斜視」從自己這一側斜看；「俯瞰」幾乎正上方。翻轉時繞盤轉半圈 */
  const CAMS={oblique:{h:16,r:9.6,ty:-.9,tz:.6},top:{h:19,r:2.6,ty:-.2,tz:.2}},fitK={oblique:1,top:1};
  let camName=opts.cam==='top'?'top':'oblique',camMix=null;
  function camParams(){const b={...CAMS[camName],k:fitK[camName]};if(!camMix)return b;const a={...CAMS[camMix.from],k:fitK[camMix.from]},t=camMix.e,o={};for(const k in b)o[k]=a[k]+(b[k]-a[k])*t;return o}
  function placeCam(){const c=camParams(),sp=shake?Math.max(0,1-(clk()-shake)/620):0,j=sp?.05*sp*Math.sin(clk()*.11):0,j2=sp?.55*sp*sp*Math.sin(clk()*.075):0;if(shake&&!sp)shake=0;camera.position.set(Math.sin(yaw)*c.r*c.k+j,c.h*c.k+j2,Math.cos(yaw)*c.r*c.k);camera.lookAt(Math.sin(yaw)*c.tz+j,c.ty+j2,Math.cos(yaw)*c.tz)}
  function fit(){const sy=yaw,sn=camName,sm=camMix,v=new THREE.Vector3();yaw=0;camMix=null;
    for(const name of Object.keys(CAMS)){camName=name;for(let i=0;i<6;i++){placeCam();camera.updateMatrixWorld();let mx=0,my=0;
      for(const [x,y,z] of [[-BW/2,0,-BD/2],[BW/2,0,-BD/2],[-BW/2,-TH,BD/2],[BW/2,-TH,BD/2],[0,.3,-BD/2]]){v.set(x,y,z).project(camera);mx=Math.max(mx,Math.abs(v.x));my=Math.max(my,Math.abs(v.y))}
      fitK[name]*=Math.max(mx/.97,my/.9)}}
    yaw=sy;camName=sn;camMix=sm}
  function setCam(name,animate=true){name=name==='top'?'top':'oblique';if(name===camName)return;camMix=animate?{from:camName,t0:clk(),dur:700,e:0}:null;camName=name;dirty=true;kick()}
  function setView(v,animate){view=v===-1?-1:1;viewYaw=view===1?0:Math.PI;topMat.map=boardMap(view);topMat.needsUpdate=true;const target=viewYaw;if(!animate){yaw=target;camAnim=null;dirty=true;return}camAnim={from:yaw,to:yaw+Math.PI,t0:clk(),dur:800};kick()}

  /* 點擊：棋子是扁的，算出最近的交叉點 */
  const ray=new THREE.Raycaster(),ndc=new THREE.Vector2(),hit=new THREE.Vector3();let down=null;
  function pick(e){const r=cv.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ndc,camera);
    for(const y of [HC,0]){if(ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-y),hit)){const c=Math.round(hit.x+4),rr=Math.round(hit.z+4.5);if(c>=0&&c<9&&rr>=0&&rr<10&&Math.hypot(hit.x-(c-4),hit.z-(rr-4.5))<.56){const sq=rr*9+c;if(y===0||state?.board?.[sq])return sq}}}return -1}
  cv.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY}});
  cv.addEventListener('pointerup',e=>{if(!down)return;const moved=Math.hypot(e.clientX-down.x,e.clientY-down.y);down=null;if(moved>12)return;if(skipArrange())return;opts.onPick?.(pick(e),e)});

  function resize(){const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();fit();dirty=true;kick()}
  const ro=new ResizeObserver(resize);ro.observe(host);
  function frame(){clearTimeout(wd);const now=clk();raf=0;let busy=false;
    if(camMix){const p=Math.min(1,(now-camMix.t0)/camMix.dur);camMix.e=ease(p);if(p>=1)camMix=null;busy=true}
    if(camAnim){const p=Math.min(1,(now-camAnim.t0)/camAnim.dur);yaw=camAnim.from+(camAnim.to-camAnim.from)*ease(p);if(p>=1){yaw=viewYaw;camAnim=null}busy=true}
    if(applyMate(now))busy=true;if(shake)busy=true;
    for(const a of anims.slice()){if(now<a.t0){busy=true;continue}const p=Math.min(1,(now-a.t0)/a.dur);try{a.step(p);if(p>=1){anims.splice(anims.indexOf(a),1);a.end()}else busy=true}catch(e){const i=anims.indexOf(a);if(i>=0)anims.splice(i,1);busy=true;dirty=true;console.error(e)}}
    placeCam();renderer.render(scene,camera);dirty=false;
    if(perf){perf.frames.push(now);if(perf.frames.length>=perf.n){const fr=perf.frames,avg=(fr.at(-1)-fr[0])/(fr.length-1),cb=perf.cb;perf=null;cb(avg)}else busy=true}
    if(busy||dirty)kick()}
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
  (window.requestIdleCallback||(f=>setTimeout(f,400)))(()=>warmUp([(()=>{const g=pieceMesh(1);fade(g);return g})(),wQuad(new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.5,depthWrite:false})),wQuad(new THREE.MeshBasicMaterial({map:glowTex,transparent:true,depthWrite:false})),wQuad(new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending})),wPts(new THREE.PointsMaterial({color:0xd0954a,size:.085,map:chipTex,transparent:true,depthWrite:false}))]),{timeout:1500});
  return {update,move,finale,finaleSkip,clear,arrange,skipArrange,get arranging(){return !!arr},setView,setCam,perfTest,destroy,canvas:cv,resize,screenOf}
}
