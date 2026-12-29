// 自習室專用的迷你 WebGL2 層：建模、合批、一盞有陰影的檯燈。沒有第三方套件。
import { apply, mul, unit } from "./layout.js";

// ---------- 建模：每個零件回傳 { p, n, i } ----------
function smooth(p, i) { // 共用頂點的平滑法線
  const n = new Array(p.length).fill(0);
  for (let t = 0; t < i.length; t += 3) {
    const [a, b, c] = [i[t] * 3, i[t + 1] * 3, i[t + 2] * 3], u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const o of [a, b, c]) for (let k = 0; k < 3; k++) n[o + k] += f[k];
  }
  for (let o = 0; o < n.length; o += 3) { const u = unit(n.slice(o, o + 3)); n[o] = u[0]; n[o + 1] = u[1]; n[o + 2] = u[2]; }
  return n;
}
function grid(nu, nv, at, wrapU = false) {
  const p = [], i = [], row = nu + 1;
  for (let v = 0; v <= nv; v++) for (let u = 0; u <= nu; u++) p.push(...at(u / nu, v / nv));
  for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) { const a = v * row + u; i.push(a, a + 1, a + row, a + 1, a + row + 1, a + row); }
  const n = smooth(p, i);
  if (wrapU) for (let v = 0; v <= nv; v++) { const a = v * row * 3, b = a + nu * 3, m = unit([0, 1, 2].map((k) => n[a + k] + n[b + k])); for (let k = 0; k < 3; k++) n[a + k] = n[b + k] = m[k]; }
  return { p, n, i };
}
// 圓角方塊；r 是倒角，讓邊緣吃得到光
export function box(w, h, d, r = 0.03, k = 1) {
  const half = [w / 2, h / 2, d / 2]; r = Math.min(r, ...half);
  const p = [], n = [], i = [], cuts = []; // 每一面：中間一格，邊緣 k 格倒角
  for (let a = 0; a <= k; a++) cuts.push([-1, a / k]);
  for (let a = k; a >= 0; a--) cuts.push([1, a / k]);
  for (const [ax, ux, vx, sign] of [[0, 2, 1, -1], [0, 2, 1, 1], [1, 0, 2, -1], [1, 0, 2, 1], [2, 1, 0, -1], [2, 1, 0, 1]]) {
    const base = p.length / 3, m = cuts.length;
    for (const [sv, tv] of cuts) for (const [su, tu] of cuts) {
      const e = [0, 0, 0]; e[ax] = sign; e[ux] = su * (1 - tu); e[vx] = sv * (1 - tv);
      const u = unit(e), q = [0, 0, 0];
      for (const c of [0, 1, 2]) q[c] = (c === ax ? sign : c === ux ? su : sv) * (half[c] - r) + u[c] * r;
      p.push(...q); n.push(...u);
    }
    for (let v = 0; v < m - 1; v++) for (let u = 0; u < m - 1; u++) { const a = base + v * m + u; i.push(...(sign > 0 ? [a, a + m, a + 1, a + 1, a + m, a + m + 1] : [a, a + 1, a + m, a + 1, a + m + 1, a + m])); }
  }
  return { p, n, i };
}
export const ellipsoid = (rx, ry, rz, k = 14) => { // 法線用解析解
  const o = grid(k, Math.ceil(k * 0.7), (u, v) => { const a = u * 2 * Math.PI, b = v * Math.PI; return [-rx * Math.cos(a) * Math.sin(b), -ry * Math.cos(b), -rz * Math.sin(a) * Math.sin(b)]; });
  for (let q = 0; q < o.p.length; q += 3) { const u = unit([o.p[q] / rx ** 2, o.p[q + 1] / ry ** 2, o.p[q + 2] / rz ** 2]); o.n[q] = u[0]; o.n[q + 1] = u[1]; o.n[q + 2] = u[2]; }
  return o;
};
// 旋轉體；pts 是 [半徑, 高度]，由下往上走是外側
export const lathe = (pts, k = 24) => grid(k, pts.length - 1, (u, v) => { const [r, y] = pts[Math.round(v * (pts.length - 1))], a = u * 2 * Math.PI; return [Math.cos(a) * r, y, -Math.sin(a) * r]; }, true);
export function tube(path, r, k = 8) { // 沿折線的圓管
  const T = path.map((_, j) => unit([0, 1, 2].map((c) => path[Math.min(j + 1, path.length - 1)][c] - path[Math.max(j - 1, 0)][c])));
  return grid(k, path.length - 1, (u, v) => {
    const j = Math.round(v * (path.length - 1)), t = T[j], ref = Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const x = unit([t[1] * ref[2] - t[2] * ref[1], t[2] * ref[0] - t[0] * ref[2], t[0] * ref[1] - t[1] * ref[0]]), y = [t[1] * x[2] - t[2] * x[1], t[2] * x[0] - t[0] * x[2], t[0] * x[1] - t[1] * x[0]];
    const a = u * 2 * Math.PI, rr = Array.isArray(r) ? r[j] : r;
    return [0, 1, 2].map((c) => path[j][c] + rr * (Math.cos(a) * x[c] + Math.sin(a) * y[c]));
  }, true);
}
export const arc = (r, from, to, k = 12, at = [0, 0, 0]) => Array.from({ length: k + 1 }, (_, j) => { const a = ((from + ((to - from) * j) / k) * Math.PI) / 180; return [at[0] + r * Math.cos(a), at[1] + r * Math.sin(a), at[2]]; });
// 可以彎的薄片（便利貼、信紙）：正面朝 +z
export const sheet = (w, h, bend = () => 0, nx = 1, ny = 1) => grid(nx, ny, (u, v) => { const x = (u - 0.5) * w, y = (v - 0.5) * h; return [x, y, bend(x / w, y / h)]; });
// 平面多邊形柱（信封蓋），逆時針
export function prism(poly, d) {
  const p = [], i = [], n = [], face = (z, s) => { const b = p.length / 3; for (const [x, y] of poly) { p.push(x, y, z); n.push(0, 0, s); } for (let k = 1; k < poly.length - 1; k++) i.push(...(s > 0 ? [b, b + k, b + k + 1] : [b, b + k + 1, b + k])); };
  face(d, 1); face(0, -1);
  poly.forEach(([x, y], k) => { const [X, Y] = poly[(k + 1) % poly.length], u = unit([Y - y, x - X, 0]), b = p.length / 3; p.push(x, y, 0, X, Y, 0, X, Y, d, x, y, d); for (let q = 0; q < 4; q++) n.push(...u); i.push(b, b + 1, b + 2, b, b + 2, b + 3); });
  return { p, n, i };
}

// 把零件合成一批：同一批只畫一次。mat 是材質編號（見片段著色器），存在顏色的 alpha
export class Batch {
  constructor() { this.v = []; this.i = []; }
  add(part, color, mat = 0, m = null, tint = null) {
    const base = this.v.length, rgb = typeof color === "string" ? [1, 3, 5].map((k) => parseInt(color.slice(k, k + 2), 16)) : color;
    for (let k = 0; k < part.p.length; k += 3) {
      let p = part.p.slice(k, k + 3), n = part.n.slice(k, k + 3);
      const c = tint ? tint(p, rgb) : rgb;
      if (m) { const o = apply(m, [0, 0, 0]); p = apply(m, p); n = unit(apply(m, n).map((x, q) => x - o[q])); }
      this.v.push([...p, ...n, ...c, mat]);
    }
    for (const k of part.i) this.i.push(base + k);
    return this;
  }
}

const VS = `#version 300 es
in vec3 aP,aN;in vec4 aC;uniform mat4 uVP,uM,uL;out vec3 vW,vN,vO;out vec4 vC,vS;
void main(){vec4 w=uM*vec4(aP,1.);vW=w.xyz;vN=mat3(uM)*aN;vO=aP;vC=aC;vS=uL*vec4(vW+normalize(vN)*.025,1.);gl_Position=uVP*w;}`;
const FS = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 vW,vN,vO;in vec4 vC,vS;
uniform vec3 uEye,uLP,uLD;uniform float uLamp,uAlpha,uGlow,uHall,uFine;uniform sampler2D uNoise;uniform sampler2DShadow uShadow;out vec4 o;
float shade(){vec3 p=vS.xyz/vS.w*.5+.5;if(vS.w<=0.||p.x<=0.||p.y<=0.||p.x>=1.||p.y>=1.)return 1.;p.z-=.0012;
 if(uFine<.5)return texture(uShadow,p);float t=1.6/1024.,a=0.;
 a+=texture(uShadow,p+vec3(-t,-t*.4,0));a+=texture(uShadow,p+vec3(t*.4,-t,0));a+=texture(uShadow,p+vec3(t,t*.4,0));a+=texture(uShadow,p+vec3(-t*.4,t,0));return a*.25;}
void main(){
 int m=int(vC.a*255.+.5);vec3 c=vC.rgb*vC.rgb;vec3 N=normalize(vN),V=normalize(uEye-vW);
 // 不受光的特效：13 光暈、14 接觸陰影、15 走廊地上的光
 if(m==13){float r=1.-min(1.,length(vO.xy));o=vec4(c*r*r*r*uLamp*uAlpha,0.);return;}
 if(m==14){vec2 q=1.-abs(vO.xy);float a=smoothstep(0.,.55,q.x)*smoothstep(0.,.55,q.y);o=vec4(0.,0.,0.,a*vC.r*uAlpha);return;}
 if(m==15){vec2 q=vO.xy;float a=(1.-smoothstep(.55,1.,abs(q.x)))*smoothstep(-1.,.6,q.y);o=vec4(c*a*uGlow*.55,0.);return;}
 float g=1.,sp=0.,gl=16.;
 if(m==1||m==2){vec2 q=m==1?vec2(vW.x*.045,vW.z*.55+vW.y*.4):vec2(vO.y*.05,vO.x*.6+vO.z*.3);float a=texture(uNoise,q).r,b=texture(uNoise,q*vec2(3.1,4.3)+.37).g;g=.62+.5*a+.26*b;c*=mix(vec3(1.),vec3(.93,.86,.8),b);sp=.1;gl=22.;}
 else if(m==3){sp=1.1;gl=38.;}
 else if(m==7){vec2 q=abs(fract(vO.xy*5.5)-.5);vec2 w=fwidth(vO.xy*5.5);float l=max(smoothstep(.5-w.x*1.1,.5,q.x),smoothstep(.5-w.y*1.1,.5,q.y));c=mix(c,vec3(.36,.5,.6),l*.5*step(.5,N.z+.6));}
 else if(m==9){g=.88+.24*texture(uNoise,vO.xy*.9).g;}
 else if(m==10){g=.8+.36*texture(uNoise,vW.xy*.11+vW.z*.05).r;}
 else if(m==11){sp=.35;gl=30.;}
 c*=g;
 vec3 L=uLP-vW;float d=length(L);L/=d;float nl=dot(N,L),w=max(0.,(nl+.18)/1.18);
 float cone=smoothstep(.12,.72,dot(-L,uLD)),at=1./(1.+.085*d*d),sh=nl>-.18?shade():0.;
 vec3 warm=vec3(1.,.67,.36);
 vec3 li=warm*uLamp*(cone*at*w*(.1+.9*sh)*5.0+.34*max(0.,nl*.5+.5)/(1.+.11*d*d));
 li+=mix(vec3(.030,.022,.020),vec3(.070,.060,.066),N.y*.5+.5)*(1.-uHall*.35);
 li+=vec3(.035,.055,.11)*max(0.,dot(N,normalize(vec3(-.5,.75,.35))));
 li+=uHall*(vec3(.17,.19,.27)*(.45+.55*max(0.,dot(N,normalize(vec3(.25,.6,.75))))));
 li+=warm*(.045+.10*uLamp)*max(0.,dot(N,vec3(-.18,.30,.936)))*(1.-uHall); // 桌面反射的補光，讓朝學生的面不會全黑
 vec3 col=c*li;
 if(sp>0.){vec3 H=normalize(L+V);col+=(m==3?c*1.6:vec3(1.))*warm*pow(max(0.,dot(N,H)),gl)*sp*uLamp*cone*at*sh*1.8;if(m==3)col+=c*.10*pow(1.-max(0.,dot(N,V)),2.);}
 if(m==8){col+=c*.10*pow(1.-max(0.,dot(N,V)),3.)*(1.+uLamp);}
 if(m==4)col=c*(.25+2.6*uLamp);
 if(m==5)col=c*(.35+1.25*uGlow)*(.82+.3*texture(uNoise,vO.xy*.35).r);
 if(m==6)col=c*.95;
 col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
 o=vec4(sqrt(clamp(col,0.,1.))*uAlpha,uAlpha);}`;
const SVS = `#version 300 es
in vec3 aP;uniform mat4 uVP,uM;void main(){gl_Position=uVP*(uM*vec4(aP,1.));}`;
const SFS = "#version 300 es\nprecision lowp float;void main(){}";
const ATTR = ["aP", "aN", "aC"];

export const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

// caveat：瀏覽器說會很慢（軟體算圖）時就不要給 context
export async function createGL(canvas, { caveat = true, fine = true, shadow = 1024 } = {}) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, depth: true, stencil: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: caveat, preserveDrawingBuffer: false });
  if (!gl) return null;
  const compile = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
    ATTR.forEach((a, k) => gl.bindAttribLocation(p, k, a));
    gl.linkProgram(p); return p;
  };
  const main = compile(VS, FS), depth = compile(SVS, SFS);
  // 有平行編譯就讓出主執行緒，門前的動畫不會卡住
  const par = gl.getExtension("KHR_parallel_shader_compile");
  if (par) for (let k = 0; k < 400 && !gl.isContextLost() && !(gl.getProgramParameter(main, par.COMPLETION_STATUS_KHR) && gl.getProgramParameter(depth, par.COMPLETION_STATUS_KHR)); k++) await new Promise((r) => setTimeout(r, 8));
  if (gl.isContextLost()) return null;
  for (const p of [main, depth]) if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`著色器：${gl.getProgramInfoLog(p) || gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join("")}`);
  const uni = (p, names) => Object.fromEntries(names.map((u) => [u, gl.getUniformLocation(p, u)]));
  const U = uni(main, ["uVP", "uM", "uL", "uEye", "uLP", "uLD", "uLamp", "uAlpha", "uGlow", "uHall", "uFine", "uNoise", "uShadow"]), SU = uni(depth, ["uVP", "uM"]);

  // 木紋、紙纖維、牆面共用的雜訊貼圖；固定種子，靜態圖重拍也一樣
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), N = 128;
  const noise = (cell) => { const n = N / cell, g = Array.from({ length: n * n }, rnd); return (x, y) => { const X = x / cell, Y = y / cell, i = Math.floor(X), j = Math.floor(Y), f = X - i, h = Y - j, s = (t) => t * t * (3 - 2 * t), at = (a, b) => g[(b % n) * n + (a % n)]; const a = at(i, j) + (at(i + 1, j) - at(i, j)) * s(f), b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * s(f); return a + (b - a) * s(h); }; };
  const a = noise(32), b = noise(8), c = noise(2), px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (y * N + x) * 4; px[k] = 255 * (0.5 * a(x, y) + 0.35 * b(x, y) + 0.15 * c(x, y)); px[k + 1] = 255 * (0.35 * b(x, y) + 0.65 * c(x, y)); px[k + 3] = 255; }
  const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);

  const smap = gl.createTexture(), fbo = gl.createFramebuffer();
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, smap);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, shadow, shadow);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, smap, 0);
  gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const stats = { triangles: 0, draws: 0, buffers: 0 };
  function mesh(batch) {
    const n = batch.v.length, buf = new ArrayBuffer(n * 20), f = new Float32Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf);
    batch.v.forEach((v, k) => { f.set(v.slice(0, 3), k * 5); i8.set(v.slice(3, 6).map((x) => Math.round(x * 127)), k * 20 + 12); u8.set(v.slice(6, 10).map((x) => Math.min(255, x)), k * 20 + 16); });
    const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(), idx = n > 65535 ? new Uint32Array(batch.i) : new Uint16Array(batch.i);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 20, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); gl.bindVertexArray(null);
    stats.buffers += buf.byteLength + idx.byteLength;
    return { vao, count: idx.length, type: n > 65535 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, free() { gl.deleteVertexArray(vao); gl.deleteBuffer(vb); gl.deleteBuffer(ib); stats.buffers -= buf.byteLength + idx.byteLength; } };
  }
  const draw = (o, u) => { gl.uniformMatrix4fv(u.uM, false, o.m || IDENT); gl.bindVertexArray(o.mesh.vao); gl.drawElements(gl.TRIANGLES, o.mesh.count, o.mesh.type, 0); stats.draws++; stats.triangles += o.mesh.count / 3; };

  // items：{ mesh, m, alpha, cast, fx }；fx 是 "add"（光暈）或 "blend"（接觸陰影）
  function render(items, cam, light, { shadows = true } = {}) {
    stats.draws = stats.triangles = 0;
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
    if (shadows) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, shadow, shadow); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(depth); gl.uniformMatrix4fv(SU.uVP, false, light.vp); gl.disable(gl.CULL_FACE);
      for (const o of items) if (o.cast && (o.alpha ?? 1) > 0.5) draw(o, SU);
      gl.enable(gl.CULL_FACE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0.05, 0.04, 0.045, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(main); gl.uniformMatrix4fv(U.uVP, false, mul(cam.p, cam.v)); gl.uniformMatrix4fv(U.uL, false, light.vp);
    gl.uniform3fv(U.uEye, cam.eye); gl.uniform3fv(U.uLP, light.at); gl.uniform3fv(U.uLD, light.dir);
    gl.uniform1f(U.uLamp, light.lamp); gl.uniform1f(U.uGlow, light.glow); gl.uniform1f(U.uHall, light.hall); gl.uniform1f(U.uFine, fine ? 1 : 0);
    gl.uniform1i(U.uNoise, 0); gl.uniform1i(U.uShadow, 1); gl.uniform1f(U.uAlpha, 1);
    for (const o of items) if (!o.fx && (o.alpha ?? 1) >= 1) draw(o, U);
    gl.enable(gl.BLEND);
    for (const o of items) {
      const alpha = o.alpha ?? 1; if ((!o.fx && alpha >= 1) || alpha <= 0.004) continue;
      gl.depthMask(!o.fx); gl.blendFunc(gl.ONE, o.fx === "add" ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); gl.uniform1f(U.uAlpha, alpha); draw(o, U);
    }
    gl.depthMask(true); gl.bindVertexArray(null);
  }
  return { gl, mesh, render, stats, lose: () => gl.getExtension("WEBGL_lose_context")?.loseContext() };
}
