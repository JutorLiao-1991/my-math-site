/* 日式麻將的聲音：node tests/test_riichi_audio.cjs
   檢查兩首樂譜、立直加速與跳副歌、音效、役滿時間表、播放器（未觸控前不出聲、音量、靜音、凍結後不補播）。 */
'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), G = (f) => require(path.join(__dirname, '../games', f));
const A = G('riichi_audio.js');
let n = 0; const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

/* ── 樂譜 ── */
const J = A.SONGS.jpop, W = A.SONGS.wafu, every = (L, f) => { for (let i = 0; i < L.steps; i++) f(i); };
for (const S of [J, W]) {
  const scale = new Set(S.scale.split(' ').map((x) => A.midi(x + '4') % 12)), drums = ['kick', 'snare', 'ohat', 'hat', 'clap', 'rim', 'crash', 'taiko', 'tsuzumi', 'kane', 'wood'];
  assert.equal(S.steps, S.bars * 16); assert.equal(S.harm.length, S.bars, '一小節一個和弦');
  let b = 0; for (const x of S.lead.trim().split(/\s+/)) { const d = +x.split('/')[1]; assert.ok(d > 0 && b % 4 + d <= 4 + 1e-9, `${S.name} 第 ${Math.floor(b / 4) + 1} 小節拍數不對`); b += d; } assert.equal(b, S.bars * 4, '旋律總拍數');
  assert.ok(b * 60 / S.moods[0].bpm > 60, '一輪超過一分鐘，不容易膩');
  let off = 0, all = 0; const dens = S.moods.map((m, k) => { let c = 0; every(S, (i) => { for (const e of S.arrange(i, k)) { c++; assert.ok(A.VOICES[e.i], e.i); assert.ok(e.v > 0 && e.v <= .32 && e.d > 0, JSON.stringify(e)); if (e.m && !drums.includes(e.i)) { assert.ok(e.m >= 26 && e.m <= 100, '音域 ' + e.m); all++; if (!scale.has(e.m % 12)) off++; } } }); return c / S.steps * 4 * m.bpm / 60; });
  assert.ok(off / all < .02, `${S.name} 調外音 ${off}/${all}`);                       /* J-POP 有一處刻意的 D7 */
  const lead = (k) => { let t = ''; every(S, (i) => { for (const e of S.arrange(i, k)) if (e.lead) t += i + ':' + e.m % 12 + ' '; }); return t; };
  assert.ok(lead(0).length > 300); for (const k of [1, 2, 3]) assert.equal(lead(k), lead(0), '加速後還是同一段旋律');
  const bpm = S.moods.map((m) => m.bpm); assert.ok(bpm[1] >= bpm[0] * 1.2 && bpm[2] > bpm[1] && bpm[3] >= bpm[0] * 1.5, bpm.join()); assert.ok(dens[1] > dens[0] * 1.6 && dens[2] > dens[1] * 1.2 && dens[3] > dens[2] * 1.3, dens.join());
  ok(`${S.name}〈${S.title}〉${S.bars} 小節；立直加速 ${bpm.join('、')} 拍，每秒音數 ${dens.map((x) => x.toFixed(0)).join('、')}`);
}
{
  const has = (S, k, n) => { let t = false; every(S, (i) => { t = t || S.arrange(i, k).some((e) => e.i === n); }); return t; };
  assert.ok(!has(W, 0, 'taiko') && has(W, 1, 'taiko')); assert.ok(!has(J, 0, 'saws') && has(J, 2, 'saws') && has(J, 2, 'kick'));
  assert.notEqual(J.lead.replace(/\s+/g, ' ').slice(0, 60), W.lead.replace(/\s+/g, ' ').slice(0, 60)); ok('兩首是不同的曲子；和風立直後才有太鼓，J-POP 立直後才有合成器主音');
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
  const need = ['tap', 'draw', 'discard', 'chi', 'pon', 'kan', 'dora', 'riichi', 'ron', 'tsumo', 'yakuman', 'ryukyoku', 'turn', 'deal', 'start', 'win', 'over', 'error', 'stamp', 'rub', 'glint'], len = {}, sig = {}, hits = {};
  for (const k of need) { const c = new Ctx(); len[k] = A.SFX[k](c, c.createGain(), 0, k === 'yakuman' ? { lens: [3] } : { me: 1, d: 1.2 }); assert.ok(len[k] > 0 && c.at.length, k); sig[k] = c.at.map((x) => x.t.toFixed(3) + '/' + Math.round(x.f)).join(' '); hits[k] = c.at; }
  assert.equal(new Set(Object.values(sig)).size, need.length, '每個音效都不同'); assert.ok(len.discard < .3 && len.draw < .3, '摸牌與丟牌要短');
  /* 榮和是高頻斬擊接重擊、中間停住；自摸是一路往上的滑音 */
  const tones = (k, a, b) => hits[k].filter((x) => x.kind === 'osc' && x.t >= a && x.t < b), rise = [...new Map(tones('tsumo', .09, .56).map((x) => [x.t.toFixed(3), x.f])).values()];
  assert.ok(rise.length >= 10 && rise.every((f, i) => !i || f > rise[i - 1]), '自摸的箏一路往上'); assert.equal(hits.ron.filter((x) => x.t > .2 && x.t < .6).length, 0, '榮和斬完要停格'); assert.ok(tones('ron', .15, .2).filter((x) => x.f > 2000).length >= 4, '斬擊的金屬聲');
  /* 開場：先一擊低沉的太鼓，餘音裡拍子木兩敲，全長 1～1.5 秒；手機喇叭聽得到的中頻也要有 */
  { const o = hits.start.filter((x) => x.kind === 'osc'), low = o.filter((x) => x.f < 400), high = o.filter((x) => x.f > 1200), t0 = [...new Set(high.map((x) => x.t.toFixed(2)))].map(Number); assert.ok(len.start >= 1 && len.start <= 1.5, len.start); assert.ok(low.length && low.every((x) => x.t < .02) && low.some((x) => x.f < 100) && low.some((x) => x.f > 200)); assert.ok(high.length && Math.min(...t0) > .4); for (const t of [.56, .9]) assert.ok(t0.includes(t), '拍子木 ' + t0); }
  const yk = [[3], [3, 3], [3, 3, 3]].map((lens) => { const c = new Ctx(), d = A.SFX.yakuman(c, c.createGain(), 0, { lens, count: lens.length }); return { d, n: c.at.length }; }); assert.ok(yk[0].d > len.tsumo * 2 && yk[1].d > yk[0].d + 2 && yk[2].d > yk[1].d + 1.5 && yk[1].n > yk[0].n * 1.5, '役滿更長，複合再升級');
  const by = [1, 2, 3, 4, 5, 6].map((count) => { const c = new Ctx(), lens = [3, 3, 3], P = A.yakumanPlan(lens, count); return { d: A.SFX.yakuman(c, c.createGain(), 0, { lens, count }), n: c.at.length, P }; }); assert.ok(by.every((x, i) => !i || (x.d > by[i - 1].d && x.n > by[i - 1].n && x.P.steps.length === i && x.P.steps.every((t) => t < x.P.seal))), '倍數越高越長越重');
  ok(`${need.length} 種音效各不相同；榮和 ${len.ron} 秒、自摸 ${len.tsumo} 秒、役滿 ${yk.map((x) => x.d.toFixed(1)).join('／')} 秒`);
  for (const lens of [[2], [3], [4], [7], [4, 3], [3, 3, 3], [2, 3, 3, 3], [6, 6, 2, 3]]) for (const count of [1, 2, 6]) {
    const P = A.yakumanPlan(lens, count), f = P.flashes; assert.equal(P.names.length, lens.length); assert.ok(P.seal > P.names.at(-1).t && P.end > P.seal);
    f.forEach((t, i) => assert.ok(f.filter((x) => x >= t && x < t + 1).length <= 3, `一秒內閃 ${lens}`)); assert.ok(f.every((t, i) => !i || t - f[i - 1] >= .7));
  }
  /* 真人播報喊得長，演出就跟著拉長：下一個役名、蓋章都等它喊完；分段喊的第二聲有雷，閃光間隔照樣守住 */
  const VO = require('../games/riichi_voice.js'), sec = { 'yakuman-kokushi': 2.18, 'yakuman-daisangen': 1.28, 'yakuman-shousuushi': 1.48, 'yakuman-tenhou': .98, 'yakuman-kokushi-13': 3.05, 'yakuman-suankou-tanki': 2.47, 'yakuman-chuuren-junsei': 3.68 };
  for (const k in VO.HITS) assert.ok(VO.HITS[k].every((h, i, l) => h > (l[i - 1] || 0) && h < sec[k]), k);
  for (const a in sec) for (const b in sec) {
    const voice = { names: [a, null, b].map((k) => k && { len: sec[k], hits: VO.HITS[k] || [] }), seal: 2.04 }, lens = [3, 3, 7], P = A.yakumanPlan(lens, 6, voice), Q = A.yakumanPlan(lens, 6), at = [...P.names.map((x) => x.t), P.steps[0]];
    assert.ok(at[1] - at[0] >= sec[a] && at[3] - at[2] >= sec[b] && P.end - P.seal >= 2.04); assert.ok(P.names.every((x, i) => x.len >= Q.names[i].len)); assert.ok(P.flashes.every((t, i) => !i || t - P.flashes[i - 1] >= .7), a + b); assert.ok(P.bolts.every((t) => P.flashes.includes(t))); assert.equal(P.names[0].hits.length, (VO.HITS[a] || []).length);
    const c = new Ctx(); assert.ok(Math.abs(A.SFX.yakuman(c, c.createGain(), 0, { lens, count: 6, voice }) - P.end) < 1e-9);
  }
  /* 笑聲接在最後一個役名之後、往上數與蓋章之前，笑完才繼續；沒有笑聲就不留空檔 */
  for (const count of [1, 2, 6]) for (const ha of [0, .55, 1]) { const v = (laugh) => ({ names: [{ len: 1.28, hits: [] }, { len: 3.05, hits: [1.46] }], laugh, seal: 1.3 }), P = A.yakumanPlan([3, 7], count, v(ha)), Q = A.yakumanPlan([3, 7], count, v(0)), last = P.names.at(-1), next = P.steps.length ? P.steps[0] : P.seal; assert.ok(Math.abs(P.laugh - last.t - last.len) < 1e-9); assert.ok(next - P.laugh >= ha); assert.ok(Math.abs(P.end - Q.end - (ha ? ha + .1 : 0)) < 1e-9); }
  /* 開頭台詞：等「榮和」喊完才說，說完才砸役名；說的時候不打雷也不打鼓，閃光間隔照樣守住。後面整段順延，長度不變；沒抽中就和原本一樣 */
  for (const lens of [[3], [5], [3, 3], [2, 3, 3, 5]]) for (const count of [1, 2, 6]) for (const wait of [.15, .77, 1.39]) {
    const v = (intro) => ({ intro, wait, names: lens.map(() => ({ len: 1.3, hits: [] })), laugh: 1, seal: 1.3 }), P = A.yakumanPlan(lens, count, v(1.49)), Q = A.yakumanPlan(lens, count, v(0)), d = P.names[0].t - Q.names[0].t, near = (a, b) => Math.abs(a - b) < 1e-9; assert.deepEqual([Q.intro, Q.names[0].t], [0, 1.9]);
    assert.ok(P.intro >= wait && P.intro < wait + .5, '喊完榮和才說'); const gap = P.names[0].t - P.intro - 1.49; assert.ok(gap > .3 && gap < 1, '說完馬上接役名 ' + gap); assert.ok(P.names.every((x, i) => near(x.t - Q.names[i].t, d)) && near(P.laugh - Q.laugh, d) && near(P.seal - Q.seal, d) && near(P.end - Q.end, d)); assert.ok(P.flashes.every((t, i) => !i || t - P.flashes[i - 1] >= .7), P.flashes); assert.ok(P.bolts.every((t) => P.flashes.includes(t)));
    const c = new Ctx(); assert.ok(near(A.SFX.yakuman(c, c.createGain(), 0, { lens, count, voice: v(1.49) }), P.end)); assert.equal(c.at.filter((x) => x.t > Math.max(P.intro, .7) && x.t < P.intro + 1.45).length, 0, '說話時安靜');
  }
  ok('役滿閃光間隔至少 0.7 秒，任何一秒內不超過 3 次；播報喊得長，演出就等它喊完');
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
  /* 加速：同樣一段時間走過的十六分音符數，與拍速成正比 */
  let now = 0; const run = (sec) => { for (const end = now + sec; now < end; now += .08) { c.currentTime = now; tick(); } }, rate = (m) => { p.mood(m); run(2); const a = p.state.count; run(20); return (p.state.count - a) / 20 * 15; };
  const speed = (id) => { p.song(id); const want = B.SONGS[id].moods.map((x) => x.bpm), got = [0, 1, 2, 3, 0].map(rate); got.forEach((x, i) => assert.ok(Math.abs(x - want[[0, 1, 2, 3, 0][i]]) < 5, id + got.join())); return got.map((x) => x.toFixed(0)).join('、'); };
  const sp = [speed('jpop'), speed('wafu')]; ok(`實際排出的速度：J-POP ${sp[0]} 拍、和風 ${sp[1]} 拍；該局結束回到正常`);
  p.song('jpop'); p.mood(0); run(3); p.mood(2); run(1); const HOOK = G('riichi_music.js').HOOK; assert.ok(p.state.step >= HOOK && p.state.step < HOOK + 32, '自己立直：直接進副歌 ' + p.state.step); run(60); assert.ok(p.state.step >= HOOK, '立直中一直在副歌與間奏'); p.mood(0); run(1); assert.ok(p.state.step < 32, '該局結束從頭開始');
  assert.equal(p.state.song, 'jpop'); assert.doesNotThrow(() => p.song('沒有這首')); assert.equal(p.state.song, 'jpop'); ok('自己立直就跳進副歌，該局結束從頭播；不認得的曲名不理會');
  const k = c.at.length; c.currentTime = now + 400; tick(); assert.ok(c.at.length - k < 90, '凍結後醒來不補播'); assert.ok(c.at.slice(k).every((x) => x.t >= now + 400));
  const music = c.gains.find((g) => Math.abs(g.gain.value - B.VOL[2] * B.BGM) < 1e-9); assert.ok(music); p.volume('bgm', 3); assert.ok(Math.abs(music.gain.value - B.BGM) < 1e-9); p.duck(.5); assert.ok(Math.abs(music.gain.value - B.BGM / 2) < 1e-9); p.duck(1);
  p.volume('bgm', 0); assert.equal(p.playing, false); assert.equal(p.play('tap'), true, '關配樂不影響音效'); p.volume('bgm', 1); assert.equal(p.playing, true);
  p.mute(true); assert.equal(p.playing, false); assert.equal(p.play('tsumo'), false); p.mute(false); assert.equal(p.playing, true); p.volume('sfx', 0); assert.equal(p.play('tsumo'), false); p.volume('sfx', 2);
  document.hidden = true; listeners.visibilitychange(); await 0; assert.equal(p.playing, false); assert.equal(c.state, 'suspended'); document.hidden = false; listeners.visibilitychange(); await new Promise((r) => setImmediate(r)); assert.equal(c.state, 'running'); assert.equal(p.playing, true);
  p.music(false); assert.equal(p.playing, false); p.play('yakuman', { lens: [3] }); assert.doesNotThrow(() => p.hush());
  delete globalThis.AudioContext; const q = B.create(); assert.doesNotThrow(() => { q.unlock(); q.music(true); q.mood(3); q.play('ron'); q.hush(); q.mute(true); }); assert.equal(B.create({ bgm: 0, sfx: 9 }).state.bgm, 0); assert.equal(B.create({ sfx: 9 }).state.sfx, 2);
  ok('配樂與音效音量分開、靜音全關、切到背景暫停、回來接著播；沒有聲音裝置也不出錯');
  [globalThis.setInterval, globalThis.clearInterval] = real;
  console.log('Riichi audio checks passed'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
