/* 鳩特立直麻將：日文播報。立直、吃、碰、槓、榮和、自摸，以及和牌時一條一條唸出番名，做法和鳩特花牌相同：用裝置內建的日文語音。
   沒有日文語音的裝置就不唸，番名照樣一條一條列出來。
   以後要換成真人錄音：把檔案放進 games/voice/，在下面的 REC 填「代號: 檔名」，填了的就播錄音，沒填的繼續用內建語音。
     代號是 CALLS 的鍵、YAKU 的鍵（役的 id）、LIMITS 的鍵；數字（番、符、點）仍由內建語音唸。
   用法：const V = RiichiVoice.create({ on, ctx });  V.unlock(); V.call('riichi', 座位); V.say(文字, { key, seat, done }); V.stop(); */
(function (root) {
  'use strict';
  const REC = {};
  const CALLS = { riichi: 'リーチ', chi: 'チー', pon: 'ポン', kan: 'カン', ron: 'ロン', tsumo: 'ツモ', draw: 'リュウキョク' };
  /* 役的讀音：畫面上也顯示這個片假名 */
  const YAKU = {
    riichi: 'リーチ', double_riichi: 'ダブルリーチ', ippatsu: 'イッパツ', tsumo: 'メンゼンツモ', pinfu: 'ピンフ', tanyao: 'タンヤオ', iipeikou: 'イーペーコー',
    haku: 'ハク', hatsu: 'ハツ', chun: 'チュン', haitei: 'ハイテイ', houtei: 'ホウテイ', rinshan: 'リンシャンカイホウ', chankan: 'チャンカン',
    chiitoitsu: 'チートイツ', sanshoku: 'サンショクドウジュン', ittsuu: 'イッキツウカン', chanta: 'チャンタ', sanshoku_doukou: 'サンショクドウコウ', sanankou: 'サンアンコウ',
    sankantsu: 'サンカンツ', toitoi: 'トイトイ', shousangen: 'ショウサンゲン', honroutou: 'ホンロウトウ', ryanpeikou: 'リャンペーコー', junchan: 'ジュンチャン', honitsu: 'ホンイツ', chinitsu: 'チンイツ',
    kokushi: 'コクシムソウ', kokushi13: 'コクシムソウ ジュウサンメンマチ', suuankou: 'スーアンコウ', suuankou_tanki: 'スーアンコウ タンキ', daisangen: 'ダイサンゲン', tsuuiisou: 'ツーイーソー', ryuuiisou: 'リューイーソー',
    chinroutou: 'チンロウトウ', shousuushii: 'ショウスーシー', daisuushii: 'ダイスーシー', chuuren: 'チューレンポウトウ', chuuren9: 'ジュンセイ チューレンポウトウ', suukantsu: 'スーカンツ', tenhou: 'テンホー', chiihou: 'チーホー',
    dora: 'ドラ', aka: 'アカドラ', ura: 'ウラドラ'
  };
  const WIND = { 東: 'トン', 南: 'ナン', 西: 'シャー', 北: 'ペー' };
  const LIMITS = { 滿貫: 'マンガン', 跳滿: 'ハネマン', 倍滿: 'バイマン', 三倍滿: 'サンバイマン', 累計役滿: 'カゾエヤクマン', 役滿: 'ヤクマン' };
  const NUM = ['', 'イチ', 'ニ', 'サン', 'ヨン', 'ゴ', 'ロク', 'ナナ', 'ハチ', 'キュウ', 'ジュウ', 'ジュウイチ', 'ジュウニ'], HAN = ['', 'イーハン', 'リャンハン', 'サンハン', 'スーハン'];
  const FU = { 20: 'ニジュップ', 25: 'ニジュウゴフ', 30: 'サンジュップ', 40: 'ヨンジュップ', 50: 'ゴジュップ', 60: 'ロクジュップ', 70: 'ナナジュップ', 80: 'ハチジュップ', 90: 'キュウジュップ', 100: 'ヒャップ', 110: 'ヒャクジュップ' };
  const TIMES = ['', 'ヤクマン', 'ダブルヤクマン', 'トリプルヤクマン', 'ヨンバイヤクマン', 'ゴバイヤクマン', 'ロクバイヤクマン'];
  /** 一個役的片假名讀音；y＝{id, name, han} */
  const kana = (y) => (y.id === 'round_wind' ? 'バカゼ ' + WIND[y.name.slice(-1)] : y.id === 'seat_wind' ? 'ジカゼ ' + WIND[y.name.slice(-1)] : YAKU[y.id] || '');
  /** 唸出來的字：寶牌類後面加張數 */
  const speech = (y) => kana(y) + (['dora', 'aka', 'ura'].includes(y.id) ? ' ' + (NUM[y.han] || y.han) : '');
  const limitKana = (w) => (w.yakuman ? TIMES[w.yakuman] || w.yakuman + 'バイヤクマン' : LIMITS[w.limit] || '');
  /** 合計：「サンジュップ サンハン、3900点」「マンガン、8000点」 */
  const total = (w) => (limitKana(w) || `${FU[w.fu] || w.fu + '符'} ${HAN[w.han] || w.han}`) + `、${w.points}点`;

  const PITCH = [1.1, .75, 1.4, .92];                                       /* 四家聲音高低不同，聽得出是誰 */
  function create({ on = true, ctx } = {}) {
    const synth = root.speechSynthesis; let primed = false, token = 0, timer = 0, wake = 0;
    const rec = root.JutorVoice && Object.keys(REC).length ? root.JutorVoice(ctx || (() => null), Object.fromEntries(Object.entries(REC).map(([k, f]) => [k, 'voice/' + f]))) : null;
    const voices = () => { try { return synth ? synth.getVoices() || [] : []; } catch (_) { return []; } };
    const ja = () => voices().find((v) => /^ja/i.test(v.lang));
    voices();                                                               /* 有些瀏覽器要先問一次才會開始載入清單 */
    /** 有清單卻沒有日文：確定不能唸。清單還沒載入時先當作可以 */
    const able = () => !!synth && !(voices().length && !ja());
    /** 每次觸控都可以呼叫；iPhone 要在觸控當下先唸一句空白，之後才准自動出聲 */
    function unlock() { if (rec) rec.load(); if (primed || !synth) return; primed = true; try { const u = new root.SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch (_) { /* 不支援就不唸 */ } }
    function stop() { token++; clearTimeout(timer); clearTimeout(wake); try { if (synth && (synth.speaking || synth.pending)) synth.cancel(); } catch (_) { /* 略 */ } }
    /** 唸一句；唸完（或不能唸、逾時）呼叫 done(有沒有唸)。queue＝排在前一句後面，不打斷 */
    function say(text, { key, seat = 0, done, queue = false } = {}) {
      if (!queue) stop(); const my = token; let over = false;
      const fin = (spoke) => { if (over) return; over = true; clearTimeout(wake); if (my === token && done) done(spoke); };
      if (!on || !text) { if (done) timer = setTimeout(() => fin(false), 0); return false; }
      if (rec && key && rec.play(key, { queue })) { const poll = () => { if (rec.busy()) timer = setTimeout(poll, 60); else fin(true); }; timer = setTimeout(poll, 120); return true; }
      if (!able()) { if (done) timer = setTimeout(() => fin(false), 0); return false; }
      try {
        const u = new root.SpeechSynthesisUtterance(text), v = ja(); u.lang = 'ja-JP'; u.pitch = PITCH[seat] || 1; u.rate = 1.12; if (v) u.voice = v; u.onend = () => fin(true); u.onerror = () => fin(false); say.hold = u;   /* 留住物件，有些瀏覽器會提早回收而不通知 */
        synth.speak(u);
        if (done) wake = setTimeout(() => fin(true), 900 + text.length * 190);   /* 有的瀏覽器唸完不通知 */
        return true;
      } catch (_) { fin(false); return false; }
    }
    return { say, stop, unlock, call: (k, seat = 0, opt = {}) => say(CALLS[k], { key: k, seat, ...opt }), set on(v) { on = !!v; if (!on) stop(); }, get on() { return on; }, get able() { return able(); } };
  }
  const api = { create, CALLS, YAKU, LIMITS, REC, kana, speech, limitKana, total };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RiichiVoice = api;
})(typeof self !== 'undefined' ? self : this);
