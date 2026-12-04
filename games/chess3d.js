/* 鳩特西洋棋：3D 棋盤畫面層（three.js）。
   只負責「畫」與「點」：規則、電腦、存檔都在 chess.js，切回 2D 時棋局不中斷。
   座標：一格寬 1；x = 直行 − 3.5（a→h），z = 列 − 3.5（第 8 橫列在 z=−3.5，白方相機在 +z 那一側）。
   棋子全部以程式產生：五種用車床旋轉，騎士用馬頭剖面擠出，國王頂端是一隻金色的鳩鳥。 */
import * as THREE from './vendor/three/three.module.js';
import {RoomEnvironment} from './vendor/three/RoomEnvironment.js';

const P=1,N=2,B=3,R=4,Q=5,K=6;
const row=s=>s>>4,col=s=>s&7,wx=s=>col(s)-3.5,wz=s=>row(s)-3.5;
const NAMES=['','士兵','騎士','主教','城堡','皇后','國王'];
const ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2,easeIn=t=>t*t*t,easeOut=t=>1-Math.pow(1-t,3);

/* ---------- 大理石紋理：用與 2D 相同的 SVG 雜訊濾鏡畫進畫布 ---------- */
function svgToCanvas(svg,w,h){return new Promise(res=>{const img=new Image(),c=document.createElement('canvas');c.width=w;c.height=h;
  img.onload=()=>{c.getContext('2d').drawImage(img,0,0,w,h);res(c)};img.onerror=()=>res(null);img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)})}
const VEIN=(id,seed,freq,rgb,a,b)=>`<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="5" seed="${seed}"/><feColorMatrix type="matrix" values="0 0 0 0 ${rgb[0]} 0 0 0 0 ${rgb[1]} 0 0 0 0 ${rgb[2]} 0 0 ${a} 0 ${b}"/></filter>`;
function boardSVG(){const S=1180,u=S/9.2,o=u*.6;let dark='';for(let r=0;r<8;r++)for(let c=0;c<8;c++)if((r+c)&1)dark+=`M${o+c*u} ${o+r*u}h${u}v${u}h-${u}z`;
  let letters='';for(let i=0;i<8;i++){const x=o+(i+.5)*u,y=o+(i+.5)*u;letters+=`<text x="${x}" y="${S-o*.32}">${'abcdefgh'[i]}</text><text x="${x}" y="${o*.62}" transform="rotate(180 ${x} ${o*.45})">${'abcdefgh'[i]}</text><text x="${o*.5}" y="${y+12}">${8-i}</text><text x="${S-o*.5}" y="${y+12}" transform="rotate(180 ${S-o*.5} ${y})">${8-i}</text>`}
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><defs>${VEIN('fd',11,'.004 .009',[.85,.85,.82],-2.4,1.05)}${VEIN('fl',7,'.0045 .011',[.46,.43,.4],-2.6,1.32)}${VEIN('ff',21,'.02 .006',[.55,.5,.46],-3.2,1.05)}${VEIN('fk',3,'.006 .014',[.86,.86,.82],-2.4,1.12)}<clipPath id="ds"><path d="${dark}"/></clipPath></defs>
    <rect width="${S}" height="${S}" fill="#1a1d22"/><g transform="rotate(-28 ${S/2} ${S/2})"><rect x="-300" y="-300" width="${S+600}" height="${S+600}" filter="url(#fd)" opacity=".28"/></g>
    <rect x="${o*.42}" y="${o*.42}" width="${S-o*.84}" height="${S-o*.84}" fill="none" stroke="#c9a55c" stroke-width="5"/><rect x="${o-6}" y="${o-6}" width="${8*u+12}" height="${8*u+12}" fill="none" stroke="#c9a55c" stroke-width="3"/>
    <g fill="#d9bb75" font-family="Georgia,'Times New Roman',serif" font-style="italic" font-weight="700" font-size="40" text-anchor="middle">${letters}</g>
    <svg x="${o}" y="${o}" width="${8*u}" height="${8*u}" viewBox="${o} ${o} ${8*u} ${8*u}" overflow="hidden"><rect x="${o}" y="${o}" width="${8*u}" height="${8*u}" fill="#ece6dc"/>
    <g transform="rotate(-32 ${S/2} ${S/2})"><rect x="-300" y="-300" width="${S+600}" height="${S+600}" filter="url(#fl)" opacity=".34"/><rect x="-300" y="-300" width="${S+600}" height="${S+600}" filter="url(#ff)" opacity=".16"/></g>
    <g clip-path="url(#ds)"><rect width="${S}" height="${S}" fill="#4e5f5a"/><g transform="rotate(-32 ${S/2} ${S/2})"><rect x="-300" y="-300" width="${S+600}" height="${S+600}" filter="url(#fk)" opacity=".3"/></g></g></svg></svg>`}
const pieceMarbleSVG=(light)=>`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><defs>${light?VEIN('v',5,'.012 .03',[.5,.47,.43],-2.6,1.25):VEIN('v',9,'.012 .03',[.82,.82,.78],-2.5,1.1)}</defs><rect width="512" height="512" fill="${light?'#f1ece2':'#262b33'}"/><g transform="rotate(-20 256 256)"><rect x="-200" y="-200" width="912" height="912" filter="url(#v)" opacity="${light?.4:.22}"/></g></svg>`;

/* ---------- 棋子外形（半徑, 高度），由下往上 ---------- */
const FOOT=(r)=>[[0,0],[r,0],[r+.012,.028],[r,.075],[r-.06,.097],[r-.06,.128],[r-.11,.158]];
function arc(cx,cy,r,a0,a1,n){const o=[];for(let i=0;i<=n;i++){const a=(a0+(a1-a0)*i/n)*Math.PI/180;o.push([cx+r*Math.cos(a),cy+r*Math.sin(a)])}return o}
const PROFILE={
  [P]:[...FOOT(.34),[.19,.2],[.15,.3],[.125,.4],[.12,.44],[.2,.465],[.2,.5],[.11,.53],...arc(0,.64,.145,-55,90,10)],
  [R]:[...FOOT(.36),[.23,.22],[.21,.55],[.22,.6],[.275,.63],[.275,.665],[.25,.685],[.25,.86],[.185,.86],[.185,.8],[0,.8]],
  [B]:[...FOOT(.35),[.2,.25],[.15,.45],[.13,.58],[.2,.61],[.2,.64],[.12,.67],[.14,.72],[.158,.8],[.15,.88],[.115,.95],[.06,1],[.03,1.02],...arc(0,1.065,.045,-70,90,6)],
  [Q]:[...FOOT(.37),[.21,.3],[.16,.55],[.14,.75],[.22,.79],[.22,.82],[.15,.85],[.17,.92],[.225,1.05],[.205,1.08],[.12,1.1],[.08,1.13],[.07,1.16],[0,1.17]],
  [K]:[...FOOT(.38),[.22,.3],[.17,.6],[.15,.8],[.235,.84],[.235,.87],[.16,.9],[.19,1],[.215,1.12],[.185,1.15],[.1,1.17],[0,1.18]],
  [N]:[...FOOT(.36),[.27,.17],[.26,.21],[0,.21]]};
function lathe(pts){return new THREE.LatheGeometry(pts.map(([r,y])=>new THREE.Vector2(Math.max(0,r),y)),56)}
/* 騎士：馬頭側面剖面（往 +x 看）擠出厚度，再轉成面向前方 */
function knightHead(){const s=new THREE.Shape(),V=(x,y)=>new THREE.Vector2(x,y);s.moveTo(-.2,.2);s.lineTo(.19,.2);
  s.splineThru([V(.155,.32),V(.07,.43),V(.12,.5),V(.24,.495),V(.33,.55),V(.315,.625),V(.21,.76),V(.12,.84),V(.085,.955),V(.035,.875),V(-.035,.925),V(-.08,.845),V(-.17,.75),V(-.23,.57),V(-.245,.37),V(-.2,.2)]);
  const g=new THREE.ExtrudeGeometry(s,{depth:.2,bevelEnabled:true,bevelThickness:.05,bevelSize:.04,bevelSegments:4,curveSegments:40});g.translate(0,0,-.1);return g}
/* 國王頂端的鳩鳥（金色）：身體、頭、喙、翅膀、尾巴 */
function dove(mat){const g=new THREE.Group(),sp=(r,sx,sy,sz,x,y,z,rx=0,rz=0)=>{const m=new THREE.Mesh(new THREE.SphereGeometry(r,24,16),mat);m.scale.set(sx,sy,sz);m.position.set(x,y,z);m.rotation.set(rx,0,rz);m.castShadow=true;g.add(m);return m};
  sp(.075,1.5,.95,.95,0,.06,0);sp(.05,1,1,1,.1,.13,0);
  const beak=new THREE.Mesh(new THREE.ConeGeometry(.018,.05,12),mat);beak.rotation.z=-Math.PI/2;beak.position.set(.165,.125,0);g.add(beak);
  sp(.07,1.35,.28,.75,-.02,.1,.06,.5,.35);sp(.07,1.35,.28,.75,-.02,.1,-.06,-.5,.35);
  const tail=new THREE.Mesh(new THREE.ConeGeometry(.05,.13,14),mat);tail.scale.set(1,1,.45);tail.rotation.z=Math.PI/2+.35;tail.position.set(-.14,.09,0);g.add(tail);
  const eyeM=new THREE.MeshStandardMaterial({color:0x1a1410,roughness:.4});for(const z of [.04,-.04]){const e=new THREE.Mesh(new THREE.SphereGeometry(.009,8,6),eyeM);e.position.set(.125,.145,z);g.add(e)}
  return g}

/* 時鐘（測試時可用 window.__CHESS3D_SLOW 放慢動畫檢查畫面） */
const clk=()=>performance.now()/((typeof window!=='undefined'&&window.__CHESS3D_SLOW)||1);
export function create(host,opts={}){
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,opts.lowPower?1.25:2));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.95;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.localClippingEnabled=true;
  const canvas=renderer.domElement;canvas.className='board3d';canvas.setAttribute('aria-hidden','true');host.appendChild(canvas);
  const scene=new THREE.Scene(),pmrem=new THREE.PMREMGenerator(renderer);scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;scene.environmentIntensity=.45;
  const camera=new THREE.PerspectiveCamera(30,1,.1,100);
  scene.add(new THREE.HemisphereLight(0xfff4e2,0x1c2230,.55));
  const key=new THREE.DirectionalLight(0xfff1dc,1.85);key.position.set(-4.5,11,6.5);key.castShadow=true;key.shadow.mapSize.set(1024,1024);Object.assign(key.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:1,far:30});key.shadow.bias=-.0006;key.shadow.radius=4;scene.add(key);
  const rim=new THREE.DirectionalLight(0xbfd4ff,.6);rim.position.set(5,6,-7);scene.add(rim);

  /* 棋盤：上表面一張貼圖（框、金線、座標、棋格），側面黑大理石 */
  const topTex=new THREE.CanvasTexture(document.createElement('canvas')),side=new THREE.MeshStandardMaterial({color:0x15181d,roughness:.35,metalness:0});
  const topMat=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.22,clearcoat:.55,clearcoatRoughness:.18,map:null});
  const slab=new THREE.Mesh(new THREE.BoxGeometry(9.2,.36,9.2),[side,side,topMat,side,side,side]);slab.position.y=-.18;slab.receiveShadow=true;scene.add(slab);
  const plinth=new THREE.Mesh(new THREE.BoxGeometry(9.5,.12,9.5),new THREE.MeshStandardMaterial({color:0x9a7a3c,roughness:.3,metalness:.85}));plinth.position.y=-.42;scene.add(plinth);
  svgToCanvas(boardSVG(),1180,1180).then(c=>{if(!c)return;topTex.image=c;topTex.colorSpace=THREE.SRGBColorSpace;topTex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());topTex.needsUpdate=true;topMat.map=topTex;topMat.needsUpdate=true;dirty=true});

  /* 棋子材質：白大理石、黑大理石，國王鳩鳥與裝飾用金 */
  const mk=(light)=>new THREE.MeshPhysicalMaterial({color:light?0xfffaf0:0xffffff,roughness:light?.4:.26,clearcoat:light?.45:.7,clearcoatRoughness:.22});
  const matW=mk(true),matB=mk(false),gold=new THREE.MeshStandardMaterial({color:0xd8ae55,roughness:.28,metalness:1});
  for(const [m,light] of [[matW,true],[matB,false]])svgToCanvas(pieceMarbleSVG(light),512,512).then(c=>{if(!c){m.color.set(light?0xe2dacb:0x2a2f36);return}const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;m.map=t;if(light)m.color.set(0xeee6d6);m.needsUpdate=true;dirty=true});
  matB.color.set(0x2a2f36);matW.color.set(0xe2dacb);
  const G={};for(const t of [P,R,B,Q,K,N])G[t]=lathe(PROFILE[t]);const headG=knightHead();
  const merlonG=new THREE.BoxGeometry(.11,.09,.075),ballG=new THREE.SphereGeometry(.032,16,12),topBallG=new THREE.SphereGeometry(.058,20,14);
  const dovePrototype=dove(gold);
  function pieceMesh(v){const t=Math.abs(v),white=v>0,mat=white?matW:matB,g=new THREE.Group(),add=(geo,m=mat)=>{const x=new THREE.Mesh(geo,m);x.castShadow=true;x.receiveShadow=true;g.add(x);return x};
    add(G[t]);
    if(t===N){const h=add(headG);h.rotation.y=Math.PI/2}
    if(t===R)for(let i=0;i<6;i++){const a=i/6*Math.PI*2,m=add(merlonG);m.position.set(Math.cos(a)*.215,.9,Math.sin(a)*.215);m.rotation.y=-a}
    if(t===Q){for(let i=0;i<8;i++){const a=i/8*Math.PI*2,m=add(ballG);m.position.set(Math.cos(a)*.205,1.08,Math.sin(a)*.205)}const b=add(topBallG);b.position.y=1.21}
    if(t===K){const d=dovePrototype.clone();d.position.y=1.17;d.rotation.y=Math.PI/2;g.add(d)}
    /* 面向對方：白方往 −z，黑方往 +z */
    g.rotation.y=white?0:Math.PI;g.userData.type=t;return g}
  function faceKnight(g,sq,white){const toCenter=col(sq)<4?1:-1;g.rotation.y=(white?0:Math.PI)+(white?-1:1)*toCenter*Math.PI*.36}

  /* 名稱標籤（中文名開關） */
  const labelTex={};function label(v){const k=(v>0?'w':'b')+Math.abs(v);if(!labelTex[k]){const c=document.createElement('canvas');c.width=256;c.height=96;const x=c.getContext('2d');x.fillStyle=v>0?'rgba(246,239,225,.94)':'rgba(28,32,41,.94)';x.beginPath();x.roundRect(8,10,240,76,20);x.fill();x.strokeStyle=v>0?'rgba(0,0,0,.25)':'rgba(255,255,255,.3)';x.lineWidth=3;x.stroke();
      x.fillStyle=v>0?'#1d1a16':'#f6efe1';x.font='700 52px "Noto Serif TC","PingFang TC","Microsoft JhengHei",serif';x.textAlign='center';x.textBaseline='middle';x.fillText(NAMES[Math.abs(v)],128,50);labelTex[k]=new THREE.CanvasTexture(c);labelTex[k].colorSpace=THREE.SRGBColorSpace}
    const s=new THREE.Sprite(new THREE.SpriteMaterial({map:labelTex[k],depthTest:false,transparent:true}));s.scale.set(.62,.23,1);s.renderOrder=10;return s}
  const HEIGHT={[P]:.8,[R]:.95,[N]:1,[B]:1.1,[Q]:1.27,[K]:1.42};

  /* 標示：上一步、選取、可走、可吃、Check、提示 */
  const flat=(geo,color,op)=>{const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color,transparent:true,opacity:op,depthWrite:false}));m.rotation.x=-Math.PI/2;m.renderOrder=2;return m};
  const sqG=new THREE.PlaneGeometry(1,1),dotG=new THREE.CircleGeometry(.15,32),ringG=new THREE.RingGeometry(.38,.47,40),goalG=new THREE.RingGeometry(.52,.62,4,1,Math.PI/4);
  const glowTex=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d'),g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,59,34,1)');g.addColorStop(.35,'rgba(255,59,34,.7)');g.addColorStop(1,'rgba(255,59,34,0)');x.fillStyle=g;x.fillRect(0,0,128,128);return new THREE.CanvasTexture(c)})();
  const pieces=new THREE.Group(),marks=new THREE.Group(),temps=new THREE.Group();scene.add(pieces,marks,temps);
  let state=null,dirty=true,view=1,yaw=0,camAnim=null,anims=[],raf=0,perf=null;

  function update(s){state=s;pieces.clear();marks.clear();const b=s.board,hold=s.hold||new Set();
    for(let sq=0;sq<128;sq++){if(sq&0x88){sq+=7;continue}const v=b[sq];if(!v||hold.has(sq))continue;const g=pieceMesh(v);g.position.set(wx(sq),0,wz(sq));g.userData.sq=sq;if(Math.abs(v)===N)faceKnight(g,sq,v>0);pieces.add(g);
      if(s.names){const l=label(v);l.position.set(0,HEIGHT[Math.abs(v)]+.18,0);g.add(l)}}
    const at=(m,sq,y=.004)=>{m.position.set(wx(sq),y,wz(sq));marks.add(m)};
    if(s.last)for(const q of s.last)at(flat(sqG,0xe9c56a,.42),q,.003);
    if(s.selected>=0)at(flat(sqG,0x3fbf9a,.45),s.selected,.0035);
    for(const [q,kind] of s.targets||[]){if(kind==='c')at(flat(ringG,0xd8402f,.95),q,.006);else at(flat(dotG,0x2a9c80,.92),q,.006)}
    if(s.checked>=0){const m=new THREE.Mesh(new THREE.PlaneGeometry(1.3,1.3),new THREE.MeshBasicMaterial({map:glowTex,transparent:true,depthWrite:false,opacity:.9}));m.rotation.x=-Math.PI/2;m.renderOrder=3;at(m,s.checked,.008)}
    if(s.goal)for(const q of s.goal)at(flat(goalG,0x3fbf9a,.95),q,.007);
    if(s.fallen>=0){if(!fall||fall.sq!==s.fallen)fall={sq:s.fallen,t0:clk()+(s.fallDelay||0)};fall.mesh=pieces.children.find(g=>g.userData.sq===s.fallen)||null;
      if(fall.mesh){const white=b[s.fallen]>0,yk=(white?0:Math.PI)+(white?.85:-.85);fall.mesh.rotation.y=yk;fall.mesh.userData.dir={x:Math.sin(yk),z:Math.cos(yk)};applyFall(clk())}}else fall=null;
    if(s.cam)setCam(s.cam,true);
    if(s.view!==view)setView(s.view,!!s.animateView);dirty=true;kick()}

  /* 相機：「斜視」從自己這一側斜看；「俯瞰」幾乎從正上方往下看，不怕前排擋住。翻轉時繞棋盤轉半圈 */
  const CAMS={oblique:{h:14.6,r:11.4,ty:-.7,tz:.62},top:{h:18,r:3.3,ty:-.15,tz:.18}},fitK={oblique:1,top:1};
  let camName=opts.cam==='top'?'top':'oblique',camMix=null;
  function camParams(){const b={...CAMS[camName],k:fitK[camName]};if(!camMix)return b;const a={...CAMS[camMix.from],k:fitK[camMix.from]},t=camMix.e;const o={};for(const key in b)o[key]=a[key]+(b[key]-a[key])*t;return o}
  function placeCam(){const c=camParams(),sp=shake?Math.max(0,1-(clk()-shake)/620):0,j=sp?.05*sp*Math.sin(clk()*.11):0,j2=sp?.5*sp*sp*Math.sin(clk()*.075):0;if(shake&&!sp)shake=0;camera.position.set(Math.sin(yaw)*c.r*c.k+j,c.h*c.k+j2,Math.cos(yaw)*c.r*c.k);camera.lookAt(Math.sin(yaw)*c.tz+j,c.ty+j2,Math.cos(yaw)*c.tz)}
  /* 依畫面比例調整相機距離，讓整張棋盤剛好塞滿畫布（兩種視角各算一次） */
  function fit(){const saveY=yaw,saveN=camName,saveM=camMix,v=new THREE.Vector3();yaw=0;camMix=null;
    for(const name of Object.keys(CAMS)){camName=name;for(let i=0;i<6;i++){placeCam();camera.updateMatrixWorld();let mx=0,my=0;
      for(const [x,y,z] of [[-4.6,0,-4.6],[4.6,0,-4.6],[-4.75,-.48,4.75],[4.75,-.48,4.75],[0,1.45,-3.5]]){v.set(x,y,z).project(camera);mx=Math.max(mx,Math.abs(v.x));my=Math.max(my,Math.abs(v.y))}
      fitK[name]*=Math.max(mx/.97,my/.95)}}
    yaw=saveY;camName=saveN;camMix=saveM}
  function setCam(name,animate=true){name=name==='top'?'top':'oblique';if(name===camName)return;camMix=animate?{from:camName,t0:clk(),dur:700,e:0}:null;camName=name;dirty=true;kick()}
  function setView(v,animate){view=v;const target=v===1?0:Math.PI;if(!animate){yaw=target;camAnim=null;dirty=true;return}camAnim={from:yaw,to:yaw+Math.PI,t0:clk(),dur:800};kick()}

  /* 走子動畫：拿起→移動（騎士高高跳起）→落下；吃子時被吃的棋子沉下淡出；入堡時城堡滑過去 */
  function tmpMesh(v,sq){const g=pieceMesh(v);g.position.set(wx(sq),0,wz(sq));if(Math.abs(v)===N)faceKnight(g,sq,v>0);temps.add(g);return g}
  function fadeable(g){g.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.transparent=true}})}
  function animate(info,plan){const now=clk(),{lift,travel,hover,drop,castle}=plan,main=lift+travel+hover+drop,cap=!!info.cap,jump=Math.abs(info.v)===N;
    const mover=tmpMesh(info.promo?(info.mover*P):info.v,info.f),L=cap?.5:.32,H=jump?1.25:0,fx=wx(info.f),fz=wz(info.f),tx=wx(info.t),tz=wz(info.t);
    anims.push({t0:now,dur:main,step(p){const t=p*main;let x=fx,z=fz,y;
      if(t<lift)y=L*easeOut(t/lift);else if(t<lift+travel){const u=(t-lift)/travel,e=ease(u);x=fx+(tx-fx)*e;z=fz+(tz-fz)*e;y=L+H*Math.sin(Math.PI*u)}
      else if(t<lift+travel+hover){x=tx;z=tz;y=L+(L*.25)*easeOut((t-lift-travel)/hover)}else{x=tx;z=tz;const u=(t-lift-travel-hover)/drop;y=(cap?L*1.25:L)*(1-easeIn(u))}
      mover.position.set(x,y,z);if(info.promo&&t>lift+travel)glowMesh(mover,1.8*Math.pow((t-lift-travel)/(hover+drop),1.6))},end(){temps.remove(mover)}});
    if(info.promo)promote(info.t,now+main);
    if(cap){const cm=tmpMesh(info.cap,info.capSq),sliceAt=lift+travel+60;
      anims.push({t0:now+sliceAt-90,dur:90,step(p){cm.scale.set(1+.04*p,1-.06*p,1+.04*p)},end(){temps.remove(cm);slice(info.cap,info.capSq,info.mover)}})}
    if(info.castle){const rm=tmpMesh(info.castle.rv,info.castle.rf),a=wx(info.castle.rf),bx=wx(info.castle.rt),z=wz(info.castle.rf);
      anims.push({t0:now+main-120,dur:castle+120,step(p){const e=ease(p);rm.position.set(a+(bx-a)*e,.16*Math.sin(Math.PI*p),z)},end(){temps.remove(rm)}})}
    kick()}

  /* 吃子切割：一道斜向刀光，裁切平面把被吃的棋子切成兩半，沿刀痕兩側滑開、下墜、淡出，迸出金色火花 */
  const streakTex=(()=>{const c=document.createElement('canvas');c.width=256;c.height=32;const x=c.getContext('2d'),g=x.createLinearGradient(0,0,256,0);g.addColorStop(0,'rgba(255,240,200,0)');g.addColorStop(.3,'rgba(255,255,255,.95)');g.addColorStop(.5,'rgba(255,255,255,1)');g.addColorStop(.7,'rgba(255,255,255,.95)');g.addColorStop(1,'rgba(255,240,200,0)');
    x.fillStyle=g;x.fillRect(0,12,256,8);const v=x.createLinearGradient(0,0,0,32);v.addColorStop(0,'rgba(255,215,140,0)');v.addColorStop(.5,'rgba(255,215,140,.5)');v.addColorStop(1,'rgba(255,215,140,0)');x.globalCompositeOperation='lighter';x.fillStyle=v;x.fillRect(40,0,176,32);return new THREE.CanvasTexture(c)})();
  function slice(v,sq,mover){const now=clk(),sg0=mover>0?1:-1,c0=new THREE.Vector3(wx(sq),.5,wz(sq)),right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw)),n=right.clone().multiplyScalar(Math.SQRT1_2).add(new THREE.Vector3(0,Math.SQRT1_2*sg0,0)).normalize();
    for(const side of [1,-1]){const g=pieceMesh(v),pl=new THREE.Plane();g.position.set(wx(sq),0,wz(sq));if(Math.abs(v)===N)faceKnight(g,sq,v>0);
      g.traverse(o=>{if(o.isMesh){o.material=o.material.clone();Object.assign(o.material,{transparent:true,clippingPlanes:[pl],clipShadows:true,side:THREE.DoubleSide})}});temps.add(g);
      const nn=n.clone().multiplyScalar(side),base=g.position.clone(),off=new THREE.Vector3();
      const apply=p=>{off.copy(nn).multiplyScalar(.85*easeOut(p));off.y-=.3*p*p;g.position.copy(base).add(off);pl.setFromNormalAndCoplanarPoint(nn,c0.clone().add(off));const op=p<.5?1:1-(p-.5)/.5;g.traverse(o=>{if(o.isMesh)o.material.opacity=op})};apply(0);
      anims.push({t0:now,dur:820,step:apply,end(){temps.remove(g)}})}
    const sm=new THREE.SpriteMaterial({map:streakTex,transparent:true,depthTest:false,blending:THREE.AdditiveBlending,rotation:-sg0*Math.PI/4}),sp=new THREE.Sprite(sm);sp.position.copy(c0);sp.renderOrder=20;temps.add(sp);
    anims.push({t0:now-40,dur:460,step(p){const grow=Math.min(1,p/.3);sp.scale.set(2.3*easeOut(grow),.2*(1-.6*p),1);sm.opacity=p<.4?1:1-(p-.4)/.6},end(){temps.remove(sp)}});
    const cnt=28,pos=new Float32Array(cnt*3),vel=[];for(let i=0;i<cnt;i++){pos.set([c0.x,c0.y,c0.z],i*3);const a=Math.random()*Math.PI*2,u=Math.random()*.9+.2,sp2=1.6+Math.random()*2.2;vel.push(new THREE.Vector3(Math.cos(a)*sp2*.8,u*sp2,Math.sin(a)*sp2*.8))}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));const pm=new THREE.PointsMaterial({color:0xffd27a,size:.07,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}),pts=new THREE.Points(geo,pm);temps.add(pts);
    anims.push({t0:now,dur:650,step(p){const t=p*.65,a=geo.attributes.position;for(let i=0;i<cnt;i++){const w=vel[i];a.setXYZ(i,c0.x+w.x*t,c0.y+w.y*t-4.5*t*t,c0.z+w.z*t)}a.needsUpdate=true;pm.opacity=1-p},end(){temps.remove(pts);geo.dispose()}});kick()}

  /* 升變：士兵落地前全身漸亮，換成新棋子的瞬間金光最盛，再脈動兩下淡去；光柱升起、地面光環擴散、光點盤旋上升 */
  const radTex=(stops)=>{const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d'),g=x.createRadialGradient(64,64,0,64,64,64);for(const [o,col] of stops)g.addColorStop(o,col);x.fillStyle=g;x.fillRect(0,0,128,128);return new THREE.CanvasTexture(c)};
  const haloTex=radTex([[0,'rgba(255,250,225,1)'],[.3,'rgba(255,214,120,.8)'],[.7,'rgba(255,170,60,.25)'],[1,'rgba(255,170,60,0)']]);
  const beamTex=(()=>{const c=document.createElement('canvas');c.width=64;c.height=256;const x=c.getContext('2d'),h=x.createLinearGradient(0,0,64,0);h.addColorStop(0,'rgba(255,220,140,0)');h.addColorStop(.5,'rgba(255,250,230,1)');h.addColorStop(1,'rgba(255,220,140,0)');x.fillStyle=h;x.fillRect(0,0,64,256);
    x.globalCompositeOperation='destination-in';const v=x.createLinearGradient(0,0,0,256);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(.55,'rgba(0,0,0,.75)');v.addColorStop(1,'rgba(0,0,0,1)');x.fillStyle=v;x.fillRect(0,0,64,256);return new THREE.CanvasTexture(c)})();
  function glowMesh(g,amt){if(!g.userData.ownMat){g.traverse(o=>{if(o.isMesh)o.material=o.material.clone()});g.userData.ownMat=true}
    g.traverse(o=>{if(o.isMesh&&o.material.emissive){o.material.emissive.setHex(0xffa62b);o.material.emissiveIntensity=amt}})}
  let promoFx=null;
  function promote(sq,t0){promoFx={sq,t0};const x=wx(sq),z=wz(sq);
    const ring=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:haloTex,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));ring.rotation.x=-Math.PI/2;ring.position.set(x,.012,z);ring.renderOrder=4;ring.visible=false;temps.add(ring);
    anims.push({t0,dur:1100,step(p){ring.visible=true;const s=.6+2.4*easeOut(p);ring.scale.set(s,s,1);ring.material.opacity=p<.15?p/.15:1-(p-.15)/.85},end(){temps.remove(ring)}});
    const bm=new THREE.SpriteMaterial({map:beamTex,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}),beam=new THREE.Sprite(bm);beam.center.set(.5,0);beam.position.set(x,0,z);beam.renderOrder=21;beam.visible=false;temps.add(beam);
    anims.push({t0:t0-60,dur:1300,step(p){beam.visible=true;const up=easeOut(Math.min(1,p/.25));beam.scale.set(1.15*(1-.45*p),4.2*up,1);bm.opacity=p<.25?1:1-(p-.25)/.75},end(){temps.remove(beam)}});
    const cnt=34,pos=new Float32Array(cnt*3),seed=[];for(let i=0;i<cnt;i++){seed.push({a:Math.random()*Math.PI*2,r:.22+Math.random()*.25,v:1.2+Math.random()*1.6,d:Math.random()*.35});pos.set([x,0,z],i*3)}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));const pm=new THREE.PointsMaterial({color:0xffe08a,size:.075,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}),pts=new THREE.Points(geo,pm);pts.visible=false;temps.add(pts);
    anims.push({t0,dur:1500,step(p){pts.visible=true;const a=geo.attributes.position;for(let i=0;i<cnt;i++){const q=seed[i],u=Math.max(0,p-q.d)/(1-q.d),ang=q.a+u*4.2,rr=q.r*(1-.35*u);a.setXYZ(i,x+Math.cos(ang)*rr,.15+q.v*u*1.6,z+Math.sin(ang)*rr)}a.needsUpdate=true;pm.opacity=p<.2?p/.2:1-(p-.2)/.8},end(){temps.remove(pts);geo.dispose()}});kick()}
  function applyPromo(now){if(!promoFx)return false;const p=(now-promoFx.t0)/1500;if(p<0)return true;const g=pieces.children.find(o=>o.userData.sq===promoFx.sq);
    const amt=p>=1?0:2.6*Math.pow(1-p,1.5)*(.78+.22*Math.cos(p*Math.PI*4));if(g)glowMesh(g,amt);if(p>=1){promoFx=null;return false}return true}

  /* Checkmate：被將死的國王以底邊為軸往自己陣地倒下，彈一下後躺平 */
  let fall=null;
  function applyFall(now){if(!fall||!fall.mesh)return false;const p=Math.min(1,Math.max(0,(now-fall.t0)/950)),e=p<.72?Math.pow(p/.72,2):1-.07*Math.sin((p-.72)/.28*Math.PI),th=1.42*e,r=.38,g=fall.mesh,d=g.userData.dir;
    g.rotation.order='YXZ';g.rotation.x=th;g.position.set(wx(fall.sq)+d.x*r*(1-Math.cos(th)),r*Math.sin(th)*.92,wz(fall.sq)+d.z*r*(1-Math.cos(th)));return p<1}

  /* 點擊：先找棋子，再找棋格 */
  const ray=new THREE.Raycaster(),ndc=new THREE.Vector2(),plane=new THREE.Plane(new THREE.Vector3(0,1,0),0),hit=new THREE.Vector3();let down=null;
  function pick(e){const r=canvas.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ndc,camera);
    let pieceSq=-1,planeSq=-1;const hits=ray.intersectObjects(pieces.children,true);for(const h of hits){let o=h.object;while(o&&o.userData.sq===undefined)o=o.parent;if(o){pieceSq=o.userData.sq;break}}
    if(ray.ray.intersectPlane(plane,hit)){const c=Math.floor(hit.x+4),r2=Math.floor(hit.z+4);if(c>=0&&c<8&&r2>=0&&r2<8)planeSq=r2*16+c}
    /* 點到的格子是可走的目的地時優先採用（前排棋子常會擋住後面格子的下半部） */
    if(planeSq>=0&&state?.targets?.has(planeSq))return planeSq;return pieceSq>=0?pieceSq:planeSq}
  canvas.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY}});
  canvas.addEventListener('pointerup',e=>{if(!down)return;const moved=Math.hypot(e.clientX-down.x,e.clientY-down.y);down=null;if(moved>12)return;const sq=pick(e);opts.onPick?.(sq,e)});

  /* 畫面大小與繪製迴圈（只有變動或動畫時才重畫，省電） */
  function resize(){const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;
    /* 直立畫面視角放寬，讓整個棋盤都看得到 */
    camera.fov=30;camera.updateProjectionMatrix();fit();dirty=true;kick()}
  const ro=new ResizeObserver(resize);ro.observe(host);
  /* ---------- 將死演出：最後一子緩緩升高（頂點往看棋的人這側靠），到頂停一瞬再加速砸下；
     落下瞬間全盤棋子原地彈跳、鏡頭上下猛震、金色火花與衝擊波；輸方國王被震得比別人高三倍、在空中旋轉，落地後才倒下 ---------- */
  const FIN={RISE:1750,FALL:190,FLY:1150};FIN.HIT=FIN.RISE+FIN.FALL;FIN.END=FIN.HIT+1750;const PEAK=3.2;
  let mateFx=null,shake=0;
  function finale(info,king){const now=clk(),t=info.t,mover=info.mover>0?1:-1,v=info.promo?(info.mover*P):info.v;
    const fx=wx(info.f),fz=wz(info.f),tz=wz(t),vd=view===1?1:-1,c=tz*vd,pz=camName==='top'?tz*.8:vd*(c<-1.1?-1.1+(c+1.1)*.15:c);
    const g=tmpMesh(v,info.f),cm=info.cap?tmpMesh(info.cap,info.capSq):null;
    mateFx={t,king,t0:now,hit:false,g,cm,info,fx,fz,tx:wx(t),tz,pz,mover};kick()}
  function mateImpact(sq){const x=wx(sq),z=wz(sq),now=clk();
    const ring=new THREE.Mesh(new THREE.RingGeometry(.46,.62,56),new THREE.MeshBasicMaterial({color:0xfff0c8,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));ring.rotation.x=-Math.PI/2;ring.position.set(x,.02,z);temps.add(ring);
    anims.push({t0:now,dur:700,step(p){const s2=1+6*easeOut(p);ring.scale.set(s2,s2,1);ring.material.opacity=.9*(1-p)},end(){temps.remove(ring)}});
    const cnt=80,pos=new Float32Array(cnt*3),vel=[];for(let i=0;i<cnt;i++){pos.set([x,.1,z],i*3);const a=Math.random()*Math.PI*2,sp=1.6+Math.random()*3.4;vel.push([Math.cos(a)*sp,1.8+Math.random()*3.6,Math.sin(a)*sp])}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));const pm=new THREE.PointsMaterial({color:0xffd27a,size:.07,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}),pts=new THREE.Points(geo,pm);temps.add(pts);
    anims.push({t0:now,dur:950,step(p){const tt=p*.95,a=geo.attributes.position;for(let i=0;i<cnt;i++){const v=vel[i];a.setXYZ(i,x+v[0]*tt,Math.max(0,.1+v[1]*tt-7*tt*tt),z+v[2]*tt)}a.needsUpdate=true;pm.opacity=1-p*p},end(){temps.remove(pts);geo.dispose()}});
    shake=now}
  function applyMate(now){if(!mateFx)return false;const f=mateFx,t=now-f.t0,{RISE,HIT,FLY,END}=FIN;
    if(f.g&&!f.hit){if(t<RISE){const q=t/RISE,e=q<.85?ease(q/.85):1,hov=q<.85?0:.06*Math.sin((q-.85)/.15*Math.PI);f.g.position.set(f.fx+(f.tx-f.fx)*e,PEAK*e+hov,f.fz+(f.pz-f.fz)*e);f.g.rotation.x=-.25*e*f.mover}
      else{const u=Math.min(1,(t-RISE)/FIN.FALL),c=u*u*u;f.g.position.set(f.tx,PEAK*(1-c),f.pz+(f.tz-f.pz)*c);f.g.rotation.x=-.25*(1-u)*f.mover}}
    if(t>=HIT&&!f.hit){f.hit=true;if(f.g){f.g.position.set(f.tx,0,f.tz);f.g.rotation.x=0}mateImpact(f.t);if(f.cm){temps.remove(f.cm);slice(f.info.cap,f.info.capSq,f.info.mover);f.cm=null}opts.onSlam?.()}
    if(f.hit){for(const o of pieces.children){const sq=o.userData.sq;if(sq===undefined||sq===f.king)continue;const d=Math.hypot(wx(sq)-f.tx,wz(sq)-f.tz),lt=t-HIT-d*28;
      if(lt>0&&lt<900){const h=(.55-.035*Math.min(d,9))*Math.exp(-lt/230);o.position.y=Math.abs(Math.sin(lt/900*Math.PI*4.2))*h;o.rotation.z=Math.sin(lt*.05+sq)*.06*Math.exp(-lt/250)}else{o.position.y=0;o.rotation.z=0}}
      const k=pieces.children.find(o=>o.userData.sq===f.king);if(k){const d=Math.hypot(wx(f.king)-f.tx,wz(f.king)-f.tz),lt=t-HIT-d*28;if(k.userData.y0===undefined)k.userData.y0=k.rotation.y;const y0=k.userData.y0;
        if(lt>0&&lt<FLY){const u=lt/FLY,uu=Math.min(1,u/.82),H=3*(.55-.035*Math.min(d,9)),y=u<.82?H*Math.sin(Math.PI*uu):H*.09*Math.abs(Math.sin((u-.82)/.18*Math.PI*2))*(1-u)/.18,spin=easeOut(uu);
          k.rotation.order='YXZ';k.position.set(wx(f.king),y,wz(f.king));k.rotation.set(.3*Math.sin(spin*Math.PI*3)*(1-spin),y0+Math.PI*4*spin,.2*Math.sin(spin*Math.PI*2)*(1-spin))}
        else if(lt>=FLY&&lt<FLY+80){k.position.set(wx(f.king),0,wz(f.king));k.rotation.set(0,y0,0)}}}
    if(t>=END+300){if(f.g)temps.remove(f.g);mateFx=null;return false}
    return true}
  function finaleSkip(){if(!mateFx)return;const f=mateFx;if(f.g)temps.remove(f.g);if(f.cm)temps.remove(f.cm);if(!f.hit)mateImpact(f.t);mateFx=null;for(const o of pieces.children){o.position.y=0;o.rotation.z=0}dirty=true;kick()}
  function frame(){clearTimeout(wd);const now=clk();raf=0;let busy=false;
    if(camMix){const p=Math.min(1,(now-camMix.t0)/camMix.dur);camMix.e=ease(p);if(p>=1)camMix=null;busy=true}
    if(fall&&applyFall(now))busy=true;if(promoFx&&applyPromo(now))busy=true;
    if(camAnim){const p=Math.min(1,(now-camAnim.t0)/camAnim.dur);yaw=camAnim.from+(camAnim.to-camAnim.from)*ease(p);if(p>=1){yaw=view===1?0:Math.PI;camAnim=null}busy=true}
    for(const a of anims.slice()){if(now<a.t0){busy=true;continue}const p=Math.min(1,(now-a.t0)/a.dur);try{a.step(p);if(p>=1){anims.splice(anims.indexOf(a),1);a.end()}else busy=true}catch(e){const i=anims.indexOf(a);if(i>=0)anims.splice(i,1);busy=true;dirty=true;console.error(e)}}
    if(applyMate(now))busy=true;if(shake)busy=true;
    placeCam();renderer.render(scene,camera);dirty=false;
    if(perf){perf.frames.push(now);if(perf.frames.length>=perf.n){const f=perf.frames,avg=(f.at(-1)-f[0])/(f.length-1),cb=perf.cb;perf=null;cb(avg)}else busy=true}
    /* 動畫結束時可能接著開始下一段（例如被吃的子被撞飛），還有動畫在排就要繼續跑，不然會停在半路直到下一次點擊 */
    if(busy||dirty||anims.length)kick()}
  /* 保險：有些手機偶爾會漏掉畫面更新（requestAnimationFrame 沒回來），動畫就卡在半路；超過 0.25 秒沒更新就主動補一格 */
  let wd=0;function kick(){if(!raf)raf=requestAnimationFrame(frame);clearTimeout(wd);wd=setTimeout(()=>{if(document.hidden)return;if(raf){cancelAnimationFrame(raf);raf=0}frame()},250)}
  /* 流暢度測試：連續畫 n 張，回報平均每張毫秒數 */
  function perfTest(cb,n=50){perf={frames:[],n,cb};kick()}
  function destroy(){cancelAnimationFrame(raf);clearTimeout(wd);ro.disconnect();renderer.dispose();pmrem.dispose();canvas.remove()}
  resize();
  /* 預熱：頁面空閒時先把之後才會出現的特效（標示、光暈、衝擊波、火花、光束）的著色器與貼圖準備好，第一次出現時不會卡一下 */
  function warmUp(list){const g=new THREE.Group();for(const o of list){o.position.set(0,-40,0);o.traverse(c=>{c.frustumCulled=false});g.add(o)}scene.add(g);
    const fin=()=>{try{renderer.render(scene,camera)}catch(e){}scene.remove(g);g.traverse(o=>{if(o.geometry)o.geometry.dispose()});dirty=true;kick()};
    try{(renderer.compileAsync?renderer.compileAsync(scene,camera):Promise.resolve()).then(fin,fin)}catch(e){fin()}}
  const wPts=(m)=>{const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(3),3));return new THREE.Points(geo,m)};
  const wQuad=m=>new THREE.Mesh(new THREE.PlaneGeometry(.1,.1),m);
  (window.requestIdleCallback||(f=>setTimeout(f,400)))(()=>warmUp([wQuad(new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.5,depthWrite:false})),wQuad(new THREE.MeshBasicMaterial({map:glowTex,transparent:true,depthWrite:false})),wQuad(new THREE.MeshBasicMaterial({map:haloTex,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending})),wPts(new THREE.PointsMaterial({color:0xffd27a,size:.07,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false})),new THREE.Sprite(new THREE.SpriteMaterial({map:streakTex,transparent:true,depthTest:false,blending:THREE.AdditiveBlending})),new THREE.Sprite(new THREE.SpriteMaterial({map:beamTex,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}))]),{timeout:1500});
  /* 棋格中心在畫面上的位置（測試與定位用） */
  function screenOf(sq){placeCam();camera.updateMatrixWorld();const v=new THREE.Vector3(wx(sq),0,wz(sq)).project(camera),r=canvas.getBoundingClientRect();return {x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height}}
  return {update,animate,finale,finaleSkip,FIN,setView,setCam,perfTest,destroy,canvas,resize,screenOf}
}
