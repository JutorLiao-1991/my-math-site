const assert = require('node:assert/strict');
const A = require('../games/rummikub_audio.js');
/* 以假的 AudioContext 驗證：每個音效都能排程、不丟例外、至少建立一個振盪器或雜訊來源 */
function fakeCtx() {
  const made = { osc: 0, src: 0 };
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
  const node = () => ({ connect() {}, start() {}, stop() {}, gain: param(), frequency: param(), Q: param(), type: '', buffer: null });
  return { made, sampleRate: 44100, destination: node(),
    createOscillator() { made.osc++; return node(); }, createGain: node, createBiquadFilter: node,
    createBufferSource() { made.src++; return node(); }, createBuffer: (n, len) => ({ getChannelData: () => new Float32Array(len) }) };
}
let n = 0;
for (const name of Object.keys(A.SOUNDS)) {
  const c = fakeCtx();
  const dur = A.SOUNDS[name](c, c.destination, 0);
  assert.ok(dur > 0 && dur < 3, name);
  assert.ok(c.made.osc + c.made.src > 0, name);
  n++;
}
assert.equal(A.IDENT.name, '靈光');                       /* 識別音定版：靈光，沒有其他版本可選 */
assert.equal(typeof A.setIdent, 'undefined'); assert.equal(typeof A.previewIdent, 'undefined');
{ const c = fakeCtx(); assert.ok(A.IDENT.play(c, c.destination, 0) > 0); assert.equal(c.made.osc > 10, true); n++; }
A.setMuted(true); assert.equal(A.muted, true); A.play('tap');       /* 靜音時完全不碰 AudioContext */
/* 蓋章音效：只在「落下」時機響、同一場勝利只響一次、遵守靜音、失敗不丟例外 */
{
  assert.equal(typeof A.SOUNDS.stamp, 'function');
  const played = [], timers = [], listeners = {};
  const el = { addEventListener(ev, fn) { listeners[ev] = fn; } };
  const setT = (fn, ms) => { const t = { ms, done: false, fn: () => { if (!t.done) { t.done = true; fn(); } } }; timers.push(t); };   /* 每個計時器只會響一次，像真的 setTimeout */
  const playFn = (name) => played.push(name);
  const token = {};
  assert.equal(A.stampOnLand(el, token, { setT, playFn }), true);
  assert.equal(played.length, 0, '動畫一開始不響');
  listeners.animationstart();                                        /* 動畫開始 → 排在落下那一刻 */
  const land = timers.find((t) => t.ms === A.STAMP_LAND_MS); assert.ok(land, '落下時機 = 動畫 60% 處');
  assert.equal(A.STAMP_LAND_MS, 300);
  assert.equal(played.length, 0); land.fn(); assert.deepEqual(played, ['stamp']);
  timers.forEach((t) => t.fn()); listeners.animationstart && listeners.animationstart();     /* 保險計時器、重複事件都不再響 */
  assert.equal(played.length, 1, '保險計時器不重複');
  assert.equal(A.stampOnLand(el, token, { setT, playFn }), false); assert.equal(played.length, 1, '同一場勝利重繪不重複');
  const played2 = []; A.stampOnLand(null, {}, { reduce: true, setT, playFn: (x) => played2.push(x) }); assert.deepEqual(played2, ['stamp']);   /* 減少動態：沒有動畫就直接響 */
  assert.doesNotThrow(() => A.stampOnLand(el, {}, { setT, playFn: () => { throw new Error('boom'); } }) || timers.forEach((t) => t.fn()));
  n++;
}
console.log(`${n} Rummikub audio checks passed`);
