/* 日式麻將的聲音與試聽清單：node tests/test_riichi_audio.cjs
   檢查樂譜、立直加速、音效、役滿時間表、播放器（未觸控前不出聲、音量、靜音、凍結後不補播），以及試聽清單的牌局真的走得到。 */
'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), G = (f) => require(path.join(__dirname, '../games', f));
const A = G('riichi_audio.js'), C = G('riichi_core.js'), AI = G('riichi_ai.js');
let n = 0; const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

/* ── 樂譜 ── */
{
  const S = A.SONG, scale = new Set(S.scale.split(' ').map((x) => A.midi(x + '4') % 12)), pitched = ['koto', 'shami', 'shaku', 'bass', 'strings'];
  assert.equal(S.beats, S.bars * 4, '旋律總拍數'); assert.equal(S.harmony.split(' ').length, S.bars, '一小節一個和弦'); assert.equal(A.STEPS, S.bars * 16);
  let b = 0; for (const x of S.lead.trim().split(/\s+/)) { const d = +x.split('/')[1]; assert.ok(d > 0 && b % 4 + d <= 4, `第 ${Math.floor(b / 4) + 1} 小節拍數不對`); b += d; }
  assert.ok(S.beats * 60 / A.MOODS[0].bpm > 60, '一輪超過一分鐘，不容易膩');
  const dens = A.MOODS.map((m, k) => { let c = 0; for (let i = 0; i < A.STEPS; i++) for (const e of A.arrange(i, k)) { c++; assert.ok(A.VOICES[e.i], e.i); assert.ok(e.v > 0 && e.v <= .2 && e.d > 0); if (pitched.includes(e.i)) { assert.ok(e.m >= 38 && e.m <= 98, '音域 ' + e.m); assert.ok(scale.has(e.m % 12), `調外音 ${e.i} ${e.m}`); } } return c / A.STEPS * 4 * m.bpm / 60; });
  const lead = (k) => { let t = ''; for (let i = 0; i < A.STEPS; i++) for (const e of A.arrange(i, k)) if (e.lead) t += i + ':' + e.m + ' '; return t; };
  for (const k of [1, 2, 3]) assert.equal(lead(k), lead(0), '加速後還是同一段旋律');
  ok(`樂譜 ${S.bars} 小節、音都在調內；每秒音數 ${dens.map((x) => x.toFixed(0)).join('、')}`);
  const bpm = A.MOODS.map((m) => m.bpm); assert.ok(bpm[1] >= bpm[0] * 1.25 && bpm[2] > bpm[1] && bpm[3] >= bpm[0] * 1.5, bpm.join());
  assert.ok(dens[1] > dens[0] * 1.8 && dens[2] > dens[1] * 1.2 && dens[3] > dens[2] * 1.4); assert.ok(![...Array(A.STEPS).keys()].some((i) => A.arrange(i, 0).some((e) => e.i === 'taiko'))); for (const k of [1, 2, 3]) assert.ok(A.arrange(0, k).some((e) => e.i === 'taiko'), '立直後要有太鼓');
  ok(`立直加速：${bpm.join('、')} 拍，編曲一級比一級密，立直後才出現太鼓`);
}

/* ── 假的音訊環境：記錄每個發聲的時間與頻率 ── */
const made = [];
class Ctx {
  constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 4000; this.destination = {}; this.at = []; this.gains = []; made.push(this); }
  resume() { this.state = 'running'; return Promise.resolve(); } suspend() { this.state = 'suspended'; return Promise.resolve(); }
  param(v = 1) { const p = { value: v, setValueAtTime(x, t) { assert.ok(Number.isFinite(x) && Number.isFinite(t)); p.first ??= x; }, exponentialRampToValueAtTime(x) { assert.ok(x > 0); }, linearRampToValueAtTime() { }, setTargetAtTime(x) { p.value = x; }, cancelScheduledValues() { } }; return p; }
  node(x) { return { connect(o) { return o; }, disconnect() { }, ...x }; }
  src(kind) { const c = this, s = c.node({ kind, type: '', buffer: null, frequency: c.param(440), pan: c.param(0), start(t) { assert.ok(t >= c.currentTime - 1e-9, '排在過去'); c.at.push({ t, f: s.frequency.first || 0, kind }); }, stop() { } }); return s; }
  createOscillator() { return this.src('osc'); } createBufferSource() { return this.src('noise'); } createStereoPanner() { return this.node({ pan: this.param(0) }); } createConvolver() { return this.node({ buffer: null }); }
  createGain() { const g = this.node({ gain: this.param() }); this.gains.push(g); return g; } createBiquadFilter() { return this.node({ type: '', frequency: this.param(), Q: this.param() }); }
  createDynamicsCompressor() { return this.node({ threshold: this.param(), knee: this.param(), ratio: this.param(), attack: this.param(), release: this.param() }); }
  createBuffer(c, k) { const d = new Float32Array(k); return { getChannelData: () => d }; }
}
/* ── 音效 ── */
{
  const need = ['tap', 'draw', 'discard', 'chi', 'pon', 'kan', 'dora', 'riichi', 'ron', 'tsumo', 'yakuman', 'ryukyoku', 'turn', 'deal', 'start', 'win', 'over', 'error'], len = {}, sig = {}, hits = {};
  for (const k of need) { const c = new Ctx(); len[k] = A.SFX[k](c, c.createGain(), 0, k === 'yakuman' ? { lens: [3] } : { me: 1 }); assert.ok(len[k] > 0 && c.at.length, k); sig[k] = c.at.map((x) => x.t.toFixed(3) + '/' + Math.round(x.f)).join(' '); hits[k] = c.at; }
  assert.equal(new Set(Object.values(sig)).size, need.length, '每個音效都不同'); assert.ok(len.discard < .3 && len.draw < .3, '摸牌與丟牌要短');
  /* 榮和是高頻斬擊接重擊、中間停住；自摸是一路往上的滑音 */
  const tones = (k, a, b) => hits[k].filter((x) => x.kind === 'osc' && x.t >= a && x.t < b), rise = [...new Map(tones('tsumo', .09, .56).map((x) => [x.t.toFixed(3), x.f])).values()];
  assert.ok(rise.length >= 10 && rise.every((f, i) => !i || f > rise[i - 1]), '自摸的箏一路往上'); assert.equal(hits.ron.filter((x) => x.t > .2 && x.t < .6).length, 0, '榮和斬完要停格'); assert.ok(tones('ron', .15, .2).filter((x) => x.f > 2000).length >= 4, '斬擊的金屬聲');
  const yk = [[3], [3, 3], [3, 3, 3]].map((lens) => { const c = new Ctx(), d = A.SFX.yakuman(c, c.createGain(), 0, { lens }); return { d, n: c.at.length }; }); assert.ok(yk[0].d > len.tsumo * 2 && yk[1].d > yk[0].d + 2 && yk[2].d > yk[1].d + 1.5 && yk[1].n > yk[0].n * 1.5, '役滿更長，複合再升級');
  ok(`${need.length} 種音效各不相同；榮和 ${len.ron} 秒、自摸 ${len.tsumo} 秒、役滿 ${yk.map((x) => x.d.toFixed(1)).join('／')} 秒`);
  for (const lens of [[2], [3], [4], [7], [4, 3], [3, 3, 3], [2, 3, 3, 3], [6, 6, 2, 3]]) {
    const P = A.yakumanPlan(lens), f = P.flashes; assert.equal(P.names.length, lens.length); assert.ok(P.seal > P.names.at(-1).t && P.end > P.seal);
    f.forEach((t, i) => assert.ok(f.filter((x) => x >= t && x < t + 1).length <= 3, `一秒內閃 ${lens}`)); assert.ok(f.every((t, i) => !i || t - f[i - 1] >= .7));
  }
  ok('役滿閃光間隔至少 0.7 秒，任何一秒內不超過 3 次');
}

/* ── 播放器 ── */
(async () => {
  const listeners = {}, real = [globalThis.setInterval, globalThis.clearInterval]; let tick = null;
  globalThis.setInterval = (f) => { tick = f; return 1; }; globalThis.clearInterval = () => { tick = null; };
  globalThis.self = globalThis; globalThis.document = { hidden: false, addEventListener: (k, f) => { listeners[k] = f; } }; globalThis.AudioContext = Ctx;
  delete require.cache[require.resolve('../games/riichi_audio.js')]; const B = G('riichi_audio.js'); made.length = 0;
  const p = B.create({ bgm: 2, sfx: 2 }); p.music(true); assert.equal(p.play('ron'), false); assert.equal(made.length, 0, '沒碰過畫面就不建立音訊環境'); assert.equal(p.playing, false);
  p.unlock(); p.unlock(); assert.equal(made.length, 1); const c = p.ctx(); assert.equal(p.playing, true, '第一次觸控後配樂自己接上'); assert.equal(p.play('discard'), true); assert.equal(p.play('discard'), false, '30 毫秒內不重複');
  ok('第一次觸控前不建立音訊環境也不報錯；觸控後配樂自動開始');
  /* 加速：同樣一段時間走過的十六分音符數，與拍速成正比；旋律不從頭開始 */
  const rate = (m, from) => { p.mood(m); const s0 = p.state.step; let t = from; for (; t < from + 20; t += .08) { c.currentTime = t; tick(); } const s1 = p.state.step; return ((s1 - s0 + B.STEPS) % B.STEPS) / 20 * 15; };
  const got = [0, 1, 2, 3, 0].map((m, i) => rate(m, i * 20)); got.forEach((x, i) => assert.ok(Math.abs(x - B.MOODS[[0, 1, 2, 3, 0][i]].bpm) < 4, got.join())); assert.ok(p.state.step > 0);
  ok(`實際排出的速度 ${got.map((x) => x.toFixed(0)).join('、')} 拍：立直加速、該局結束回到正常`);
  const k = c.at.length; c.currentTime = 400; tick(); assert.ok(c.at.length - k < 60, '凍結後醒來不補播'); assert.ok(c.at.slice(k).every((x) => x.t >= 400));
  const music = c.gains.find((g) => Math.abs(g.gain.value - B.VOL[2] * B.BGM) < 1e-9); assert.ok(music); p.volume('bgm', 3); assert.ok(Math.abs(music.gain.value - B.BGM) < 1e-9); p.duck(.5); assert.ok(Math.abs(music.gain.value - B.BGM / 2) < 1e-9); p.duck(1);
  p.volume('bgm', 0); assert.equal(p.playing, false); assert.equal(p.play('tap'), true, '關配樂不影響音效'); p.volume('bgm', 1); assert.equal(p.playing, true);
  p.mute(true); assert.equal(p.playing, false); assert.equal(p.play('tsumo'), false); p.mute(false); assert.equal(p.playing, true); p.volume('sfx', 0); assert.equal(p.play('tsumo'), false); p.volume('sfx', 2);
  document.hidden = true; listeners.visibilitychange(); await 0; assert.equal(p.playing, false); assert.equal(c.state, 'suspended'); document.hidden = false; listeners.visibilitychange(); await new Promise((r) => setImmediate(r)); assert.equal(c.state, 'running'); assert.equal(p.playing, true);
  p.music(false); assert.equal(p.playing, false); p.play('yakuman', { lens: [3] }); assert.doesNotThrow(() => p.hush());
  delete globalThis.AudioContext; const q = B.create(); assert.doesNotThrow(() => { q.unlock(); q.music(true); q.mood(3); q.play('ron'); q.hush(); q.mute(true); }); assert.equal(B.create({ bgm: 0, sfx: 9 }).state.bgm, 0); assert.equal(B.create({ sfx: 9 }).state.sfx, 2);
  ok('配樂與音效音量分開、靜音全關、切到背景暫停、回來接著播；沒有聲音裝置也不出錯');
  [globalThis.setInterval, globalThis.clearInterval] = real;

  /* ── 試聽清單：每個牌局都用正式規則走到該有的結果 ── */
  let s = null, queue = []; const st = globalThis.setTimeout; globalThis.setTimeout = (f) => { queue.push(f); return queue.length; }; globalThis.clearTimeout = () => { };
  const played = [], J = { audio: { play: (x) => { played.push(x); return true; }, hush() { }, music() { }, duck() { }, mood() { } }, demo(g) { s = g; }, pause() { }, home() { }, modal(h) { J.html = h; }, get G() { return s; }, play(a) { const r = C.apply(s, a); assert.ok(r.ok, r.code); s = r.s; } };
  globalThis.window = { RiichiCore: C, JutorRiichi: J, RiichiAudio: A }; G('riichi_demo.js'); const D = window.RiichiDemo, go = (k) => { queue = []; D.act('go:' + k); queue.forEach((f) => f()); }, me = (a) => J.play({ seat: 0, ...a });
  const riichi = () => [0, 1, 2, 3].filter((i) => s.rivers[i].some((x) => x.r)), win = () => { assert.ok(['end', 'over'].includes(s.phase)); const w = s.result.winners[0]; /* 役滿可能直接把別家打到負分，整場結束 */ return { who: w.seat, t: s.result.type, y: w.yaku.map((x) => x.name), n: w.yakuman }; };
  go('riichi'); assert.ok(C.optionsOf(s, 0).riichi.includes('z7_')); me({ t: 'discard', p: 'z7_', riichi: true }); assert.deepEqual(riichi(), [0]);
  go('rival'); assert.deepEqual(riichi(), [3]); assert.equal(s.turn, 0); go('multi'); assert.deepEqual(riichi(), [2, 3]); assert.ok(C.optionsOf(s, 0).riichi.length, '自己也能立直');
  go('ron'); me({ t: 'ron' }); assert.deepEqual([win().who, win().t, win().n], [0, 'ron', 0]); go('tsumo'); me({ t: 'tsumo' }); assert.deepEqual([win().who, win().t, win().n], [0, 'tsumo', 0]);
  go('lose'); assert.deepEqual(C.waiting(s), [1]); J.play({ seat: 1, ...AI.decide(C.viewOf(s, 1), 'easy') }); assert.deepEqual([win().who, s.result.loser], [1, 0]); go('draw'); assert.equal(s.phase, 'end'); assert.equal(s.result.type, 'draw');
  go('kokushi'); me({ t: 'ron' }); assert.deepEqual(win(), { who: 0, t: 'ron', y: ['國士無雙'], n: 1 }); go('tenho'); me({ t: 'tsumo' }); assert.deepEqual(win(), { who: 0, t: 'tsumo', y: ['天和'], n: 1 });
  go('x2'); me({ t: 'ron' }); assert.equal(win().n, 2); assert.deepEqual(win().y.sort(), ['大三元', '字一色']); go('x3'); me({ t: 'tsumo' }); assert.equal(win().n, 3); assert.deepEqual(win().y.sort(), ['四暗刻', '大三元', '字一色']);
  D.act(''); const ids = [...J.html.matchAll(/data-do="demo:([^"]+)"/g)].map((x) => x[1]); assert.equal(ids.filter((x) => x.startsWith('go:')).length, Object.keys(D.SCENES).length); played.length = 0; ids.filter((x) => x.startsWith('snd:')).forEach((x) => D.act(x)); assert.ok(played.every((x) => A.SFX[x])); for (const x of ['draw', 'discard', 'chi', 'pon', 'kan', 'riichi', 'ron', 'tsumo', 'yakuman']) assert.ok(played.includes(x), x);
  globalThis.setTimeout = st; ok(`試聽清單 ${Object.keys(D.SCENES).length} 個牌局都走到該有的結果（立直、榮和、自摸、放銃、流局、役滿、二倍與三倍役滿）`);
  console.log('Riichi audio checks passed'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
