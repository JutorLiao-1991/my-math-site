/* 鳩特立直麻將：真人日文播報。66 句、1 段役滿開頭台詞和 3 段笑聲由鳩特老師 Jutor 親錄，放在 games/voice/riichi/，檔名就是代號（對照見下面的 GROUPS）。
   什麼時候播：吃碰槓、立直、榮和、自摸喊一聲；結算逐條列番名時一條播一句，寶牌類排在役名後面，滿貫以上最後才播級距；役滿的役名和演出同步，有一半機率先說一句開頭台詞，最後一個役名喊完接一段笑聲。
   不播的：番數、符、點數、寶牌張數（只顯示），振聽、親、子。
   第一次碰畫面之前就先把檔案抓好，碰了畫面才解碼；沒抓到、還沒好、裝置不支援都安靜跳過，不擋牌局。
   用法：const V = RiichiVoice.create({ volume: 0～3, muted, ctx: () => 音訊環境, out: () => 接到哪裡, synth: { 代號: (c, o, t) => 秒數 } });
         synth 是用播報音量播的合成音效，不用下載；目前只有 start（開場）。
         V.unlock();（每次觸控都可以呼叫）  V.call('riichi', 座位);  V.play(代號, { seat, queue 排在前一句後面, done(有沒有播) });  V.stop(); */
(function (root) {
  'use strict';
  const DIR = 'voice/riichi/', VER = 6;                                    /* 重錄後加 1，玩家的瀏覽器才會抓新的 */
  /* 66 句＋役滿開頭 1 段＋笑聲 3 段：[組名, { 代號: 中文 }]。先抓前面的組，因為先用到 */
  const GROUPS = [
    ['動作', { 'act-riichi': '立直', 'act-chi': '吃', 'act-pon': '碰', 'act-kan': '槓', 'act-ron': '榮和', 'act-tsumo': '自摸', 'act-ippatsu': '一發' }],
    ['其他', { ryuukyoku: '流局', tenpai: '聽牌', noten: '不聽' }],
    ['寶牌', { dora: '寶牌', 'aka-dora': '赤寶牌', 'ura-dora': '裏寶牌' }],
    ['級距', { mangan: '滿貫', haneman: '跳滿', baiman: '倍滿', sanbaiman: '三倍滿', kazoe: '累計役滿', yakuman: '役滿', 'double-yakuman': '雙倍役滿', 'triple-yakuman': '三倍役滿', 'quadruple-yakuman': '四倍役滿', 'quintuple-yakuman': '五倍役滿', 'sextuple-yakuman': '六倍役滿' }],
    ['一般役', { 'yaku-riichi': '立直', 'yaku-double-riichi': '雙立直', 'yaku-ippatsu': '一發', 'yaku-menzen-tsumo': '門前清自摸和', 'yaku-tanyao': '斷么九', 'yaku-pinfu': '平和', 'yaku-iipeikou': '一盃口', 'yaku-yakuhai': '役牌', 'yaku-rinshan': '嶺上開花', 'yaku-chankan': '搶槓', 'yaku-haitei': '海底摸月', 'yaku-houtei': '河底撈魚', 'yaku-sanshoku': '三色同順', 'yaku-ittsuu': '一氣通貫', 'yaku-chanta': '混全帶么九', 'yaku-chiitoitsu': '七對子', 'yaku-toitoi': '對對和', 'yaku-sanankou': '三暗刻', 'yaku-sanshoku-doukou': '三色同刻', 'yaku-sankantsu': '三槓子', 'yaku-shousangen': '小三元', 'yaku-honroutou': '混老頭', 'yaku-ryanpeikou': '二盃口', 'yaku-junchan': '純全帶么九', 'yaku-honitsu': '混一色', 'yaku-chinitsu': '清一色' }],
    ['役滿', { 'yakuman-kokushi': '國士無雙', 'yakuman-suankou': '四暗刻', 'yakuman-daisangen': '大三元', 'yakuman-shousuushi': '小四喜', 'yakuman-daisuushi': '大四喜', 'yakuman-tsuuiisou': '字一色', 'yakuman-ryuuiisou': '綠一色', 'yakuman-chinroutou': '清老頭', 'yakuman-chuuren': '九蓮寶燈', 'yakuman-suukantsu': '四槓子', 'yakuman-tenhou': '天和', 'yakuman-chiihou': '地和', 'yakuman-renhou': '人和', 'yakuman-kokushi-13': '國士無雙十三面', 'yakuman-suankou-tanki': '四暗刻單騎', 'yakuman-chuuren-junsei': '純正九蓮寶燈' }],
    ['役滿開頭', { 'yakuman-intro-owatta': '一切都結束了' }],
    ['笑聲', { 'yakuman-laugh-1': '笑聲 1（較長）', 'yakuman-laugh-2': '笑聲 2（較短）', 'yakuman-laugh-3': '笑聲 3' }]
  ];
  const ALL = GROUPS.flatMap(([, x]) => Object.keys(x));
  /* start 沒有錄音：開局播合成的開場音效（riichi_audio.js 的 SFX.start），走同一個播報音量 */
  const CALLS = { riichi: 'act-riichi', chi: 'act-chi', pon: 'act-pon', kan: 'act-kan', ron: 'act-ron', tsumo: 'act-tsumo', ippatsu: 'act-ippatsu', draw: 'ryuukyoku', start: 'start' };
  /* 役的 id → [代號, 讀音]；讀音只顯示在畫面上 */
  const YAKU = {
    riichi: ['yaku-riichi', 'リーチ'], double_riichi: ['yaku-double-riichi', 'ダブルリーチ'], ippatsu: ['yaku-ippatsu', 'イッパツ'], tsumo: ['yaku-menzen-tsumo', 'メンゼンツモ'], pinfu: ['yaku-pinfu', 'ピンフ'], tanyao: ['yaku-tanyao', 'タンヤオ'], iipeikou: ['yaku-iipeikou', 'イーペーコー'],
    haku: ['yaku-yakuhai', 'ハク'], hatsu: ['yaku-yakuhai', 'ハツ'], chun: ['yaku-yakuhai', 'チュン'], round_wind: ['yaku-yakuhai', 'バカゼ'], seat_wind: ['yaku-yakuhai', 'ジカゼ'],
    haitei: ['yaku-haitei', 'ハイテイ'], houtei: ['yaku-houtei', 'ホウテイ'], rinshan: ['yaku-rinshan', 'リンシャンカイホウ'], chankan: ['yaku-chankan', 'チャンカン'],
    chiitoitsu: ['yaku-chiitoitsu', 'チートイツ'], sanshoku: ['yaku-sanshoku', 'サンショクドウジュン'], ittsuu: ['yaku-ittsuu', 'イッキツウカン'], chanta: ['yaku-chanta', 'チャンタ'], sanshoku_doukou: ['yaku-sanshoku-doukou', 'サンショクドウコウ'], sanankou: ['yaku-sanankou', 'サンアンコウ'],
    sankantsu: ['yaku-sankantsu', 'サンカンツ'], toitoi: ['yaku-toitoi', 'トイトイ'], shousangen: ['yaku-shousangen', 'ショウサンゲン'], honroutou: ['yaku-honroutou', 'ホンロウトウ'], ryanpeikou: ['yaku-ryanpeikou', 'リャンペーコー'], junchan: ['yaku-junchan', 'ジュンチャン'], honitsu: ['yaku-honitsu', 'ホンイツ'], chinitsu: ['yaku-chinitsu', 'チンイツ'],
    kokushi: ['yakuman-kokushi', 'コクシムソウ'], kokushi13: ['yakuman-kokushi-13', 'コクシムソウ ジュウサンメンマチ'], suuankou: ['yakuman-suankou', 'スーアンコウ'], suuankou_tanki: ['yakuman-suankou-tanki', 'スーアンコウ タンキ'], daisangen: ['yakuman-daisangen', 'ダイサンゲン'], tsuuiisou: ['yakuman-tsuuiisou', 'ツーイーソー'], ryuuiisou: ['yakuman-ryuuiisou', 'リューイーソー'],
    chinroutou: ['yakuman-chinroutou', 'チンロウトウ'], shousuushii: ['yakuman-shousuushi', 'ショウスーシー'], daisuushii: ['yakuman-daisuushi', 'ダイスーシー'], chuuren: ['yakuman-chuuren', 'チューレンポウトウ'], chuuren9: ['yakuman-chuuren-junsei', 'ジュンセイ チューレンポウトウ'], suukantsu: ['yakuman-suukantsu', 'スーカンツ'], tenhou: ['yakuman-tenhou', 'テンホー'], chiihou: ['yakuman-chiihou', 'チーホー'],
    dora: ['dora', 'ドラ'], aka: ['aka-dora', 'アカドラ'], ura: ['ura-dora', 'ウラドラ']
  };
  const WIND = { 東: 'トン', 南: 'ナン', 西: 'シャー', 北: 'ペー' };
  const LIMITS = { 滿貫: 'mangan', 跳滿: 'haneman', 倍滿: 'baiman', 三倍滿: 'sanbaiman', 累計役滿: 'kazoe' }, TIMES = ['', 'yakuman', 'double-yakuman', 'triple-yakuman', 'quadruple-yakuman', 'quintuple-yakuman', 'sextuple-yakuman'];
  /* 開頭空白較長的，從這一秒開始播，番名出現時才接得上 */
  const FROM = { dora: .7 };
  /* 役滿有幾句是分段喊的：第二聲以後從第幾秒開始（量波形得到），演出在這些時間再震一次 */
  const HITS = { 'yakuman-kokushi-13': [1.485], 'yakuman-suankou-tanki': [1.56] };
  /* 役滿開頭的台詞：任何役滿都有一半機率，在喊役名之前先說 */
  const INTRO = 'yakuman-intro-owatta', CHANCE = .5;
  /* 役滿的笑聲。第一段最長，雙倍以上固定播它；一倍的隨機挑一段 */
  const LAUGHS = ['yakuman-laugh-1', 'yakuman-laugh-2', 'yakuman-laugh-3'];

  /** 一個役的片假名讀音；y＝{id, name} */
  const kana = (y) => (YAKU[y.id] ? YAKU[y.id][1] + (y.id.endsWith('_wind') ? ' ' + WIND[y.name.slice(-1)] : '') : '');
  /** 這個役播哪一句 */
  const clip = (y) => (YAKU[y.id] ? YAKU[y.id][0] : '');
  /** 級距播哪一句；滿貫以下不播，回傳空字串 */
  const limitClip = (w) => (w.yakuman ? TIMES[Math.min(w.yakuman, 6)] : LIMITS[w.limit] || '');

  const VOL = [0, .35, .62, 1], PAN = [0, .4, 0, -.4], AGAIN = 8000;
  function create({ volume = 2, muted = false, ctx = () => null, out = () => null, synth = {} } = {}) {
    const raw = {}, buf = {}, busy = {}, bad = {}; let going = 0, token = 0, live = [], timers = [], end = 0, gain = null, vol = VOL[volume] === undefined ? 2 : +volume, now = '';
    const quiet = () => muted || !vol;
    /** 先抓檔案（一次最多四個，照 GROUPS 的順序），有音訊環境就解碼。抓不到的隔幾秒再試 */
    function load() {
      if (quiet() || !root.fetch) return; const c = ctx();
      for (const k of ALL) {
        if (buf[k] || busy[k]) continue;
        if (raw[k]) { if (c) decode(c, k); continue; }
        if (going >= 4 || (bad[k] && Date.now() - bad[k] < AGAIN)) continue;
        busy[k] = true; going++;
        root.fetch(`${DIR}${k}.mp3?v=${VER}`, { priority: 'low' }).then((r) => { if (!r.ok) throw new Error(k); return r.arrayBuffer(); }).then((a) => { raw[k] = a; }, () => { bad[k] = Date.now(); }).then(() => { busy[k] = false; going--; load(); });
      }
    }
    function decode(c, k) {
      busy[k] = true; const a = raw[k], fin = (b) => { if (!busy[k]) return; busy[k] = false; delete raw[k]; if (b) buf[k] = b; else bad[k] = Date.now(); };
      try { const p = c.decodeAudioData(a, fin, () => fin(null)); if (p && p.catch) p.catch(() => fin(null)); } catch (_) { fin(null); }
    }
    function stop() { token++; timers.forEach(clearTimeout); timers = []; live.forEach((s) => { try { s.stop(); } catch (_) { /* 已經播完 */ } }); live = []; end = 0; now = ''; }
    const ready = (k) => !!(buf[k] || synth[k]) && !quiet();
    const len = (k) => (buf[k] ? buf[k].duration - (FROM[k] || 0) : 0);
    /** 播一句；播完（或不能播）呼叫 done(有沒有播)。queue＝排在前一句後面，不打斷 */
    function play(k, { seat = 0, queue = false, done } = {}) {
      if (!queue) stop(); const my = token, c = ctx(), fin = (ms, did) => { if (done) timers.push(setTimeout(() => { if (my === token) done(did); }, ms)); return did; };
      if (c && c.state !== 'running' && root.JutorAudioGuard) root.JutorAudioGuard.wake(c);   /* 這句來不及，叫醒後下一句播得出來 */
      if (!ready(k) || !c || c.state !== 'running') { if (k) load(); return fin(0, false); }
      try {
        if (!gain || gain.context !== c) { gain = c.createGain(); gain.connect(out() || c.destination); }
        gain.gain.value = VOL[vol];
        const t = Math.max(c.currentTime + .005, queue ? end : 0); let d = len(k);
        if (synth[k]) { const g = c.createGain(); g.connect(gain); d = synth[k](c, g, t); live.push({ stop: () => g.disconnect() }); }
        else {
          const s = c.createBufferSource(); s.buffer = buf[k];
          if (PAN[seat] && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = PAN[seat]; s.connect(p); p.connect(gain); } else s.connect(gain);
          s.start(t, FROM[k] || 0); live.push(s);
        }
        end = t + d; now = k; const wait = (end - c.currentTime) * 1000;
        timers.push(setTimeout(() => { if (my === token && now === k) now = ''; }, wait)); return fin(wait, true);
      } catch (_) { return fin(0, false); }
    }
    load();
    const api = {
      play, stop, load, ready, len, unlock: load, call: (k, seat = 0, opt = {}) => api.play(CALLS[k], { seat, ...opt }),
      /** 役滿演出要排時間表：這一句多長、第二聲以後在哪裡；不能播就回傳 null */
      timing: (k) => (ready(k) ? { len: len(k), hits: HITS[k] || [] } : null),
      /** 這次役滿要不要先說開頭台詞：一半機率，sure＝一定要（測試模式用）。不說或還沒抓好就回傳空字串 */
      intro: (sure = false) => (ready(INTRO) && (sure || Math.random() < CHANCE) ? INTRO : ''),
      /** 這次役滿播哪一段笑聲；times 是幾倍。只挑抓好的，都不能播就回傳空字串 */
      laugh(times) { const l = (times > 1 ? LAUGHS.slice(0, 1) : LAUGHS).filter(ready); return l[Math.floor(Math.random() * l.length)] || ''; },
      volume(v) { if (VOL[v] === undefined) return; vol = +v; if (gain) gain.gain.value = VOL[vol]; if (quiet()) stop(); else load(); }, mute(m) { muted = !!m; if (muted) stop(); else load(); },
      get on() { return !quiet(); }, get playing() { return now; }, get state() { return { vol, muted, ready: Object.keys(buf).length, failed: Object.keys(bad).filter((k) => !buf[k] && !raw[k]).length, all: ALL.length }; }
    };
    return api;
  }
  const api = { create, GROUPS, ALL, CALLS, YAKU, LIMITS, TIMES, HITS, FROM, INTRO, LAUGHS, DIR, kana, clip, limitClip };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RiichiVoice = api;
})(typeof self !== 'undefined' ? self : this);
