/* 鳩特立直麻將：規則核心（純函式，無畫面／網路依賴；單人、線上裁判與測試共用同一份）
   手牌、向聽數與和牌算點採用 riichi_majiang.js（MIT，見 riichi_LICENSE.txt）；規則設定、中文役名、符的明細與牌局流程在這裡。

   牌：字串兩碼。m 萬、p 筒、s 索（1～9，0＝赤五）、z 字牌（1～7＝東南西北白發中）。
   手牌字串：例如 'm123p456z11'，最後一張是剛摸的牌；副露接在逗號後，'+' 來自下家、'=' 對家、'-' 上家；'*' 表示已立直。
   座位：0～3 固定不變；自風由 (座位 - 莊家) 算出。

   牌局狀態 s（可直接轉成 JSON）
     phase：'act' 輪到 turn 出牌｜'call' 等其他家回應｜'end' 這一局結束｜'over' 整場結束
     v：每次進到新的局面加 1。動作可附 v，過期的動作會被拒絕（STALE）。
     wall 136 張不變：pos～end 是還能摸的牌，122～125 嶺上、126～130 寶牌指示、131～135 裏寶牌指示。
   動作 a（apply(s, a) → {ok:true, s} 或 {ok:false, code}，不會改動傳入的 s）
     輪到自己：{seat, t:'discard', p, riichi?}、{seat, t:'tsumo'}、{seat, t:'kan', m}
     回應別家：{seat, t:'ron'|'pass'}、{seat, t:'pon'|'kan'|'chi', m}
     一局結束後：{t:'next'}
     p、m 必須是 optionsOf(s, seat) 給的字串；p 結尾 '_' 表示打出剛摸的那張。
   隱藏資訊：畫面、電腦對手與線上房間都只能用 viewOf(s, seat)，不可直接讀 s。 */
(function (root) {
  'use strict';
  const M = root.RiichiMajiang || (typeof require === 'function' ? require('./riichi_majiang.js') : null);
  const { Shoupai, Shan, Util } = M;

  /* ───────── 規則設定 ───────── */
  /* 預設＝規劃文件的「線上常見」規則包；kiriage 等開關先留好，之後可切換競技規則 */
  const RULES = Object.freeze({
    players: 4,            /* 三麻在第 6 階段才支援 */
    length: 'east',        /* 'one' 一局｜'east' 東風戰｜'south' 半莊 */
    start: 25000, target: 30000,
    uma: Object.freeze([20, 10, -10, -20]),   /* 順位點（千點） */
    aka: Object.freeze({ m: 1, p: 1, s: 1 }), /* 赤五張數 */
    chi: true,
    kuitan: true,          /* 食斷 */
    kuikae: false,         /* 允許食替 */
    multiRon: true,        /* 一炮多響；false＝只有放銃者下家起最近的一家 */
    bust: true,            /* 低於 0 點就結束 */
    allLastStop: true,     /* 最後一局莊家連莊而且是第一名，就結束整場 */
    ippatsu: true, ura: true, kanDora: true, kanUra: true,
    lateKanDora: true,     /* 明槓、加槓的寶牌等打牌時才翻；暗槓立刻翻 */
    notenPenalty: 3000,
    doubleWindFu2: false,  /* 連風牌雀頭：false＝4 符、true＝2 符 */
    kiriage: false,        /* 4 番 30 符、3 番 60 符進位成滿貫 */
    kazoe: true,           /* 累計役滿 */
    multiYakuman: true,    /* 不同役滿可複合 */
    doubleYakuman: true,   /* 國士無雙十三面、四暗刻單騎、大四喜、純正九蓮寶燈各算雙倍役滿 */
    maxYakuman: 6,         /* 複合再多也只算到六倍役滿 */
  });
  const LENGTHS = { one: 1, east: 1, south: 2 };
  function makeRules(patch) {
    const r = { ...RULES, ...(patch || {}) };
    if (r.players !== 4) throw new Error('RULES_PLAYERS');
    if (!LENGTHS[r.length]) throw new Error('RULES_LENGTH');
    r.uma = r.uma.slice(); r.aka = { ...r.aka };
    return r;
  }
  const libRules = (r) => M.rule({
    '連風牌は2符': r.doubleWindFu2, 'クイタンあり': r.kuitan, '切り上げ満貫あり': r.kiriage, '数え役満あり': r.kazoe,
    '役満の複合あり': r.multiYakuman, 'ダブル役満あり': r.doubleYakuman, '役満パオあり': false,
  });

  /* ───────── 牌與亂數 ───────── */
  const N = 4;
  const WINDS = ['東', '南', '西', '北'];
  const LIVE_END = 122, RINSHAN = 122, DORA = 126, URA = 131;
  const norm = (p) => (p[1] === '0' ? p[0] + '5' : p.slice(0, 2));       /* 赤五當作五 */
  const doraOf = (ind) => Shan.zhenbaopai(ind);                          /* 指示牌 → 寶牌 */
  const DIR = ['', '+', '=', '-'];                                       /* 從 from 拿牌，相對於 seat 的方向 */
  const dirOf = (seat, from) => DIR[(from - seat + N) % N];
  const parse = (h) => Shoupai.fromString(h);

  function fullTiles(aka) {
    const out = [];
    for (const s of 'mpsz') for (let n = 1; n <= (s === 'z' ? 7 : 9); n++) for (let i = 0; i < 4; i++) out.push(n === 5 && s !== 'z' && i < (aka[s] || 0) ? s + '0' : s + n);
    return out;
  }
  /* sfc32：種子是四個 32 位元數（單人可只給一個數）；線上房間請給四個密碼學亂數 */
  function rngOf(seed, salt) {
    const w = (Array.isArray(seed) ? seed : [seed]).slice(0, 4).map((x) => x >>> 0);
    while (w.length < 4) w.push(Math.imul(w[w.length - 1] ^ 0x9e3779b9, 0x85ebca6b) >>> 0);
    let [a, b, c, d] = w; d = (d + Math.imul(salt + 1, 0x6d2b79f5)) | 0;
    const next = () => {
      const t = (((a + b) | 0) + d) | 0; d = (d + 1) | 0;
      a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); c = (c + t) | 0;
      return t >>> 0;
    };
    for (let i = 0; i < 20; i++) next();
    return next;
  }
  /** 0～n-1 的均勻亂數：超出整除範圍的值丟掉重抽，不會偏向小的數 */
  function below(next, n) { const lim = 4294967296 - (4294967296 % n); let x; do x = next(); while (x >= lim); return x % n; }
  function makeWall(rules, seed, no) {
    const a = fullTiles(rules.aka), next = rngOf(seed, no);
    for (let i = a.length - 1; i > 0; i--) { const j = below(next, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  /* ───────── 向聽與聽牌 ───────── */
  const shanten = (hand) => Util.xiangting(parse(hand));
  /** 13 張時的聽牌種類；沒聽牌（或只聽自己手上已有四張的牌）回傳 [] */
  function waitsOf(sp) { return Util.xiangting(sp) === 0 ? Util.tingpai(sp) || [] : []; }
  const waits = (hand) => waitsOf(parse(hand));
  /** 打出 p 之後的向聽數 */
  const shantenAfter = (hand, p) => Util.xiangting(parse(hand).dapai(p.slice(0, 2)));

  /* ───────── 役 ───────── */
  const YAKU = {
    '立直': ['riichi', '立直'], 'ダブル立直': ['double_riichi', '雙立直'], '一発': ['ippatsu', '一發'],
    '門前清自摸和': ['tsumo', '門前清自摸和'], '平和': ['pinfu', '平和'], '断幺九': ['tanyao', '斷么九'], '一盃口': ['iipeikou', '一盃口'],
    '場風 東': ['round_wind', '場風 東'], '場風 南': ['round_wind', '場風 南'], '場風 西': ['round_wind', '場風 西'], '場風 北': ['round_wind', '場風 北'],
    '自風 東': ['seat_wind', '自風 東'], '自風 南': ['seat_wind', '自風 南'], '自風 西': ['seat_wind', '自風 西'], '自風 北': ['seat_wind', '自風 北'],
    '翻牌 白': ['haku', '役牌 白'], '翻牌 發': ['hatsu', '役牌 發'], '翻牌 中': ['chun', '役牌 中'],
    '海底摸月': ['haitei', '海底摸月'], '河底撈魚': ['houtei', '河底撈魚'], '嶺上開花': ['rinshan', '嶺上開花'], '槍槓': ['chankan', '搶槓'],
    '七対子': ['chiitoitsu', '七對子'], '三色同順': ['sanshoku', '三色同順'], '一気通貫': ['ittsuu', '一氣通貫'], '混全帯幺九': ['chanta', '混全帶么九'],
    '三色同刻': ['sanshoku_doukou', '三色同刻'], '三暗刻': ['sanankou', '三暗刻'], '三槓子': ['sankantsu', '三槓子'], '対々和': ['toitoi', '對對和'],
    '小三元': ['shousangen', '小三元'], '混老頭': ['honroutou', '混老頭'],
    '二盃口': ['ryanpeikou', '二盃口'], '純全帯幺九': ['junchan', '純全帶么九'], '混一色': ['honitsu', '混一色'], '清一色': ['chinitsu', '清一色'],
    '国士無双': ['kokushi', '國士無雙'], '国士無双十三面': ['kokushi13', '國士無雙十三面'], '四暗刻': ['suuankou', '四暗刻'], '四暗刻単騎': ['suuankou_tanki', '四暗刻單騎'],
    '大三元': ['daisangen', '大三元'], '字一色': ['tsuuiisou', '字一色'], '緑一色': ['ryuuiisou', '綠一色'], '清老頭': ['chinroutou', '清老頭'],
    '小四喜': ['shousuushii', '小四喜'], '大四喜': ['daisuushii', '大四喜'], '九蓮宝燈': ['chuuren', '九蓮寶燈'], '純正九蓮宝燈': ['chuuren9', '純正九蓮寶燈'],
    '四槓子': ['suukantsu', '四槓子'], '天和': ['tenhou', '天和'], '地和': ['chiihou', '地和'],
    'ドラ': ['dora', '寶牌'], '赤ドラ': ['aka', '赤寶牌'], '裏ドラ': ['ura', '裏寶牌'],
  };

  /* ───────── 符的明細 ───────── */
  /* 每一種拆法的符逐項列出；結算畫面用，也用來核對算點程式的結果 */
  function fuItems(blocks, o) {
    if (blocks.length === 7) return { items: [{ name: '七對子', fu: 25 }], raw: 25, fu: 25, blocks };
    if (blocks.length !== 5) return null;
    const items = [{ name: '底符', fu: 20 }];
    const add = (name, fu) => { if (fu) items.push({ name, fu }); };
    const open = blocks.some((b) => /[+=-](?!!)/.test(b));
    let ankou = 0, sets = 0, runs = 0;
    blocks.forEach((b, i) => {
      const win = b.includes('!'), n = b.match(/\d/g), suit = b[0], yao = suit === 'z' || n.some((x) => x === '1' || x === '9');
      if (i === 0) {
        if (suit === 'z') {
          const w = +n[0]; let f = 0;
          if (w === o.roundWind + 1) f += 2;
          if (w === o.seatWind + 1) f += 2;
          if (w >= 5) f += 2;
          if (o.rules.doubleWindFu2 && f > 2) f = 2;
          add(w >= 5 ? '三元牌雀頭' : f > 2 ? '連風牌雀頭' : '風牌雀頭', f);
        }
        if (win) add('單騎聽', 2);
        return;
      }
      if (n[0] === n[1]) {
        const kan = n.length === 4, minko = /[+=-]/.test(b);
        sets++; if (!minko) ankou++;
        const f = 2 * (yao ? 2 : 1) * (minko ? 1 : 2) * (kan ? 4 : 1);
        add((yao ? '么九' : '中張') + (kan ? (minko ? '明槓' : '暗槓') : (minko ? '明刻' : '暗刻')), f);
      } else {
        runs++;
        if (win) {
          const at = b.replace(/[+=\-_]!/, '!').indexOf('!');            /* 和牌張在順子裡的位置：2、3、4 */
          if (at === 3) add('嵌張聽', 2);
          else if ((at === 4 && n[0] === '1') || (at === 2 && n[0] === '7')) add('邊張聽', 2);
        }
      }
    });
    const base = items.reduce((t, x) => t + x.fu, 0), pinfu = !open && base === 20;
    if (o.tsumo) { if (!pinfu) add('自摸', 2); } else if (!open) add('門前清榮和', 10); else if (base === 20) add('鳴牌平和形', 10);
    const raw = items.reduce((t, x) => t + x.fu, 0);
    return { items, raw, fu: Math.ceil(raw / 10) * 10, pinfu, ankou, sets, runs, blocks };
  }

  /* ───────── 和牌算點 ───────── */
  const TIMES = ['', '役滿', '雙倍役滿', '三倍役滿', '四倍役滿', '五倍役滿', '六倍役滿'];
  /** 幾倍役滿的叫法 */
  const timesName = (n) => TIMES[n] || n + ' 倍役滿';
  const LIMIT_NAMES = [[13, '累計役滿'], [11, '三倍滿'], [8, '倍滿'], [6, '跳滿'], [5, '滿貫']];
  /**
   * o：{hand, ron?:'m1-'（牌＋來源方向；自摸省略）, roundWind, seatWind, riichi 0|1|2, ippatsu, rinshan, chankan, last（最後一張）, first（天和／地和）,
   *     dora:[指示牌], ura:[指示牌], honba, sticks, rules}
   * 不是和牌形 → null；沒有役 → {points:0, yaku:[]}；否則 {yaku, han, fu, limit, yakuman, points, pay:[依自風排列的增減]}
   */
  function score(o) {
    const rules = o.rules || RULES, sp = parse(o.hand), ron = o.ron || null, seatWind = o.seatWind || 0, roundWind = o.roundWind || 0;
    const r = Util.hule(sp, ron, Util.hule_param({
      rule: libRules(rules), zhuangfeng: roundWind, menfeng: seatWind, lizhi: o.riichi || 0, yifa: !!o.ippatsu,
      qianggang: !!o.chankan, lingshang: !!o.rinshan, haidi: o.last && !o.rinshan && !o.chankan ? (ron ? 2 : 1) : 0,
      tianhu: o.first && !ron ? (seatWind === 0 ? 1 : 2) : 0,
      baopai: o.dora || [], fubaopai: o.riichi ? o.ura || [] : [], changbang: o.honba || 0, lizhibang: o.sticks || 0,
    }));
    if (!r) return null;
    if (!r.hupai) return { points: 0, yaku: [], han: 0, fu: 0, limit: '', yakuman: 0, pay: [0, 0, 0, 0], fuDetail: null };
    const full = r.damanguan || 0, yakuman = Math.min(full, rules.maxYakuman || 6);
    if (full > yakuman) {
      /* 超過上限：每一家的役滿部分按比例減少，本場與立直棒照付 */
      const win = seatWind, extra = (i) => (i === win ? (o.honba || 0) * 300 + (o.sticks || 0) * 1000 : ron ? (r.fenpei[i] ? -300 * (o.honba || 0) : 0) : -100 * (o.honba || 0));
      r.fenpei = r.fenpei.map((x, i) => ((x || 0) - extra(i)) * yakuman / full + extra(i)); r.defen = r.defen * yakuman / full;
    }
    const yaku = r.hupai.map((h) => { const y = YAKU[h.name]; return yakuman ? { id: y[0], name: y[1], yakuman: h.fanshu.length } : { id: y[0], name: y[1], han: h.fanshu }; });
    let limit = '';
    if (yakuman) limit = timesName(yakuman);
    else {
      const f = LIMIT_NAMES.find(([h]) => r.fanshu >= h && (h !== 13 || rules.kazoe));
      if (f) limit = f[1];
      else { const b = r.fu * 2 ** (r.fanshu + 2); if (b >= 2000 || (rules.kiriage && b === 1920)) limit = '滿貫'; }
    }
    let fuDetail = null;
    if (!yakuman) {
      const has = (id) => yaku.some((y) => y.id === id);
      fuDetail = Util.hule_mianzi(sp, ron).map((b) => fuItems(b, { roundWind, seatWind, rules, tsumo: !ron })).find((d) => d && d.fu === r.fu
        && (d.blocks.length === 7) === has('chiitoitsu')
        && (d.blocks.length === 7 || (d.pinfu === has('pinfu') && (d.ankou === 3) === has('sanankou') && (d.sets === 4) === has('toitoi')))) || null;
    }
    return { yaku, han: r.fanshu || 0, fu: r.fu || 0, limit, yakuman, points: r.defen, pay: r.fenpei.map((x) => x || 0), fuDetail };
  }

  /* ───────── 牌局：建立與開局 ───────── */
  /** opt：{rules, seed（數字或四個數）, dealer 起家, walls（教學與測試用：指定每一局的 136 張）, at（從中途開始：{wind, kyoku, honba, sticks, scores}）} */
  function newGame(opt = {}) {
    const rules = makeRules(opt.rules);
    const g = {
      v: 0, rules, seed: opt.seed === undefined ? 1 : opt.seed, no: 0, dealer0: opt.dealer || 0,
      wind: 0, kyoku: 0, honba: 0, sticks: 0, scores: Array(N).fill(rules.start), ...(opt.at || {}),
    };
    if (opt.walls) g.walls = opt.walls;
    return startHand(g);
  }
  function startHand(g) {
    const wall = g.walls && g.walls[g.no] ? g.walls[g.no].slice() : makeWall(g.rules, g.seed, g.no);
    const dealer = (g.dealer0 + g.kyoku) % N, qi = [[], [], [], []];
    let pos = 0;
    for (const k of [4, 4, 4, 1]) for (let i = 0; i < N; i++) for (let j = 0; j < k; j++) qi[(dealer + i) % N].push(wall[pos++]);
    const s = {
      ...g, wall, pos, end: LIVE_END, dealer, turn: dealer, phase: 'act',
      hands: qi.map((x) => new Shoupai(x).toString()), waits: [[], [], [], []], rivers: [[], [], [], []],
      riichi: [0, 0, 0, 0], ippatsu: [0, 0, 0, 0], tempFuriten: [0, 0, 0, 0], riichiFuriten: [0, 0, 0, 0],
      kans: 0, doraN: 1, lateDora: 0, calls: 0, rinshan: 0, last: null, decl: null, opt: null, pend: null, result: null, final: null,
    };
    for (let i = 0; i < N; i++) s.waits[i] = waits(s.hands[i]);
    drawFor(s, dealer);
    return s;
  }

  const live = (s) => s.end - s.pos;
  const windOf = (s, seat) => (seat - s.dealer + N) % N;
  const doraInd = (s) => s.wall.slice(DORA, DORA + s.doraN);
  const uraInd = (s) => (s.rules.ura ? s.wall.slice(URA, URA + (s.rules.kanUra ? s.doraN : 1)) : []);
  /** 第一巡：自己還沒打過牌，而且全場沒有人鳴牌或開槓 */
  const firstTurn = (s, seat) => s.calls === 0 && s.rivers[seat].length === 0;

  function clone(s) {
    const c = { ...s };
    for (const k of ['scores', 'hands', 'waits', 'riichi', 'ippatsu', 'tempFuriten', 'riichiFuriten']) c[k] = s[k].slice();
    c.rivers = s.rivers.map((r) => r.slice());
    return c;
  }

  function winScore(s, seat, ron, extra) {
    return score({
      hand: s.hands[seat], ron, roundWind: s.wind, seatWind: windOf(s, seat), riichi: s.riichi[seat], ippatsu: s.rules.ippatsu && s.ippatsu[seat],
      dora: doraInd(s), ura: uraInd(s), rules: s.rules, ...extra,
    });
  }
  const tsumoFlags = (s, seat) => ({ rinshan: !!s.rinshan, last: live(s) === 0, first: firstTurn(s, seat) });

  /* ───────── 摸牌與輪到自己 ───────── */
  function drawFor(s, seat, fromDead) {
    let p;
    if (fromDead) { p = s.wall[RINSHAN + s.kans - 1]; s.end--; s.rinshan = 1; } else { p = s.wall[s.pos++]; s.rinshan = 0; }
    s.hands[seat] = parse(s.hands[seat]).zimo(p).toString();
    enterAct(s, seat);
  }
  function enterAct(s, seat) { s.turn = seat; s.phase = 'act'; s.pend = null; s.opt = turnOptions(s, seat); s.v++; }

  function turnOptions(s, seat) {
    const sp = parse(s.hands[seat]), drawn = !!sp._zimo && sp._zimo.length === 2;
    const o = { discard: sp.get_dapai(!s.rules.kuikae) || [], riichi: [], tsumo: false, kan: [] };
    if (!drawn) return o;
    const x = Util.xiangting(sp);
    if (x === -1) { const r = winScore(s, seat, null, tsumoFlags(s, seat)); o.tsumo = !!r && r.points > 0; }
    if (!sp.lizhi && sp.menqian && x <= 0 && live(s) >= N && s.scores[seat] >= 1000) {
      o.riichi = o.discard.filter((p) => waitsOf(sp.clone().dapai(p)).length > 0);
    }
    if (live(s) > 0 && s.kans < 4) {
      o.kan = (sp.get_gang_mianzi() || []).filter((m) => {
        if (!sp.lizhi) return true;                                      /* 立直後只能暗槓剛摸的牌，而且聽牌不能改變 */
        return waitsOf(sp.clone().gang(m)).join() === s.waits[seat].join();
      });
    }
    return o;
  }

  /* ───────── 別家打牌後的回應 ───────── */
  const isFuriten = (s, seat) => !!(s.riichiFuriten[seat] || s.tempFuriten[seat]) || s.waits[seat].some((w) => s.rivers[seat].some((r) => norm(r.p) === w));

  /** kind：'discard' 打牌｜'kakan' 加槓（只能搶槓） */
  function callOptions(s, from, p, kind) {
    const out = {}; let any = false;
    for (let i = 1; i < N; i++) {
      const seat = (from + i) % N, d = p + dirOf(seat, from), o = { ron: false, pon: [], kan: [], chi: [] };
      if (s.waits[seat].includes(norm(p)) && !isFuriten(s, seat)) {
        const r = winScore(s, seat, d, { chankan: kind === 'kakan', last: live(s) === 0 });
        o.ron = !!r && r.points > 0;
      }
      if (kind === 'discard' && live(s) > 0 && !s.riichi[seat]) {
        const sp = parse(s.hands[seat]);
        o.pon = sp.get_peng_mianzi(d) || [];
        if (s.kans < 4) o.kan = sp.get_gang_mianzi(d) || [];
        if (i === 1 && s.rules.chi) o.chi = sp.get_chi_mianzi(d, !s.rules.kuikae) || [];
      }
      if (o.ron || o.pon.length || o.kan.length || o.chi.length) { out[seat] = o; any = true; }
    }
    return any ? out : null;
  }
  const PRI = { ron: 3, pon: 2, kan: 2, chi: 1, pass: 0 };
  const topPri = (o) => (o.ron ? 3 : o.pon.length || o.kan.length ? 2 : o.chi.length ? 1 : 0);

  function openCalls(s, from, p, kind) {
    s.last = { kind, seat: from, p };
    const opt = callOptions(s, from, p, kind);
    if (!opt) { s.v++; return settle(s, null); }                         /* 沒人能鳴也加 1：版本號不能透露剛才有沒有人在考慮 */
    s.phase = 'call'; s.opt = null; s.pend = { opt, ans: {} }; s.v++;
    return s;
  }
  /** 回應夠決定結果了嗎？還要等的人只剩「搶不過目前最高宣告」的，就不用等 */
  function tryResolve(s) {
    const { opt, ans } = s.pend, seats = Object.keys(opt).map(Number);
    const best = Math.max(0, ...Object.values(ans).map((a) => PRI[a.t]));
    if (seats.some((x) => !ans[x] && (topPri(opt[x]) > best || (topPri(opt[x]) === best && best === 3)))) return s;
    return settle(s, ans);
  }
  function settle(s, ans) {
    const { kind, seat: from, p } = s.last, list = ans ? Object.entries(ans).map(([k, a]) => ({ seat: +k, ...a })) : [];
    let rons = list.filter((a) => a.t === 'ron').map((a) => a.seat).sort((a, b) => ((a - from + N) % N) - ((b - from + N) % N));
    if (rons.length) { if (!s.rules.multiRon) rons = rons.slice(0, 1); return finishRon(s, rons, from, p, kind); }
    /* 沒有人榮和：能和卻沒和（包含沒有役、振聽）的人進入同巡振聽；已立直的到這局結束都是振聽 */
    for (let i = 0; i < N; i++) if (i !== from && s.waits[i].includes(norm(p))) { s.tempFuriten[i] = 1; if (s.riichi[i]) s.riichiFuriten[i] = 1; }
    if (s.decl) {                                                        /* 立直宣言牌通過，才放立直棒 */
      const d = s.decl; s.decl = null;
      s.scores[d.seat] -= 1000; s.sticks++; s.riichi[d.seat] = d.double ? 2 : 1; s.ippatsu[d.seat] = 1;
    }
    if (kind === 'kakan') { breakTurn(s); drawFor(s, from, true); return s; }
    const call = list.filter((a) => a.t !== 'pass').sort((a, b) => PRI[b.t] - PRI[a.t])[0];
    if (!call) {
      if (live(s) === 0) return finishDraw(s);
      drawFor(s, (from + 1) % N); return s;
    }
    const river = s.rivers[from]; river[river.length - 1] = { ...river[river.length - 1], c: call.seat };
    breakTurn(s);
    s.hands[call.seat] = parse(s.hands[call.seat]).fulou(call.m).toString();
    if (call.t === 'kan') { s.kans++; if (s.rules.lateKanDora) s.lateDora = 1; else flipDora(s); drawFor(s, call.seat, true); } else { s.rinshan = 0; enterAct(s, call.seat); }
    return s;
  }
  /** 有人鳴牌或開槓：一發全部消失，第一巡結束 */
  function breakTurn(s) { s.calls++; s.ippatsu = [0, 0, 0, 0]; }
  function flipDora(s) { s.lateDora = 0; if (s.rules.kanDora) s.doraN++; }

  /* ───────── 動作 ───────── */
  const fail = (code) => ({ ok: false, code });
  function apply(s0, a) {
    if (!s0 || !a || typeof a.t !== 'string') return fail('BAD_ACTION');
    if (a.v !== undefined && a.v !== s0.v) return fail('STALE');
    if (a.t === 'next') { if (s0.phase !== 'end') return fail('NOT_ENDED'); return { ok: true, s: nextHand(s0) }; }
    if (!Number.isInteger(a.seat) || a.seat < 0 || a.seat >= N) return fail('BAD_SEAT');
    if (s0.phase === 'act') return applyTurn(s0, a);
    if (s0.phase === 'call') return applyCall(s0, a);
    return fail('HAND_OVER');
  }
  function applyTurn(s0, a) {
    const seat = a.seat, o = s0.opt;
    if (seat !== s0.turn) return fail('NOT_YOUR_TURN');
    if (a.t === 'tsumo') { if (!o.tsumo) return fail('CANNOT_TSUMO'); return { ok: true, s: finishTsumo(clone(s0), seat) }; }
    if (a.t === 'kan') {
      if (!o.kan.includes(a.m)) return fail('CANNOT_KAN');
      const s = clone(s0), ankan = /^[mpsz]\d{4}$/.test(a.m);
      s.hands[seat] = parse(s.hands[seat]).gang(a.m).toString();
      s.waits[seat] = waits(s.hands[seat]);
      if (s.lateDora) flipDora(s);                                       /* 連續開槓：先翻上一個槓的寶牌 */
      s.kans++;
      if (ankan) { breakTurn(s); flipDora(s); drawFor(s, seat, true); return { ok: true, s }; }
      if (s.rules.lateKanDora) s.lateDora = 1; else flipDora(s);
      return { ok: true, s: openCalls(s, seat, a.m[0] + a.m.slice(-1), 'kakan') };
    }
    if (a.t !== 'discard') return fail('BAD_ACTION');
    if (!o.discard.includes(a.p)) return fail('CANNOT_DISCARD');
    if (a.riichi && !o.riichi.includes(a.p)) return fail('CANNOT_RIICHI');
    const s = clone(s0), was = s.riichi[seat], double = firstTurn(s, seat), p = a.p.slice(0, 2);
    s.hands[seat] = parse(s.hands[seat]).dapai(p + (a.riichi ? '*' : '')).toString();
    s.waits[seat] = waits(s.hands[seat]);
    s.rivers[seat].push({ p, ...(a.p.length > 2 ? { g: 1 } : {}), ...(a.riichi ? { r: 1 } : {}) });
    s.tempFuriten[seat] = 0; s.rinshan = 0;
    if (was) s.ippatsu[seat] = 0;
    if (s.lateDora) flipDora(s);
    if (a.riichi) s.decl = { seat, double };
    return { ok: true, s: openCalls(s, seat, p, 'discard') };
  }
  function applyCall(s0, a) {
    const o = s0.pend.opt[a.seat];
    if (!o) return fail('NO_OPTION');
    if (s0.pend.ans[a.seat]) return fail('ANSWERED');
    let ans;
    if (a.t === 'pass') ans = { t: 'pass' };
    else if (a.t === 'ron') { if (!o.ron) return fail('CANNOT_RON'); ans = { t: 'ron' }; }
    else if (a.t === 'pon' || a.t === 'kan' || a.t === 'chi') { if (!o[a.t].includes(a.m)) return fail('CANNOT_' + a.t.toUpperCase()); ans = { t: a.t, m: a.m }; }
    else return fail('BAD_ACTION');
    const s = clone(s0);
    s.pend = { opt: s0.pend.opt, ans: { ...s0.pend.ans, [a.seat]: ans } };
    return { ok: true, s: tryResolve(s) };
  }

  /* ───────── 一局結束 ───────── */
  const bySeat = (s, pay) => Array.from({ length: N }, (_, seat) => pay[windOf(s, seat)]);
  function winner(s, seat, r, extra) {
    return { seat, hand: s.hands[seat], yaku: r.yaku, han: r.han, fu: r.fu, limit: r.limit, yakuman: r.yakuman, points: r.points, fuDetail: r.fuDetail, delta: bySeat(s, r.pay), ...extra };
  }
  function finishTsumo(s, seat) {
    const r = winScore(s, seat, null, { ...tsumoFlags(s, seat), honba: s.honba, sticks: s.sticks });
    const w = winner(s, seat, r, {});
    return finish(s, { type: 'tsumo', winners: [w], loser: null, delta: w.delta, renchan: seat === s.dealer }, true);
  }
  function finishRon(s, rons, from, p, kind) {
    const ws = rons.map((seat, i) => {
      const d = p + dirOf(seat, from);                                   /* 本場與供託只給放銃者下家起最近的贏家 */
      const r = winScore(s, seat, d, { chankan: kind === 'kakan', last: live(s) === 0, honba: i ? 0 : s.honba, sticks: i ? 0 : s.sticks });
      return winner(s, seat, r, { tile: p });
    });
    s.decl = null;                                                       /* 立直宣言牌被榮和：立直不成立，不放立直棒 */
    const delta = ws.reduce((t, w) => t.map((x, i) => x + w.delta[i]), Array(N).fill(0));
    return finish(s, { type: 'ron', winners: ws, loser: from, tile: p, chankan: kind === 'kakan', delta, renchan: rons.includes(s.dealer) }, true);
  }
  function finishDraw(s) {
    const tenpai = s.waits.map((w) => w.length > 0), n = tenpai.filter(Boolean).length, pen = s.rules.notenPenalty;
    const delta = tenpai.map((t) => (n === 0 || n === N ? 0 : t ? pen / n : -pen / (N - n)));
    return finish(s, { type: 'draw', reason: 'exhaustive', winners: [], loser: null, tenpai, hands: s.hands.map((h, i) => (tenpai[i] ? h : null)), delta, renchan: tenpai[s.dealer] }, false);
  }
  function finish(s, res, won) {
    s.scores = s.scores.map((x, i) => x + res.delta[i]);
    if (won) s.sticks = 0;
    res.dora = doraInd(s);
    res.ura = res.winners.some((w) => s.riichi[w.seat]) ? uraInd(s) : null;
    const honba = res.renchan || !won ? s.honba + 1 : 0;
    let { wind, kyoku } = s;
    if (!res.renchan && ++kyoku === N) { kyoku = 0; wind++; }
    s.result = res; s.opt = null; s.pend = null; s.v++;
    const lastHand = s.wind === LENGTHS[s.rules.length] - 1 && s.kyoku === N - 1;
    const over = s.rules.length === 'one' || (s.rules.bust && s.scores.some((x) => x < 0)) || wind >= LENGTHS[s.rules.length]
      || (lastHand && res.renchan && s.rules.allLastStop && ranking(s)[0] === s.dealer);
    if (over) { res.left = s.sticks; s.phase = 'over'; s.final = finalOf(s); s.scores = s.final.scores.slice(); s.sticks = 0; } else { s.phase = 'end'; res.next = { wind, kyoku, honba }; }
    return s;
  }
  function nextHand(s) {
    const n = s.result.next;
    const g = { v: s.v, rules: s.rules, seed: s.seed, no: s.no + 1, dealer0: s.dealer0, wind: n.wind, kyoku: n.kyoku, honba: n.honba, sticks: s.sticks, scores: s.scores.slice() };
    if (s.walls) g.walls = s.walls;
    return startHand(g);
  }
  /** 名次：同分時，起家順序在前的人名次較高 */
  function ranking(s) { const ord = (x) => (x - s.dealer0 + N) % N; return [0, 1, 2, 3].sort((a, b) => s.scores[b] - s.scores[a] || ord(a) - ord(b)); }
  /** 終局：剩下的立直棒歸第一名；結算分＝（點數－返點）÷1000＋順位點，第一名補足使四家合計為 0 */
  function finalOf(s) {
    const order = ranking(s), scores = s.scores.slice();
    scores[order[0]] += s.sticks * 1000;
    const tenth = Array(N).fill(0);                                      /* 以 0.1 為單位計算，避免小數誤差 */
    order.forEach((seat, i) => { if (i) tenth[seat] = Math.round((scores[seat] - s.rules.target) / 100) + s.rules.uma[i] * 10; });
    tenth[order[0]] = 0 - tenth.reduce((a, b) => a + b, 0);
    return { order, scores, points: tenth.map((x) => x / 10) };
  }

  /* ───────── 給玩家看的資料 ───────── */
  /** 這個座位現在可以做的事；沒有就回傳 null */
  function optionsOf(s, seat) {
    if (s.phase === 'act') return seat === s.turn ? { kind: 'turn', ...s.opt } : null;
    if (s.phase === 'call') { const o = s.pend.opt[seat]; return o && !s.pend.ans[seat] ? { kind: 'call', ...o } : null; }
    return null;
  }
  const waiting = (s) => [0, 1, 2, 3].filter((x) => optionsOf(s, x));
  /** 逾時或離線時的代打：不鳴牌；輪到自己就打出剛摸的牌（剛鳴牌則打最後一張可打的牌） */
  function autoAction(s, seat) {
    const o = optionsOf(s, seat);
    if (!o) return null;
    return o.kind === 'call' ? { seat, t: 'pass' } : { seat, t: 'discard', p: o.discard[o.discard.length - 1] };
  }
  const meldsOf = (hand) => hand.split(',').slice(1).filter(Boolean);
  const countOf = (hand) => (hand.split(',')[0].match(/\d/g) || []).length;
  /** 單一座位看得到的牌局：不含牌山、種子、裏寶牌、別家手牌，也不透露別家正在考慮鳴牌 */
  function viewOf(s, seat) {
    const o = optionsOf(s, seat), ended = s.phase === 'end' || s.phase === 'over';
    return {
      v: s.v, seat, rules: s.rules, no: s.no, wind: s.wind, kyoku: s.kyoku, honba: s.honba, sticks: s.sticks, dealer: s.dealer, dealer0: s.dealer0,
      scores: s.scores.slice(), phase: ended ? s.phase : o ? o.kind : 'wait', turn: s.turn, left: live(s), dora: doraInd(s),
      hand: s.hands[seat], melds: s.hands.map(meldsOf), counts: s.hands.map(countOf), rivers: s.rivers.map((r) => r.map((x) => ({ ...x }))),
      riichi: s.riichi.slice(), last: s.last ? { ...s.last } : null,
      waits: s.waits[seat].slice(), furiten: s.waits[seat].length > 0 && isFuriten(s, seat), options: o,
      result: ended ? s.result : null, final: s.final,
    };
  }
  /** 單人模式的座位名次顯示等小工具 */
  const roundName = (s) => WINDS[s.wind] + ['一', '二', '三', '四'][s.kyoku] + '局';

  const api = {
    RULES, makeRules, WINDS, YAKU, norm, doraOf, libRules, fullTiles, makeWall, shanten, shantenAfter, waits, score,
    newGame, apply, optionsOf, waiting, autoAction, viewOf, meldsOf, windOf, isFuriten, live, ranking, roundName, timesName,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RiichiCore = api;
})(typeof self !== 'undefined' ? self : globalThis);
