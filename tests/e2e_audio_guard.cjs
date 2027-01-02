/* 真瀏覽器端對端測試（不在 CI 跑，需要 playwright）：每個有聲音的頁面都走一次「聽到聲音 → 被系統中斷 → 回來再觸發」。
   Chromium 沒有 iPhone 的 'interrupted' 狀態，所以把真的 AudioContext 停掉，再讓 state 讀起來是 'interrupted'。
   用法：在專案根目錄開 python3 -m http.server 8123，再執行 node tests/e2e_audio_guard.cjs
   NOGUARD=1 模擬 audio_guard.js 載入失敗：每頁原本的音效仍要有聲，再觸發時自己叫醒 */
'use strict';
const { chromium } = require('./pw_app.cjs'), { execSync } = require('node:child_process');
const BARE = !!process.env.NOGUARD, BASE = process.env.BASE || 'http://localhost:8123', PAGES = execSync('git grep -l "audio_guard.js\\" *defer\\|audio_guard.js\\"></script>" -- "*.html"', { cwd: __dirname + '/..', encoding: 'utf8' }).trim().split('\n').map(f => f.replace(/^\.\.\//, ''));
/* 觸發一聲的方法；沒列的頁面用全站答題音效 */
const S = {
  'games/chess.html': "ChessAudio.sfx('move')", 'games/chess_classics.html': "ChessAudio.sfx('move')", 'games/xiangqi.html': "XiangqiAudio.sfx('move')", 'games/xiangqi_classics.html': "XiangqiAudio.sfx('move')", 'games/gomoku.html': "GomokuAudio.sfx('place',1)",
  'games/rummikub.html': "RummikubAudio.play('turn')", 'games/shogi.html': "T.sfx('koma')", 'games/hanafuda_koikoi.html': "T.sfx('slap')", 'games/shogi_zukou.html': "sfx('slap')", 'games/minesweeper.html': "T.sfx('dig')", 'games/sudoku.html': "sfx('put')",
  'junior/science/element_uno.html': "T.sfx('alert')", 'junior/english/vol_test.html': "playSound('correct')", 'junior/english/basic_grammar.html': "T.sfx('correct')", 'games/riichi.html': "T.sfx('turn')", 'senior/physics/doppler_lab.html': "document.getElementById('tone-all').click();document.getElementById('tone-stop').click()",
  ...Object.fromEntries(['reversi', 'watermelon', 'ludo'].map(g => [`games/${g}.html`, "document.getElementById('sound').click();document.getElementById('sound').click()"])) /* 關掉再打開聲音，會響一聲 */
};
/* 練習頁自己的音效（打字聲等），另外測 */
const OWN = /decimal_times_div|time_times_div|unit_convert|decimal_division|percentage_vertical|five_digit|fraction_add|multiplication_upto|polynomial_|multiplication_formulas|radical_arithmetic|factorization/;
const MUSIC = {
  'games/chess.html': 'ChessAudio.music(true)', 'games/xiangqi.html': 'XiangqiAudio.music(true)', 'games/gomoku.html': 'GomokuAudio.music(true)', 'games/shogi.html': 'T.bgm()', 'games/hanafuda_koikoi.html': 'T.bgm()',
  'games/minesweeper.html': 'T.bgm()', 'games/reversi.html': "document.getElementById('menuMusic').click()", 'games/watermelon.html': "document.getElementById('menuMusic').click()", 'games/ludo.html': "document.getElementById('menuMusic').click()"
};
/* 程式包在區塊或 module 裡、從外面叫不到的頁面：送進瀏覽器前補一個出口（不改檔案） */
const DOOR = {
  'games/riichi_ui.js': [/^ *const music = /m, 'T.sfx=n=>A.play(n);$&'], 'junior/english/basic_grammar.html': [/^ *function playSound/m, 'T.sfx=t=>{if(!audioCtx)audioCtx=new AudioContext();playSound(t)};$&'],
  'games/shogi.html': [/^const RMF=/m, 'T.sfx=sfx;T.bgm=()=>{BGM_ON=true;G=G||{};BGM.start()};$&'], 'games/hanafuda_koikoi.html': [/^const RMF=/m, 'T.sfx=sfx;T.bgm=()=>{BGM_ON=true;G=G||{};BGM.start()};$&'],
  'games/minesweeper.html': [/^function bgmSync/m, 'T.sfx=sfx;T.bgm=()=>{BGM.on=true;BGM.start()};$&'], 'junior/science/element_uno.html': [/^ *function playSound/m, 'T.sfx=playSound;$&'], 'wen_chang_clock/wen_chang_clock.html': [/^ *function startTimer/m, 'T.study=startStudy;$&']
};
const FIRE = 'export const initializeApp=()=>({}),getDatabase=initializeApp,ref=initializeApp,set=async()=>{},update=set,remove=set,get=async()=>({val:()=>null,exists:()=>false}),onValue=()=>()=>{},onDisconnect=()=>({remove:set}),getFirestore=initializeApp,collection=initializeApp,getDocs=async()=>({forEach(){},docs:[],empty:true});';
const init = () => {
  const stub = () => new Proxy(function () { }, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : stub(), apply: () => stub() }); if (location.pathname.includes('wen_chang')) window.firebase = stub();
  const Real = window.AudioContext, made = [], log = []; let block = false, hid = false;
  window.AudioContext = window.webkitAudioContext = class extends Real {
    constructor(...a) { super(...a); made.push(this); }
    get state() { return this.cut ? 'interrupted' : super.state; }
    resume() { if (block) return new Promise(() => { }); this.cut = false; return super.resume(); }
  };
  for (const P of [AudioScheduledSourceNode, AudioBufferSourceNode]) { const f = P.prototype.start; P.prototype.start = function (t = 0, ...a) { log.push({ late: t ? this.context.currentTime - t : 0, on: this.context.state === 'running' }); return f.call(this, t, ...a); }; }
  Object.defineProperty(Document.prototype, 'hidden', { get: () => hid }); Object.defineProperty(Document.prototype, 'visibilityState', { get: () => hid ? 'hidden' : 'visible' });
  window.T = { made, log, block: v => { block = v; }, cut: () => Promise.all(made.map(c => { c.cut = true; return Real.prototype.suspend.call(c); })), hide: v => { hid = v; document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); }, states: () => made.map(c => c.state) };
};
(async () => {
  const browser = await chromium.launch(), fails = []; let checks = 0;
  const one = async file => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    const bad = m => fails.push(file + '：' + m), is = (v, m) => { checks++; if (!v) bad(m); }, js = x => p.evaluate(x), nap = ms => p.waitForTimeout(ms);
    try {
      await ctx.route(u => !u.href.startsWith(BASE), r => r.abort()); await ctx.route(u => DOOR[u.pathname.slice(1)], async x => { const d = DOOR[new URL(x.request().url()).pathname.slice(1)], a = await x.fetch(), t = await a.text(); if (!d[0].test(t)) bad('測試找不到補出口的位置'); await x.fulfill({ response: a, body: t.replace(...d) }); });
      if (/element_uno|basic_grammar/.test(file)) await ctx.route(/gstatic.*firebase-.*\.js/, x => x.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FIRE })); if (BARE) await ctx.route('**/audio_guard.js', x => x.abort()); await ctx.addInitScript(init); await p.goto(BASE + '/' + file, { waitUntil: 'load' }); await nap(700);
      const touch = async () => { await js('document.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}))'); }, list = [], real = () => p.mouse.click(2, 2); await real();
      if (S[file]) list.push(S[file]); else if (await js('!!window.JutorSound')) list.push("JutorSound.play('correct')");
      if (OWN.test(file) && await js('typeof playSound==="function"')) list.push(`playSound('${/time_times_div/.test(file) ? 'type' : 'move'}')`);
      for (const say of list) {
        await js(`${say};0`); await nap(250); is((await js('T.log')).length, say + ' 本來就沒聲音'); await js('T.cut()');
        const n = await js('T.log.length'); await js(`${say};0`); await nap(300); const got = (await js('T.log')).slice(n); is(got.length && (BARE || got.every(x => x.on)), `${say} 中斷後沒有叫醒就排音（或沒聲音）`); is((await js('T.states()')).includes('running'), say + ' 中斷後沒醒');
      }
      if (BARE) { is(!await js('!!window.JutorAudioGuard'), '守門員應該不在'); is(!errs.length, '頁面錯誤 ' + errs.join('；')); return; }
      if (file === 'games/hall.html') { /* 頒獎典禮：中途切走，回來從當下那一段接著響 */
        await js(`(()=>{const d={main:{B:{n:'測試',f:x=>x},list:[]},others:[],empty:0};JutorCeremony.play('gomoku',JutorSeason.cur().key,true,d);[...document.querySelectorAll('body>div')].map(e=>e.shadowRoot).find(Boolean).querySelector('.gate').click()})()`); await nap(2600);
        is(await js('T.log.length') > 10, '典禮沒有聲音'); await js('T.hide(true);T.cut()'); await nap(120); const a = await js('T.log.length'); await nap(2500); is(await js('T.log.length') === a, '典禮在背景累積排程'); await js('T.hide(false)'); await nap(4500);
        const back = (await js('T.log')).slice(a); is(back.length && back.every(x => x.late < .02 && x.on), '典禮回來沒有接著響'); list.push('');
      } else is(list.length || /wen_chang/.test(file), '沒有測到任何音效');
      if (list.length) { /* 系統先不准醒，之後的每次觸碰都要再試 */
        for (let i = 0; i < 2; i++) { await js('T.block(true);T.cut()'); await touch(); await nap(60); await js('T.block(false)'); await touch(); await nap(150); is((await js('T.states()')).includes('running'), '第 ' + (i + 1) + ' 次觸碰沒有叫醒'); }
        await js('T.hide(true);T.cut()'); await js('T.hide(false)'); await nap(150); is((await js('T.states()')).includes('running'), '回到前景沒有叫醒');
      }
      if (MUSIC[file]) {
        await js(`${MUSIC[file]};0`); await nap(3200); const n = await js('T.log.length'); is(n > 3, '配樂沒有播'); await js('T.hide(true);T.cut()'); await nap(120); const a = await js('T.log.length'); await nap(2500); is(await js('T.log.length') === a, '配樂在背景累積排程');
        await js('T.hide(false)'); await nap(150); const back = (await js('T.log')).slice(a); is(back.every(x => x.late < .02), '配樂把過去的音符補播出來'); is(back.length <= 40, '配樂回來時爆音 ' + back.length); await nap(3500); is(await js('T.log.length') > a + 3, '配樂沒有接續');
      }
      if (/wen_chang/.test(file)) { /* HTML 的 audio：切回來被擋下一次，下次觸碰要接著播 */
        await js(`(()=>{const b=document.getElementById('bgm'),f=b.play;T.plays=0;b.play=()=>{T.plays++;return T.deny?Promise.reject(Object.assign(new Error('x'),{name:'NotAllowedError'})):f.call(b)};document.getElementById('username-input').value='test';document.getElementById('minutes-input').value='30';T.study()})()`); await nap(300); is(!await js("document.getElementById('bgm').paused"), '配樂本來就沒播');
        await js('T.hide(true)'); is(await js("document.getElementById('bgm').paused"), '切走要停'); await js('T.deny=true;T.hide(false)'); await nap(100); is(await js("document.getElementById('bgm').paused"), '模擬被擋下'); await js('T.deny=false'); await touch(); await nap(200); is(!await js("document.getElementById('bgm').paused"), '切回來觸碰後沒有接著播');
      }
      is(!errs.length, '頁面錯誤 ' + errs.join('；'));
    } catch (e) { bad('測試中斷 ' + String(e).slice(0, 200)); } finally { await ctx.close(); }
  };
  const todo = PAGES.slice(); await Promise.all(Array.from({ length: 6 }, async () => { while (todo.length) await one(todo.shift()); }));
  await browser.close(); fails.forEach(f => console.log('✗ ' + f)); console.log(`${PAGES.length} 頁，${checks} 項檢查，${fails.length} 項失敗`); process.exit(fails.length ? 1 : 0);
})();
