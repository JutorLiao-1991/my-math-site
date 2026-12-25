/* 黑白棋、西瓜棋、英國十字戲配樂測試：node tests/test_board_game_music.cjs
   檢查樂譜（小節完整、音在調內、三首不同、同時發聲數）與播放器（開始、停止、背景凍結後不補播）。 */
'use strict';
globalThis.self = globalThis; // 和瀏覽器一樣從全域拿 AudioContext，測試才能換成假的
const assert = require('node:assert/strict'), path = require('node:path'), M = require(path.join(__dirname, '../games/board_game_music.js'));
assert.deepEqual(Object.keys(M.SONGS), ['reversi', 'watermelon', 'ludo']); assert.equal(M.midi('A4'), 69); assert.equal(M.midi('Bb3'), 58); assert.throws(() => M.create('xiangqi'));
const tunes = [];
for (const [name, S] of Object.entries(M.SONGS)) {
  const e = M.events(name), lead = e.list.filter(x => x.lead), scale = new Set(S.scale.split(' ').map(n => M.midi(n + '4') % 12)); tunes.push(lead.map(x => x.m).join());
  assert.equal(e.len, e.harmony, name + ' 旋律與和聲要一樣長'); assert.equal(e.len % S.bar, 0); assert.equal(e.len / S.bar, 24); assert.equal(S.form.reduce((n, f) => n + f[1], 0), e.len); assert.ok(e.len * 60 / S.bpm > 45, '一輪不要太短，免得重複');
  let b = 0; for (const x of S.lead.trim().split(/\s+/)) { const d = +x.split('/')[1]; assert.ok(d > 0 && b % S.bar + d <= S.bar + 1e-9, `${name} 第 ${Math.floor(b / S.bar) + 1} 小節拍數不對`); b += d; }
  for (const x of e.list) { assert.ok(M.VOICES[x.i], x.i); assert.ok(x.b >= 0 && x.b < e.len && x.d > 0 && x.v > 0 && x.v < .2); if (!['shaker', 'snare'].includes(x.i)) { assert.ok(x.m >= 28 && x.m <= 90, name + ' 音域 ' + x.m); assert.ok(scale.has(x.m % 12), `${name} 調外音 ${x.m}`); } }
  for (let t = 0; t < e.len; t += .5) assert.ok(e.list.filter(x => x.b <= t && x.b + x.d > t).length <= 14, name + ' 同時發聲太多');
}
assert.equal(new Set(tunes).size, 3);

/* 假的音訊環境：只記錄排了幾個音、排在什麼時間 */
const made = [], param = () => ({ value: 1, setValueAtTime(v, t) { assert.ok(Number.isFinite(v) && Number.isFinite(t)); }, exponentialRampToValueAtTime(v) { assert.ok(v > 0); }, setTargetAtTime(v, t) { assert.ok(Number.isFinite(t)); this.value = v; }, cancelScheduledValues() { } });
class Ctx {
  constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 8000; this.destination = {}; this.at = []; made.push(this); }
  resume() { return Promise.resolve(); } node(x) { return { connect(o) { return o; }, disconnect() { }, ...x }; } src() { const at = this.at; return this.node({ type: '', buffer: null, frequency: param(), start(t) { at.push(t); }, stop() { } }); }
  createOscillator() { return this.src(); } createBufferSource() { return this.src(); } createGain() { return this.node({ gain: param() }); } createBiquadFilter() { return this.node({ frequency: param(), Q: param() }); }
  createDynamicsCompressor() { return this.node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }); } createBuffer(c, n) { const d = new Float32Array(n); return { getChannelData: () => d }; }
}
globalThis.AudioContext = Ctx;
/* 用假的計時器推進時間 */
const real = globalThis.setInterval, stop = globalThis.clearInterval; let tick = null; globalThis.setInterval = f => { tick = f; return 1; }; globalThis.clearInterval = () => { tick = null; };
for (const name of Object.keys(M.SONGS)) {
  const p = M.create(name), c = p.unlock(); assert.equal(p.unlock(), c, '共用同一個音訊環境'); assert.equal(p.playing, false); assert.equal(c.at.length, 0, '沒按配樂就不出聲'); p.music(true); assert.equal(p.playing, true); assert.ok(c.at.length > 0); p.music(true);
  for (let t = 0; t < 130; t += .2) { c.currentTime = t; const n = c.at.length; tick(); for (const x of c.at.slice(n)) assert.ok(x >= t && x < t + 1.2, '只往前排一小段'); } assert.ok(c.at.some(t => t > 125), '會循環播放');
  let n = c.at.length; c.currentTime = 160; tick(); assert.ok(c.at.length - n < 260, '凍結後醒來不補播 ' + (c.at.length - n)); assert.ok(c.at.slice(n).every(t => t >= 160)); n = c.at.length; c.currentTime = 5000; tick(); assert.ok(c.at.length - n < 260);
  p.music(false); assert.equal(p.playing, false); assert.equal(tick, null);
}
globalThis.setInterval = real; globalThis.clearInterval = stop; delete globalThis.AudioContext; assert.doesNotThrow(() => { const p = M.create('ludo'); p.music(true); p.music(false); }, '沒有聲音裝置也不出錯');
console.log('board game music checks passed'); process.exit(0);
