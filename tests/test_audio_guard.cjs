/* 全站音訊守門員測試：node tests/test_audio_guard.cjs
   用假的 AudioContext 模擬 iPhone 切 App（'interrupted'）、鎖屏、來電，檢查會不會叫醒、會不會漏播或爆音。 */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), flush = () => new Promise(r => setImmediate(r));
let done = 0; const ok = s => { done++; console.log('ok ' + s); };

const param = () => ({ value: 1, setValueAtTime() { }, linearRampToValueAtTime() { }, exponentialRampToValueAtTime() { }, setTargetAtTime() { }, cancelScheduledValues() { } });
class Ctx {
  constructor() { Ctx.made.push(this); this.state = 'running'; this.currentTime = 0; this.sampleRate = 8000; this.destination = {}; this.at = []; this.resumed = 0; this.mode = 'ok'; this.on = []; }
  addEventListener(k, f) { assert.equal(k, 'statechange'); this.on.push(f); }
  set(state) { this.state = state; this.on.forEach(f => f()); }
  /* mode：ok＝叫得醒；reject＝被拒；hang＝一直不回應（iOS 沒有手勢時） */
  resume() { this.resumed++; if (this.mode === 'reject') return Promise.reject(new Error('NotAllowedError')); if (this.mode === 'hang') return new Promise(() => { }); return Promise.resolve().then(() => this.set('running')); }
  node(x) { return { connect: o => o, disconnect() { }, ...x }; }
  src() { return this.node({ type: '', buffer: null, playbackRate: param(), frequency: param(), detune: param(), setPeriodicWave() { }, start: (t = this.currentTime) => { this.at.push(t); }, stop() { } }); }
  createOscillator() { return this.src(); } createBufferSource() { return this.src(); } createGain() { return this.node({ gain: param() }); } createConvolver() { return this.node({ buffer: null }); }
  createWaveShaper() { return this.node({ curve: null }); } createPeriodicWave() { return {}; }
  createBiquadFilter() { return this.node({ frequency: param(), Q: param(), gain: param() }); } createDynamicsCompressor() { return this.node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }); }
  createBuffer(c, n) { const d = new Float32Array(n); return { duration: n / 8000, getChannelData: () => d }; } decodeAudioData(b, y, n) { n(new Error('stub')); }
}
/* 一個假頁面：時間、計時器、事件都由測試控制 */
function page(...files) {
  const on = {}, timers = [], warns = []; let now = 1000; Ctx.made = [];
  const listen = (k, f, o) => { (on[k] = on[k] || []).push({ f, o }); }, unlisten = (k, f) => { on[k] = (on[k] || []).filter(x => x.f !== f); };
  const document = { hidden: false, currentScript: { src: 'http://localhost/games/x.js' }, addEventListener: listen, removeEventListener: unlisten };
  const w = { document, AudioContext: Ctx, addEventListener: listen, removeEventListener: unlisten, console: { ...console, warn: (...a) => warns.push(a.join(' ')) }, fetch: () => Promise.reject(new Error('offline')), Date: { now: () => now }, Float32Array, Promise, Math,
    setTimeout: (f, ms) => { timers.push({ f, at: now + (ms || 0), every: 0 }); return timers.length; }, setInterval: (f, ms) => { timers.push({ f, at: now + ms, every: ms }); return timers.length; } };
  w.clearTimeout = w.clearInterval = i => { if (timers[i - 1]) timers[i - 1].dead = true; };
  w.window = w.self = w; vm.createContext(w); for (const f of files) vm.runInContext(read(f), w, { filename: f });
  return { w, warns, on, fire(k) { (on[k] || []).slice().forEach(x => x.f({ type: k })); }, hide(v) { document.hidden = v; this.fire('visibilitychange'); },
    /* 往前走 sec 秒；clock 有給的話，只有醒著的 ctx 時間才會走，和真的一樣 */
    async run(sec, clock) { for (const end = now + sec * 1000; now < end;) { now += 10; if (clock && clock.state === 'running') clock.currentTime += .01; for (const t of timers.slice()) if (!t.dead && t.at <= now) { if (t.every) t.at += t.every; else t.dead = true; t.f(); } await flush(); } } };
}

(async () => {
  /* ── 叫醒 ── */
  for (const state of ['interrupted', 'suspended']) {
    const p = page('audio_guard.js'), G = p.w.JutorAudioGuard, c = new Ctx(); G.wake(c); assert.equal(c.resumed, 0, '醒著就不用叫');
    c.state = state; G.wake(c); assert.equal(c.resumed, 1); await flush(); assert.equal(c.state, 'running');
    for (const k of ['pointerdown', 'touchend', 'keydown', 'visibilitychange', 'pageshow', 'focus']) { c.state = state; const n = c.resumed; p.fire(k); assert.equal(c.resumed, n + 1, state + ' ' + k); await flush(); assert.equal(c.state, 'running'); }
  }
  ok('interrupted 與 suspended 都會叫醒：觸碰、按鍵、切回前景、pageshow、focus');
  {
    const p = page('audio_guard.js'), G = p.w.JutorAudioGuard, c = new Ctx(); G.wake(c);
    for (let i = 0; i < 20; i++) { c.state = 'interrupted'; p.fire('pointerdown'); await flush(); assert.equal(c.state, 'running', '第 ' + i + ' 次'); }
    for (const k of ['pointerdown', 'touchend', 'keydown']) { assert.equal(p.on[k].length, 1); assert.deepEqual({ ...p.on[k][0].o }, { capture: true, passive: true }); }
    ok('觸碰監聽常駐不移除，而且是 capture＋passive');
    p.w.document.hidden = true; const n = c.resumed; c.set('interrupted'); p.fire('visibilitychange'); await flush(); assert.equal(c.resumed, n, '在背景不搶'); p.hide(false); await flush(); assert.equal(c.state, 'running');
    await p.run(1); c.set('interrupted'); await flush(); assert.equal(c.state, 'running', '看得到畫面時被打斷，自己恢復');
    const m = c.resumed; c.mode = 'hang'; for (let i = 0; i < 9; i++) c.set('interrupted'); assert.ok(c.resumed - m <= 1, '系統連續打斷時不一直搶');
    ok('狀態改變時：頁面看得到就自動恢復，在背景不動作');
    const old = new Ctx(); old.addEventListener = undefined; G.wake(old); await p.run(1); old.state = 'interrupted'; old.onstatechange(); await flush(); assert.equal(old.state, 'running');
    const shut = new Ctx(); G.wake(shut); shut.set('closed'); p.fire('pointerdown'); assert.equal(shut.resumed, 0); assert.doesNotThrow(() => { G.wake(null); G.defer(null, () => { }); }); ok('舊版 Safari 用 onstatechange；已關閉的不理會');
  }
  /* ── 失敗要留紀錄，下次觸碰再試 ── */
  {
    const p = page('audio_guard.js'), G = p.w.JutorAudioGuard, c = new Ctx(); c.state = 'suspended'; c.mode = 'reject'; G.wake(c); await flush(); assert.equal(p.warns.length, 0, '還沒碰過畫面，本來就不能出聲');
    p.fire('pointerdown'); await flush(); p.fire('touchend'); await flush(); assert.equal(p.warns.length, 1, '同一次只記一筆'); assert.match(p.warns[0], /suspended.*NotAllowedError/); c.mode = 'ok'; p.fire('touchend'); await flush(); assert.equal(c.state, 'running');
    c.state = 'interrupted'; c.mode = 'hang'; p.fire('focus'); await p.run(2); assert.equal(p.warns.length, 2); assert.match(p.warns[1], /interrupted.*沒有回應/); c.mode = 'ok'; p.fire('pointerdown'); await flush(); assert.equal(c.state, 'running');
    ok('resume 被拒或一直不回應：console 有紀錄，下次觸碰叫得醒');
  }
  /* ── 音效入口 ── */
  {
    const p = page('audio_guard.js'), G = p.w.JutorAudioGuard, c = new Ctx(), heard = []; assert.equal(G.defer(c, () => heard.push('x')), false, '醒著：呼叫端自己排'); assert.deepEqual(heard, []);
    c.state = 'interrupted'; assert.equal(G.defer(c, () => { assert.equal(c.state, 'running'); heard.push('a'); }), true); assert.deepEqual(heard, [], '沒醒不排'); await flush(); assert.deepEqual(heard, ['a']);
    c.state = 'interrupted'; c.mode = 'hang'; for (let i = 0; i < 200; i++) G.defer(c, () => heard.push(i)); await p.run(1.2); G.defer(c, () => heard.push('新')); G.defer(c, () => { throw new Error('壞掉的音效'); }); c.mode = 'ok'; p.fire('touchend'); await flush();
    assert.deepEqual(heard, ['a', '新'], '太舊的不補播'); assert.ok(p.warns.some(x => /壞掉的音效/.test(x))); await p.run(2); p.fire('touchend'); await flush(); assert.equal(heard.length, 2, '每個只播一次');
    c.state = 'interrupted'; p.w.document.hidden = true; assert.equal(G.defer(c, () => heard.push('背景')), true); p.hide(false); await flush(); assert.equal(heard.length, 2, '背景期間的不累積');
    ok('音效等醒了才播；超過 1 秒或背景期間的不補播，不會爆出來');
  }
  /* ── <audio> ── */
  {
    const p = page('audio_guard.js'), G = p.w.JutorAudioGuard; let n = 0, err = Object.assign(new Error('blocked'), { name: 'NotAllowedError' }), want = true; const el = { play() { n++; return err ? Promise.reject(err) : Promise.resolve(); } };
    G.play(el, () => want); await flush(); assert.equal(p.warns.length, 1); p.fire('pointerdown'); await flush(); assert.equal(n, 2); err = null; p.fire('touchend'); await flush(); assert.equal(n, 3); p.fire('touchend'); await flush(); assert.equal(n, 3, '播成功就不再試');
    err = Object.assign(new Error('x'), { name: 'NotAllowedError' }); G.play(el, () => want); await flush(); want = false; p.fire('touchend'); await flush(); assert.equal(n, 4, '已經不需要就不播'); err.name = 'AbortError'; G.play(el); await flush(); p.fire('touchend'); assert.equal(n, 5, '頁面自己暫停的不重播');
    ok('<audio> 被擋下：有紀錄，下次觸碰再播；不需要時不亂播');
  }
  /* ── 全站答題音效：有沒有守門員都要能用 ── */
  for (const files of [['audio_guard.js', 'answer_sounds.js'], ['answer_sounds.js']]) {
    const p = page(...files); p.fire('pointerdown'); const c = Ctx.made[0]; p.w.JutorSound.play('correct'); assert.equal(c.at.length, 1);
    for (let i = 0; i < 3; i++) { c.state = 'interrupted'; p.fire('pointerdown'); await flush(); assert.equal(c.state, 'running'); p.w.JutorSound.play('wrong'); assert.equal(c.at.length, 2 + i); }
    c.state = 'interrupted'; p.w.JutorSound.play('correct'); await flush(); assert.equal(c.state, 'running'); assert.equal(c.at.length, 5); assert.equal(Ctx.made.length, 1);
  }
  ok('答對／答錯音效切回來叫得醒；守門員沒載入時照樣有聲');
  /* ── 各遊戲的音效入口：中斷時不把聲音塞進停住的時間裡，叫醒後才播 ── */
  const entries = {
    'games/chess_audio.js': w => () => w.ChessAudio.sfx('move'), 'games/xiangqi_audio.js': w => () => w.XiangqiAudio.sfx('move'), 'games/gomoku_audio.js': w => () => w.GomokuAudio.sfx('place', 1), 'games/rummikub_audio.js': w => () => w.RummikubAudio.play('turn'),
    'games/board_game_audio.js': w => { const a = w.BoardGameAudio.create('ludo'); return () => a.play('turn'); }, 'games/riichi_audio.js': w => { const a = w.RiichiAudio.create(); a.unlock(); return () => a.play('discard'); }
  };
  for (const [file, make] of Object.entries(entries)) {
    const p = page('audio_guard.js', ...(file.includes('riichi') ? ['games/board_game_audio.js', 'games/riichi_music.js'] : []), file), go = make(p.w); go(); const c = Ctx.made[0]; await flush(); const n = c.at.length; assert.ok(n > 0, file); c.currentTime = 9;
    c.state = 'interrupted'; go(); assert.equal(c.at.length, n, file + ' 沒醒不排'); await flush(); assert.equal(c.state, 'running', file + ' 會叫醒'); assert.ok(c.at.length > n, file + ' 醒了補上這一聲'); assert.ok(c.at.slice(n).every(t => t >= 9));
    const q = page(...(file.includes('riichi') ? ['games/board_game_audio.js', 'games/riichi_music.js'] : []), file), alone = make(q.w); alone(); const d = Ctx.made[0]; d.currentTime = 9; d.state = 'interrupted'; alone(); await flush(); assert.equal(d.state, 'running', file + ' 沒有守門員也會叫醒'); d.currentTime = 20; const m = d.at.length; alone(); assert.ok(d.at.length > m, file);
  }
  ok('西洋棋、象棋、五子棋、拉密、黑白棋類、麻將的音效：中斷後叫醒才播（有無守門員皆然）');
  /* ── 配樂：中斷期間不排，回來從現在接著排，不爆音 ── */
  const songs = {
    'games/board_game_music.js': w => { const b = w.BoardGameMusic.create('ludo'); b.music(true); }, 'games/gomoku_audio.js': w => w.GomokuAudio.music(true),
    'games/chess_audio.js': w => w.ChessAudio.music(true), 'games/xiangqi_audio.js': w => w.XiangqiAudio.music(true),
    'games/riichi_audio.js': w => { const a = w.RiichiAudio.create(); a.unlock(); a.music(true); }
  }, need = { 'games/board_game_music.js': ['games/board_game_audio.js'], 'games/riichi_audio.js': ['games/board_game_audio.js', 'games/riichi_music.js'] };
  for (const guard of [['audio_guard.js'], []]) for (const [file, start] of Object.entries(songs)) for (const jump of [0, 30]) {
    const p = page(...guard, ...(need[file] || []), file), c = (start(p.w), Ctx.made[0]), say = file + (guard.length ? '' : '（沒有守門員）'); await p.run(8, c); assert.ok(c.at.length > 5, say + ' 有在播');
    const density = c.at.length / 8; p.w.document.hidden = true; c.state = 'interrupted'; p.fire('visibilitychange'); c.state = 'interrupted'; await flush(); c.state = 'interrupted'; let n = c.at.length;
    await p.run(30, c); assert.equal(c.at.length, n, say + ' 背景不排程'); c.currentTime += jump; /* 有些版本回來時時間會往前跳 */
    p.w.document.hidden = false; c.state = 'running'; p.fire('visibilitychange'); await flush(); await p.run(.05, c); const first = c.at.slice(n), t0 = c.currentTime - .1; assert.ok(first.every(t => t >= t0), say + ' 不排在過去'); assert.ok(first.length <= 24, say + ' 不爆音 ' + first.length);
    await p.run(8, c); assert.ok((c.at.length - n) / 8 > density * .4, say + ' 音樂接續 ' + (c.at.length - n));
    /* 頁面看得到、但被來電打斷 */
    n = c.at.length; c.mode = 'hang'; c.state = 'interrupted'; await p.run(5, c); assert.equal(c.at.length, n, say + ' 中斷時不排程'); c.mode = 'ok'; c.state = 'running'; await p.run(5, c); assert.ok(c.at.length > n, say);
  }
  ok('黑白棋類、五子棋、西洋棋、象棋、麻將配樂：切走不累積，回來接續且不爆音（有無守門員皆然）');
  {
    const p = page('games/board_game_audio.js', 'games/board_game_music.js'); p.w.BoardGameMusic.create('ludo').music(true); const c = Ctx.made[0]; await p.run(8, c);
    /* 錄下切回來後的第一個音高，確認不是從頭開始 */
    const pitch = []; c.createOscillator = function () { const s = this.src(); s.frequency = { ...param(), set value(v) { pitch.push(v); }, get value() { return 1; }, setValueAtTime(v) { pitch.push(v); } }; return s; };
    p.hide(true); await p.run(1, c); p.hide(false); await p.run(2, c); const q = page('games/board_game_audio.js', 'games/board_game_music.js'); assert.ok(pitch.length); const again = []; Ctx.prototype.createOscillator = function () { const s = this.src(); s.frequency = { ...param(), set value(v) { again.push(v); }, get value() { return 1; }, setValueAtTime(v) { again.push(v); } }; return s; };
    q.w.BoardGameMusic.create('ludo').music(true); await q.run(2, Ctx.made[0]); assert.notDeepEqual(pitch.slice(0, 12), again.slice(0, 12)); Ctx.prototype.createOscillator = function () { return this.src(); };
    ok('切回來從停下的地方接著播，不是從頭開始');
  }
  /* ── 真人語音 ── */
  {
    const p = page('audio_guard.js', 'games/voice.js'), c = new Ctx(); p.w.fetch = () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve({}) }); c.decodeAudioData = (b, y) => y({ duration: 2 });
    const V = p.w.JutorVoice(() => c, { a: 'a.m4a' }); V.load(); await flush(); await flush(); assert.equal(V.play('a'), true); assert.equal(V.busy(), true);
    c.state = 'interrupted'; assert.equal(V.busy(), false, '時間停住時不能讓遊戲一直等'); assert.equal(V.play('a'), false, '這句退回裝置語音'); await flush(); assert.equal(c.state, 'running'); assert.equal(V.play('a'), true, '下一句正常');
    ok('棋類真人語音：中斷後下一次觸發正常播，遊戲不會卡著等');
  }
  console.log(done + ' audio guard checks passed');
})().catch(e => { console.error(e); process.exit(1); });
