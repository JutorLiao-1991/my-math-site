/* 黑白棋、西瓜棋、英國十字戲音效模組測試：node tests/test_board_game_audio.cjs
   用假的 AudioContext 檢查排程（數值不合法時真瀏覽器會丟例外），不需要真的發聲。 */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const GAMES = path.join(__dirname, '../games'), A = require(path.join(GAMES, 'board_game_audio.js'));

/* 比照 WebAudio 規格檢查參數：時間與數值要有限、指數漸變不能到 0、頻率要在可聽範圍 */
function fake(state = 'running') {
  const log = { sources: 0, resumed: 0, spans: [], hz: [] }, num = (v, what) => assert.ok(Number.isFinite(v), what + ' 不是有限數：' + v);
  const param = (value, freq) => {
    const see = (v, t) => { num(v, '參數'); num(t, '時間'); assert.ok(t >= 0); if (freq) { assert.ok(v > 20 && v < 20000, '頻率 ' + v); log.hz.push(v); } };
    return { value, setValueAtTime(v, t) { see(v, t); }, exponentialRampToValueAtTime(v, t) { see(v, t); assert.ok(v > 0, '指數漸變要大於 0'); }, setTargetAtTime(v, t) { num(v); num(t); this.value = v; }, cancelScheduledValues: num };
  };
  const node = extra => ({ connect(to) { assert.ok(to, '要接到下一個節點'); return to; }, ...extra });
  const source = extra => { let from = -1; return node({ start(t, off = 0) { num(t); num(off); assert.ok(t >= 0 && off >= 0); from = t; log.sources++; }, stop(t) { assert.ok(from >= 0 && t > from, '結束要晚於開始'); assert.ok(t - from < 4); log.spans.push(t); }, ...extra }); };
  const c = {
    state, currentTime: 1, sampleRate: 48000, destination: {}, log,
    resume() { log.resumed++; return Promise.resolve().then(() => { c.state = 'running'; }); },
    createOscillator: () => source({ type: 'sine', frequency: param(440, true) }), createBufferSource: () => source({ buffer: null }),
    createGain: () => node({ gain: param(1) }), createBiquadFilter: () => node({ type: 'lowpass', frequency: param(350, true), Q: param(1) }),
    createDynamicsCompressor: () => node({ threshold: param(-24), knee: param(30), ratio: param(12), attack: param(.003), release: param(.25) }),
    createBuffer: (ch, n) => { const d = new Float32Array(n); return { getChannelData: () => d }; }
  };
  return c;
}
const PARAMS = [undefined, {}, { n: 0 }, { n: 1, side: 1 }, { n: 6, side: -1, corner: true }, { n: 18, side: 1 }, { n: 99, side: -1 }];
const COMMON = ['tap', 'error', 'start', 'turn', 'win', 'lose', 'pop'];

(async () => {
  /* 三款各有自己的一組，共同事件都有，每個聲音在各種參數下都排得出來 */
  assert.deepEqual(Object.keys(A.PACKS), ['reversi', 'watermelon', 'ludo']); assert.throws(() => A.create('nope'));
  for (const [game, pack] of Object.entries(A.PACKS)) {
    for (const n of COMMON) assert.equal(typeof pack[n], 'function', game + ' 缺 ' + n);
    for (const n of Object.keys(pack)) for (const p of PARAMS) {
      const c = fake(), snd = A.create(game, { context: () => c }); assert.equal(snd.play(n, p), true, `${game}.${n} ${JSON.stringify(p)}`); assert.ok(c.log.sources > 0);
      const len = pack[n](fake(), {}, 0, p || {}); assert.ok(len > .02 && len <= 3.2, `${game}.${n} 長度 ${len}`);
    }
  }
  for (const n of COMMON) assert.equal(new Set(Object.values(A.PACKS).map(p => String(p[n]))).size, 3, n + ' 三款不該相同');

  /* 有音高的音效都在同款配樂的調內，配樂開著時才不會打架（滑音、鼓聲與泛音不是準音高，不算）；黑白棋的錯誤音故意用半音相撞 */
  const M = require(path.join(GAMES, 'board_game_music.js'));
  for (const [game, pack] of Object.entries(A.PACKS)) {
    const scale = new Set(M.SONGS[game].scale.split(' ').map(n => M.midi(n + '4') % 12)); let heard = 0;
    for (const n of Object.keys(pack)) if (game + n !== 'reversierror') for (const p of PARAMS) { const c = fake(); pack[n](c, {}, 0, p || {}); for (const f of c.log.hz) { const m = 69 + 12 * Math.log2(f / 440); if (Math.abs(m - Math.round(m)) < 1e-6) { heard++; assert.ok(scale.has(Math.round(m) % 12), `${game}.${n} 有調外音 ${Math.round(m)}`); } } }
    assert.ok(heard > 100, game + ' ' + heard);
  }
  assert.equal(A.PACKS.ludo.capture, undefined); assert.equal(typeof A.PACKS.ludo.knock, 'function', '十字戲的事件叫擊飛');

  /* 畫面用到的每個聲音都存在 */
  const src = n => fs.readFileSync(path.join(GAMES, n + '.js'), 'utf8'), used = s => [...s.matchAll(/sfx\('(\w+)'/g)].map(m => m[1]);
  for (const g of ['reversi', 'watermelon', 'ludo']) {
    const duel = g !== 'ludo', list = [...used(src(g)), ...used(src('board_shell')), ...used(src('board_online')), ...used(src('board_tutorials')), ...(duel ? [...used(src('board_duel')), 'win', 'lose', 'draw'] : ['win', 'lose'])]; assert.ok(list.length > 8);
    for (const n of list) if (!(g === 'reversi' && n === 'select')) assert.ok(A.PACKS[g][n], `${g} 用到不存在的聲音 ${n}`); // 黑白棋一點就下，沒有「選子」
  }

  /* 靜音：完全不碰音訊環境；解除後恢復；播放中按靜音會把總音量收到 0 */
  let made = 0; const c = fake(), snd = A.create('ludo', { context: () => { made++; return c; } });
  snd.mute(true); for (const n of snd.names) assert.equal(snd.play(n), false); assert.deepEqual([made, c.log.sources], [0, 0]);
  snd.mute(false); assert.equal(snd.play('turn'), true); assert.equal(made, 1); const heard = c.log.sources;
  snd.mute(true); assert.equal(snd.play('win'), false); assert.equal(c.log.sources, heard);

  /* 連續觸發：同名 30 毫秒內只響一次，同時最多 14 個，時間過了就恢復 */
  const d = fake(), s2 = A.create('ludo', { context: () => d }); assert.deepEqual([s2.play('step', { n: 1 }), s2.play('step', { n: 2 })], [true, false]);
  d.currentTime += .04; assert.equal(s2.play('step', { n: 2 }), true); let ok = 0; for (let i = 0; i < 40; i++) { d.currentTime += .031; if (s2.play('win')) ok++; } assert.ok(ok <= 14 && ok >= 10, 'ok ' + ok); d.currentTime += 5; assert.equal(s2.play('win'), true);

  /* 沒有聲音裝置、不認得的名稱、喚醒失敗：都不丟例外 */
  const none = A.create('reversi', { context: () => { throw new Error('no audio'); } }); none.unlock(); none.mute(true); none.mute(false); assert.equal(none.play('win'), false); assert.equal(snd.play('nothing'), false);
  const refuse = fake('suspended'); refuse.resume = () => Promise.reject(new Error('not allowed')); const s3 = A.create('reversi', { context: () => refuse }); s3.unlock(); assert.equal(s3.play('tap'), false);
  /* 睡著的環境先喚醒再播；喚醒前已按靜音就不播 */
  const z = fake('suspended'), s4 = A.create('watermelon', { context: () => z }); s4.play('move'); assert.equal(z.log.sources, 0); await new Promise(r => setTimeout(r, 5)); assert.ok(z.log.resumed && z.log.sources > 0);
  const y = fake('suspended'), s5 = A.create('watermelon', { context: () => y }); s5.play('move'); s5.mute(true); await new Promise(r => setTimeout(r, 5)); assert.equal(y.log.sources, 0);
  console.log('board game audio checks passed');
})().catch(e => { console.error(e); process.exit(1); });
