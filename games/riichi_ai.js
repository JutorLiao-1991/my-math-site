/* 鳩特立直麻將：電腦對手四級的入口，以及幼年、青年的打法；成年、大師在 riichi_pro.js。
   只吃 RiichiCore.viewOf() 給的單一座位視角，拿不到牌山、別家手牌與裏寶牌；測試會確認這一點。
   幼年：只看向聽數，同分隨機；只碰役牌；能立直就立直；不防守。
   青年：再比有效牌的剩餘張數，同分時留寶牌；確定有役才鳴牌；有人立直而自己還差兩張以上時，跟打現物。 */
(function (root) {
  'use strict';
  const C = root.RiichiCore || (typeof require === 'function' ? require('./riichi_core.js') : null);
  const M = root.RiichiMajiang || (typeof require === 'function' ? require('./riichi_majiang.js') : null);
  const P = root.RiichiPro || (typeof require === 'function' ? require('./riichi_pro.js') : null);
  const LEVELS = [{ id: 'easy', stage: '幼年' }, { id: 'mid', stage: '青年' }, { id: 'hard', stage: '成年' }, { id: 'master', stage: '大師' }];
  const parse = (h) => M.Shoupai.fromString(h), xt = (sp) => M.Util.xiangting(sp);
  const N = 4, norm = C.norm;
  const isYao = (p) => p[0] === 'z' || p[1] === '1' || p[1] === '9';
  const tilesIn = (str) => (str.match(/[mpsz][\d+=\-_*]+/g) || []).flatMap((x) => (x.match(/\d/g) || []).map((n) => x[0] + n));
  const concealed = (hand) => tilesIn(hand.split(',')[0]);

  /** 從這個座位看，每種牌還有幾張沒現身 */
  function unseen(v) {
    const n = {}, see = (p) => { const k = norm(p); n[k] = (n[k] === undefined ? 4 : n[k]) - 1; };
    concealed(v.hand).forEach(see); v.dora.forEach(see);
    v.melds.forEach((ms) => ms.forEach((m) => tilesIn(m).forEach(see)));
    v.rivers.forEach((r) => r.forEach((x) => { if (x.c === undefined) see(x.p); }));
    return (p) => (n[p] === undefined ? 4 : Math.max(0, n[p]));
  }
  /** 一張牌算幾張寶牌 */
  const doraCount = (v, p) => (p[1] === '0' ? 1 : 0) + v.dora.filter((d) => C.doraOf(d) === norm(p)).length;
  const windTile = (w) => 'z' + (w + 1);
  const myWind = (v) => (v.seat - v.dealer + N) % N;
  const isYakuhai = (v, p) => p[0] === 'z' && (+p[1] >= 5 || p === windTile(v.wind) || p === windTile(myWind(v)));
  const uniq = (list) => { const seen = {}; return list.filter((p) => { const k = p.slice(0, 2); if (seen[k]) return false; seen[k] = 1; return true; }); };

  /** 有效牌張數：摸到會讓向聽數前進的牌，還剩幾張 */
  function ukeire(sp, left) { let n = 0; for (const p of M.Util.tingpai(sp) || []) n += left(p); return n; }

  function pickDiscard(v, level, rnd, list) {
    const any = (a) => a[Math.floor(rnd() * a.length)];
    if (list.length === 1) return list[0];
    const sp = parse(v.hand), items = uniq(list).map((p) => { const t = sp.clone().dapai(p.slice(0, 2)); return { p, t, x: xt(t) }; });
    const best = Math.min(...items.map((i) => i.x));
    if (level === 'easy') return any(items.filter((i) => i.x === best)).p;

    const left = unseen(v), threats = v.riichi.map((r, i) => (r && i !== v.seat ? i : -1)).filter((i) => i >= 0);
    if (threats.length && best >= 2) {
      const safe = (p, t) => v.rivers[t].some((x) => norm(x.p) === norm(p));
      for (let need = threats.length; need > 0; need--) {                /* 多家立直：先找對每一家都安全的牌 */
        const s = items.filter((i) => threats.filter((t) => safe(i.p, t)).length >= need);
        if (s.length) return s.sort((a, b) => a.x - b.x || doraCount(v, a.p) - doraCount(v, b.p))[0].p;
      }
      const honor = items.filter((i) => i.p[0] === 'z' && left(norm(i.p)) <= 1);   /* 沒有現物：打已經看到至少兩張的字牌 */
      if (honor.length) return honor[0].p;
    }
    let top = -1, out = [];
    for (const i of items) {
      if (i.x !== best) continue;
      i.n = ukeire(i.t, left) * 100 - doraCount(v, i.p) * 150 - (isYakuhai(v, norm(i.p)) ? 20 : 0) + (isYao(i.p) ? 10 : 0);
      if (i.n > top) { top = i.n; out = [i]; } else if (i.n === top) out.push(i);
    }
    return any(out.length ? out : items.filter((i) => i.x === best)).p;
  }

  /** 鳴了 m 之後，這手牌確定有役可走嗎：已有（或這次就是）役牌刻子、全部中張、或湊同一種花色 */
  function hasPlan(v, m) {
    const melds = v.melds[v.seat].concat(m || []), mt = melds.map(tilesIn);
    if (mt.some((t) => norm(t[0]) === norm(t[1]) && isYakuhai(v, norm(t[0])))) return true;
    const rest = concealed(v.hand);
    if (m) for (const p of tilesIn(m.replace(/\d(?=[+=\-])/, ''))) { const k = rest.indexOf(p); if (k >= 0) rest.splice(k, 1); }
    const cnt = {}; rest.forEach((p) => { cnt[norm(p)] = (cnt[norm(p)] || 0) + 1; });
    if (Object.keys(cnt).some((p) => cnt[p] >= 3 && isYakuhai(v, p))) return true;
    if (v.rules.kuitan && mt.flat().every((p) => !isYao(p)) && rest.filter(isYao).length <= 2) return true;
    const all = rest.concat(mt.flat()), suits = ['m', 'p', 's'].filter((s) => mt.every((t) => t[0][0] === s || t[0][0] === 'z'));
    return suits.some((s) => all.filter((p) => p[0] !== s && p[0] !== 'z').length <= 2);
  }

  function decideCall(v, level, rnd) {
    const o = v.options, seat = v.seat, pass = { seat, t: 'pass' };
    if (o.ron) return { seat, t: 'ron' };
    const sp = parse(v.hand), now = xt(sp);
    if (level === 'easy') {
      const m = o.pon.find((x) => isYakuhai(v, norm(x)));
      return m && rnd() < 0.8 ? { seat, t: 'pon', m } : pass;
    }
    if (v.riichi.some((r, i) => r && i !== seat) && now >= 2) return pass;
    let best = null;
    for (const [t, list] of [['pon', o.pon], ['chi', o.chi]]) for (const m of list) {
      if (!hasPlan(v, m)) continue;
      const after = sp.clone().fulou(m), cand = after.get_dapai(!v.rules.kuikae) || [];
      if (!cand.length) continue;
      const x = Math.min(...uniq(cand).map((p) => xt(after.clone().dapai(p.slice(0, 2)))));
      if (x >= now) continue;                                            /* 沒有更接近聽牌就不鳴 */
      const s = -x * 10 + (t === 'pon' && isYakuhai(v, norm(m)) ? 5 : 0) + tilesIn(m).reduce((a, p) => a + doraCount(v, p), 0);
      if (!best || s > best.s) best = { s, a: { seat, t, m } };
    }
    return best ? best.a : pass;
  }

  function decideTurn(v, level, rnd) {
    const o = v.options, seat = v.seat;
    if (o.tsumo) return { seat, t: 'tsumo' };
    if (o.kan.length) {
      const sp = parse(v.hand), now = xt(sp), danger = v.riichi.some((r, i) => r && i !== seat);
      for (const m of o.kan) {
        const closed = /^[mpsz]\d{4}$/.test(m);
        if (level === 'easy' ? closed : (closed || !danger) && !(danger && now >= 2) && xt(sp.clone().gang(m)) <= now) return { seat, t: 'kan', m };
      }
    }
    if (o.riichi.length) {
      if (level === 'easy') { const l = uniq(o.riichi); return { seat, t: 'discard', p: l[Math.floor(rnd() * l.length)], riichi: true }; }
      const left = unseen(v), sp = parse(v.hand);
      const l = uniq(o.riichi).map((p) => ({ p, n: ukeire(sp.clone().dapai(p.slice(0, 2)), left) * 10 - doraCount(v, p) * 15 })).sort((a, b) => b.n - a.n);
      if (l[0].n > 0) return { seat, t: 'discard', p: l[0].p, riichi: true };
    }
    return { seat, t: 'discard', p: pickDiscard(v, level, rnd, o.discard) };
  }

  const isPro = (level) => P.LEVELS.includes(level);                      /* 成年、大師：計算較久，畫面會放到 Web Worker */
  /** v：viewOf(s, seat)；level：LEVELS 的 id；回傳可直接交給 RiichiCore.apply 的動作，沒事做回傳 null */
  function decide(v, level = 'easy', rnd = Math.random) {
    if (!v.options) return null;
    if (isPro(level)) return P.decide(v, level);
    return v.options.kind === 'call' ? decideCall(v, level, rnd) : decideTurn(v, level, rnd);
  }
  /** 聽牌提示：打出 p 之後聽哪些牌、各剩幾張（從自己看得到的牌計算） */
  function waitsAfter(v, p) {
    const sp = parse(v.hand); if (p) sp.dapai(p.slice(0, 2));
    if (xt(sp) !== 0) return [];
    const left = unseen(v); return (M.Util.tingpai(sp) || []).map((w) => ({ p: w, n: left(w) }));
  }
  const api = { LEVELS, isPro, decide, unseen, ukeire, waitsAfter, doraCount, isYakuhai, tilesIn, concealed };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RiichiAI = api;
})(typeof self !== 'undefined' ? self : globalThis);
