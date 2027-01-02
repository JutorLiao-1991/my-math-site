/* 鳩特十字戲的日本語介面：譯文齊不齊、格數對不對、有沒有混進日文不用的字、切換只影響文字、不進同步資料。執行：node tests/test_ludo_lang.cjs */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const DIR = path.join(__dirname, '../games/'), read = n => fs.readFileSync(DIR + n, 'utf8'), HAN = /[\u4e00-\u9fff]/, load = n => require(DIR + n + '.js');
const page = (ls = {}, language = 'zh-TW') => { const store = { ...ls }, w = { window: {}, navigator: { language }, localStorage: { getItem: k => k in store ? store[k] : null, setItem: (k, v) => { store[k] = String(v); } } }; vm.createContext(w); vm.runInContext(read('ludo_ja.js') + read('ludo_lang.js'), w); return { L: w.window.LudoLang, J: w.window.LudoJa, store }; };
const { J } = page(), T = J.text, KEYS = Object.keys(T);

/** 取出一支程式裡所有字串（略過註解與正規表示式）；樣板字串的 ${…} 寫成 {}，裡面的字串另外取 */
function literals(src) {
  const out = []; let i = 0;
  (function code(end) {
    let last = '', depth = 0;
    while (i < src.length) {
      const c = src[i], two = src.substr(i, 2);
      if (two === '/*') { i = src.indexOf('*/', i) + 2; continue; } if (two === '//') { i = src.indexOf('\n', i); if (i < 0) i = src.length; continue; }
      if (c === '/' && /^$|[(,=:[!&|?{};<>+]|return$/.test(last)) { let set = false; for (i++; src[i] !== '/' || set; i++) { if (src[i] === '\\') i++; else if (src[i] === '[') set = true; else if (src[i] === ']') set = false; } i++; last = 'x'; continue; }
      if (c === "'" || c === '"') { let s = ''; for (i++; src[i] !== c; i++) { if (src[i] === '\\') i++; s += src[i]; } i++; out.push(s); last = 'x'; continue; }
      if (c === '`') { let s = ''; for (i++; src[i] !== '`';) { if (src[i] === '\\') { s += src[i + 1]; i += 2; } else if (src.substr(i, 2) === '${') { i += 2; s += '{}'; code(true); } else s += src[i++]; } i++; out.push(s); last = 'x'; continue; }
      if (c === '{') depth++; if (c === '}') { if (end && !depth) { i++; return; } depth--; }
      if (/\S/.test(c)) last = /\w/.test(c) ? (/\w$/.test(last) && /\w/.test(src[i - 1]) ? last + c : c) : c; i++;
    }
  })(false); return out;
}
/* 十字戲不會顯示的字：共用檔案裡兩人棋專用的句子，以及只寫給開發者看的訊息 */
const SKIP = new Set(['隨機', '房主先', '對手先', '等對手加入，請朋友進「', '誰先手', '先手', '認輸', '結束這局，算我獲勝', '離開就算對手獲勝，確定要離開嗎？', '確定要結束這盤對局嗎？', '確定認輸', '演出逾時', '線上對決：這一步沒有演完，重新載入', '線上對決：畫面和房間紀錄對不上，重新載入', 'leaderboard_config.js 沒有', '認輸的對局不計入排行榜。', '使用過悔棋或提示的對局不計入排行榜。']);
const FILES = ['ludo.js', 'ludo_tejiu.js', 'ludo_tejiu_ui.js', 'tejiu_cards.js', 'tejiu_deck.js', 'rummikub_tejiu_gate.js', 'board_shell.js', 'board_online.js', 'board_online_core.js', 'board_net.js', 'emoji_reactions.js', 'leaderboard.js'];
const KNOWN = k => KEYS.includes(k);

/* 1. 程式裡每一句中文都有譯文（改了中文、忘了改譯文，這裡會列出來） */
const left = new Set(), used = new Set(); for (const f of FILES) for (const raw of literals(read(f))) {
  const s = raw.replace(/\/\*[\s\S]*?\*\//g, ''); if (!HAN.test(s) || KNOWN(s)) { used.add(s); continue; }
  for (const b of s.split(/<[^>]*>|\{\}|["“”=]/).map(x => x.trim()).filter(x => HAN.test(x))) if (!KEYS.some(k => k.includes(b)) && !SKIP.has(b)) left.add(f + '：' + b);
}
assert.deepEqual([...left], [], '還沒有日文的句子'); assert.ok(used.size > 300, '真的有掃到字串 ' + used.size);
const html = read('ludo.html').replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<noscript[\s\S]*?<\/noscript>/g, ''), seen = [...html.matchAll(/>([^<]+)</g), ...html.matchAll(/(?:aria-label|content)="([^"]+)"/g)].map(m => m[1].trim()).filter(x => HAN.test(x));
assert.ok(seen.length > 15); assert.deepEqual(seen.filter(x => !KNOWN(x)), [], 'ludo.html 寫死的字');
const E = load('ludo_engine'), C = load('ludo_tejiu'), tut = read('board_tutorials.js'); for (const say of literals(tut.slice(tut.indexOf('  ld:'))).filter(x => HAN.test(x) && x.length > 8)) assert.ok(KNOWN(say) || KEYS.some(k => k.includes(say.split('{}')[0])), '教學：' + say);

/* 2. 每張卡：卡名、說明、縮圖下方的一行效果；卡名不重複 */
const codes = Object.keys(C.CARDS); assert.equal(codes.length, 11); assert.deepEqual(Object.keys(J.brief).sort(), codes.slice().sort());
for (const c of codes) { const { name, desc } = C.CARDS[c]; for (const k of [name, desc]) assert.ok(KNOWN(k) && T[k] !== k, c); assert.ok(J.brief[c].length <= 11, '一行放得下 ' + c); } assert.equal(new Set(codes.map(c => T[C.CARDS[c].name])).size, 11);

/* 3. 譯文本身：格數相同、標籤成對、沒有日文不用的字、不寫機率 */
const sjis = new Set(); { const d = new TextDecoder('shift_jis'); for (let a = 0x88; a < 0xfd; a++) for (let b = 0x40; b < 0xfd; b++) for (const ch of d.decode(Uint8Array.of(a, b))) sjis.add(ch); }
const CHINESE = /[你妳們這嗎吧呢啊棋擲]|回合|電腦|房主|玩家|輪到|準備(?!を|の)|規則/; // 「準備」「規則」日文也用，但本站寫「準備OK」「ルール」
for (const k of KEYS) {
  const v = T[k], holes = x => (x.match(/\{\d?\}/g) || []).length, tags = x => (x.match(/<[^>]+>/g) || []).sort().join(); assert.equal(typeof v, 'string'); assert.equal(holes(v), holes(k), k); assert.equal(tags(v), tags(k), k); assert.ok(v.trim(), k);
  for (const ch of v.replace(/<[^>]+>/g, '')) if (HAN.test(ch)) assert.ok(sjis.has(ch), `「${ch}」不是日文用的字：${v}`); const text = v.replace(/準備(OK|中|を|の|が)/g, ''); assert.ok(!CHINESE.test(text), k + ' → ' + v);
  assert.doesNotMatch(v.replace(/href="[^"]*"/g, ''), /\d\s*[%％]|確率/, '不寫機率：' + v);
}

/* 4. 中文模式原樣傳回；沒有選過才看瀏覽器語言；選擇只寫自己的鍵 */
const zh = page().L; assert.equal(zh.ja, false); for (const k of KEYS) assert.equal(zh.tr(k), k); assert.equal(zh.tr`擲 ${3}，走 ${5} 格`, '擲 3，走 5 格'); assert.equal(zh.brief('hudun'), ''); assert.equal(zh.blocks('<li>甲</li>'), '<li>甲</li>'); assert.equal(zh.line([0, '擲 3', 'x']), '擲 3');
for (const [language, want] of [['ja', true], ['ja-JP', true], ['JA-jp', true], ['zh-TW', false], ['en-US', false], ['jam', false], ['', false]]) assert.equal(page({}, language).L.ja, want, language);
assert.equal(page({ ld_lang: 'zh' }, 'ja-JP').L.ja, false, '手動選過就不看瀏覽器'); assert.equal(page({ ld_lang: 'ja' }).L.ja, true); assert.equal(page({ ld_lang: '亂寫' }, 'ja').L.ja, true);
{ const { L, store } = page(); assert.equal(L.set('xx'), false); assert.equal(L.set('ja'), true); assert.deepEqual(store, { ld_lang: 'ja' }); assert.equal(L.tr('輪到你了'), 'あなたの番です'); assert.equal(L.set('zh'), true); assert.equal(L.tr('輪到你了'), '輪到你了'); }
const { L } = page({ ld_lang: 'ja' }); assert.equal(L.tr`輪到 ${'小明'}`, '小明の番'); assert.equal(L.tr('{} 位{}'.replace('{}', '4').replace('{}', '大師')) !== '', true);
assert.deepEqual([...L.both(() => L.tr('輪到你了'))], ['輪到你了', 'あなたの番です']); assert.equal(L.ja, true); assert.equal(L.line([0, '擲 6，走 6 格，擊飛 1 枚，再一回合']), '6が出た、6マス進む、1個踏んだ、もう1ターン', '改版前的存檔'); assert.equal(L.line([0, '舊', '新']), '新');
{ const src = read('rummikub_tejiu_gate.js').match(/fail\((`還沒.*?`), \{ stale/)[1], msg = (w, v) => vm.runInNewContext(src, { w, v }), on = { from: '2027-01-01', to: '2027-01-03' }; for (const w of [on, null]) for (const v of [on, null]) { const x = L.tr(msg(w, v)); assert.ok(/^まだ(保存|終了)していません/.test(x) && !/[還這剛關儲]|開放/.test(x), x); } }
assert.deepEqual([...L.missing], [], '沒有漏翻');

/* 5. 語言不進同步資料：房間、對局、跨裝置同步都不認得這個鍵；會送出去的程式裡沒有讀語言的地方 */
for (const f of ['board_online_core.js', 'board_net.js', 'ludo_engine.js', 'ludo_tejiu.js', 'rummikub_tejiu_gate.js']) assert.doesNotMatch(read(f), /LudoLang|ld_lang|\btr\(|navigator\.language/, f);
assert.doesNotMatch(fs.readFileSync(path.join(DIR, '../sync.js'), 'utf8'), /ld_lang/); assert.equal((read('ludo_lang.js').match(/setItem/g) || []).length, 1); assert.doesNotMatch(read('ludo.js').replace(/\/\*[\s\S]*?\*\//g, ''), /ld_prefs[^;]{0,200}lang/);
console.log('Ludo language checks passed：', KEYS.length, '句，', codes.length, '張卡');
