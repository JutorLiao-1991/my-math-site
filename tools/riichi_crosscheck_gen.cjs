/* 日式麻將算點比對（一）：隨機產生和牌，連同 riichi_core.js 的答案輸出成每行一題的 JSON。
   用法：node tools/riichi_crosscheck_gen.cjs 100000 [種子] > /tmp/riichi.jsonl
   再用 tools/riichi_crosscheck.py 與獨立的 Python 函式庫 mahjong 逐題比對。 */
const C = require('../games/riichi_core.js');
const total = +process.argv[2] || 1000;
let seed = (+process.argv[3] || 20261228) >>> 0;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (n) => Math.floor(rnd() * n), pick = (a) => a[int(a.length)], hit = (p) => rnd() < p;
const ALL = [...new Set(C.fullTiles({}))], YAO = ALL.filter((p) => p[0] === 'z' || /[19]/.test(p[1])), GREEN = ['s2', 's3', 's4', 's6', 's8', 'z6'];
/* 偏向少見役的牌池，讓每種役都有足夠題數 */
const MODES = [
  { w: 40, pool: ALL, set: 0.35 }, { w: 12, pool: ALL, set: 1 }, { w: 10, pool: YAO, set: 0.9 }, { w: 6, pool: ALL.filter((p) => p[0] === 'z'), set: 1 },
  { w: 10, suit: 1, set: 0.4 }, { w: 8, suit: 1, z: 1, set: 0.5 }, { w: 4, pool: GREEN, set: 0.6 }, { w: 4, pool: ALL.filter((p) => p[0] !== 'z' && /[19]/.test(p[1])), set: 1 },
  { w: 6, same: 1, set: 0.3 }, { w: 5, chiitoi: 1 }, { w: 8, pool: YAO, set: 0.3 }, { w: 5, ittsuu: 1, set: 0.35 }, { w: 5, twin: 1, set: 0.1 }, { w: 2, kokushi: 1 }, { w: 2, chuuren: 1 }, { w: 4, pool: ['z5', 'z6', 'z7', 'z1', 'z2', 'z3', 'z4', 'm2', 'p5', 's8'], set: 1 },
];
const SUM = MODES.reduce((t, m) => t + m.w, 0);
const mode = () => { let x = rnd() * SUM; return MODES.find((m) => (x -= m.w) < 0) || MODES[0]; };
const next = (p, k) => p[0] + (+p[1] + k);

function build() {
  const m = mode(), cnt = {}, take = (ps) => { for (const p of ps) cnt[p] = (cnt[p] || 0) + 1; if (ps.some((p) => cnt[p] > 4)) { for (const p of ps) cnt[p]--; return false; } return true; };
  if (m.chiitoi) { const pool = hit(0.3) ? YAO : hit(0.3) ? ALL.filter((p) => p[0] === 'm' || p[0] === 'z') : ALL, b = []; while (b.length < 7) { const p = pick(pool); if (!b.some((x) => x[0] === p)) b.push([p, p]); } return { blocks: b, closed: true }; }
  if (m.kokushi) { const d = pick(YAO); return { blocks: [...YAO, d].map((p) => [p]), closed: true }; }
  if (m.chuuren) { const s = pick(['m', 'p', 's']), e = 1 + int(9); return { blocks: [...'1112345678999'].concat(String(e)).map((n) => [s + n]), closed: true }; }
  let pool = m.pool || ALL;
  if (m.suit) { const s = pick(['m', 'p', 's']); pool = ALL.filter((p) => p[0] === s || (m.z && p[0] === 'z')); }
  const base = m.same ? 1 + int(7) : 0, blocks = [];
  for (let guard = 0; blocks.length < 4 && guard < 200; guard++) {
    let p = pick(pool), ps;
    if (m.same && blocks.length < 3) { p = 'mps'[blocks.length] + base; ps = hit(0.7) ? [p, next(p, 1), next(p, 2)] : [p, p, p]; }
    else if (p[0] === 'z' || hit(m.set) || +p[1] > 7) ps = [p, p, p];
    else { ps = [p, next(p, 1), next(p, 2)]; if (m.pool === GREEN && p !== 's2') continue; if (m.pool === YAO && !/[17]/.test(p[1])) continue; }
    if (m.ittsuu && blocks.length < 3) { const s = blocks.length ? blocks[0][0][0] : pick(['m', 'p', 's']), k = blocks.length * 3 + 1; ps = [s + k, s + (k + 1), s + (k + 2)]; }
    if (m.twin && blocks.length % 2) ps = blocks[blocks.length - 1];
    if (take(ps)) blocks.push(ps);
  }
  if (blocks.length < 4) return null;
  for (let guard = 0; guard < 50; guard++) { const p = pick(pool); if (take([p, p])) { blocks.unshift([p, p]); break; } }
  return blocks.length === 5 ? { blocks, cnt } : null;
}

function make() {
  const h = build(); if (!h) return null;
  const red = {};
  const paint = (p) => { if (p[1] === '5' && red[p[0]]) { red[p[0]] = false; return p[0] + '0'; } return p; };
  let closed = [], melds = [], open = false, kans = 0;
  const openRate = hit(0.5) ? 0 : 0.5;
  h.blocks.forEach((b, i) => {
    if (h.closed || i === 0) { closed.push(...b); return; }
    const isSet = b[0] === b[1], can4 = isSet && h.cnt[b[0]] === 3;
    if (can4 && hit(0.12)) { h.cnt[b[0]]++; kans++; melds.push({ t: 'kan', open: false, ps: [...b, b[0]] }); return; }
    if (hit(openRate)) {
      open = true;
      if (can4 && hit(0.3)) { h.cnt[b[0]]++; kans++; melds.push({ t: hit(0.5) ? 'kan' : 'kakan', open: true, ps: [...b, b[0]] }); } else melds.push({ t: isSet ? 'pon' : 'chi', open: true, ps: b });
      return;
    }
    closed.push(...b);
  });
  const every = closed.concat(...melds.map((m) => m.ps));
  for (const s of 'mps') red[s] = hit(0.5) || every.filter((p) => p === s + '5').length === 4;   /* 四張五一定有一張是赤 */
  for (const m of melds) m.ps = m.ps.map(paint);
  closed = closed.map(paint);
  const wi = int(closed.length), win = closed[wi]; closed.splice(wi, 1);
  const suitStr = (ps) => ['m', 'p', 's', 'z'].map((s) => { const n = ps.filter((p) => p[0] === s).map((p) => p[1]).sort((a, b) => (a === '0' ? 5 : +a) - (b === '0' ? 5 : +b)); return n.length ? s + n.join('') : ''; }).join('');
  const meldStr = (m) => {
    const s = m.ps[0][0], n = m.ps.map((p) => p[1]), five = n.includes('0');
    if (m.t === 'chi') { const k = int(3); return s + n.map((x, i) => x + (i === k ? '-' : '')).join(''); }
    const d = pick(['+', '=', '-']), a = five ? n.filter((x) => x !== '0').concat('0') : n;
    if (m.t === 'pon') return s + a.join('') + d;
    if (!m.open) return s + a.join('');
    return m.t === 'kan' ? s + a.join('') + d : s + a.slice(0, 3).join('') + d + a[3];
  };
  const tsumo = hit(0.4), seatWind = int(4), roundWind = int(3), o = { roundWind, seatWind, riichi: 0, ippatsu: false, rinshan: false, chankan: false, last: false, first: false };
  if (!open && hit(0.45)) { o.riichi = hit(0.15) ? 2 : 1; o.ippatsu = hit(0.3); }
  if (tsumo && kans && hit(0.25)) { o.rinshan = true; o.ippatsu = false; } else if (!tsumo && closed.every((p) => C.norm(p) !== C.norm(win)) && hit(0.05)) o.chankan = true; else if (hit(0.06)) o.last = true;
  if (tsumo && !melds.length && !o.riichi && !o.last && hit(0.03)) o.first = true;
  o.dora = Array.from({ length: 1 + kans }, () => pick(ALL)); o.ura = o.riichi ? Array.from({ length: 1 + kans }, () => pick(ALL)) : [];
  o.honba = hit(0.3) ? int(5) : 0; o.sticks = hit(0.3) ? int(4) : 0;
  const ms = melds.map(meldStr).map((x) => ',' + x).join('');
  o.hand = suitStr(closed) + (tsumo ? win : '') + ms;
  if (!tsumo) o.ron = win + pick(['+', '=', '-']);
  return { o, closed, win, tsumo, melds };
}

let n = 0, out = [];
while (n < total) {
  const q = make(); if (!q) continue;
  const r = C.score({ ...q.o });
  if (!r) throw new Error('應該是和牌形：' + JSON.stringify(q.o));
  if (r.points && !r.yakuman && !r.fuDetail) throw new Error('缺少符的明細：' + JSON.stringify(q.o));
  out.push(JSON.stringify({ ...q, r: { han: r.han, fu: r.fu, yakuman: r.yakuman, points: r.points, pay: r.pay, yaku: r.yaku.map((y) => [y.id, y.han || y.yakuman]) } }));
  if (++n % 5000 === 0) { process.stdout.write(out.join('\n') + '\n'); out = []; }
}
if (out.length) process.stdout.write(out.join('\n') + '\n');
