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
for (const v of [1, 2, 3]) { assert.ok(A.IDENT[v].name && A.IDENT[v].note); const c = fakeCtx(); assert.ok(A.IDENT[v].play(c, c.destination, 0) > 0); n++; }
A.setIdent(2); assert.equal(A.ident, 2); A.setIdent(9); assert.equal(A.ident, 2);
A.setMuted(true); assert.equal(A.muted, true); A.play('tap');       /* 靜音時完全不碰 AudioContext */
console.log(`${n} Rummikub audio checks passed`);
