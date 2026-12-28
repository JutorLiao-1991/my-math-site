/* 把 majiang-core 測試附的對局紀錄（37 場、374 局）逐手餵給 riichi_core.js 重打一遍，比對和牌內容、收付與下一局的局數、本場、供託、點數。
   紀錄裡的途中流局、流局滿貫、包牌與延長賽屬於第 6 階段：那幾局只重播到結束前，不比對結果。 */
const zlib = require('node:zlib'), fs = require('node:fs'), path = require('node:path');
const C = require('../games/riichi_core.js');
const load = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'data/riichi', f + '.json.gz'))));
const tilesOf = (str) => (str.match(/[mpsz]\d+/g) || []).flatMap((x) => [...x.slice(1)].map((n) => x[0] + n));

function wallFor(h, rules) {
  const w = Array(136).fill(null), q = h[0].qipai, left = C.fullTiles(rules.aka);
  const put = (i, p) => { const k = left.indexOf(p); if (k < 0) throw new Error('牌數不符 ' + p); left.splice(k, 1); w[i] = p; };
  const hands = q.shoupai.map(tilesOf); let pos = 0, draw = 52, rin = 122, dora = 126;
  for (const k of [4, 4, 4, 1]) for (let l = 0; l < 4; l++) for (let j = 0; j < k; j++) put(pos++, hands[l].shift());
  put(dora++, q.baopai);
  for (const e of h) { if (e.zimo) put(draw++, e.zimo.p); if (e.gangzimo) put(rin++, e.gangzimo.p); if (e.kaigang) put(dora++, e.kaigang.baopai); }
  const ura = h.map((e) => e.hule && e.hule.fubaopai).find(Boolean); if (ura) ura.forEach((p, i) => put(131 + i, p));
  for (let i = 0; i < 136; i++) if (!w[i]) w[i] = left.pop();
  return w;
}
function replay() {
  const rules = { length: 'south', doubleYakuman: true, allLastStop: false }, out = { games: 0, hands: 0, compared: 0, next: 0, partial: {}, actions: 0, errors: [] };
  for (const g of load('majiang_script')) {
    out.games++;
    g.log.forEach((h, hi) => {
      out.hands++;
      const q = h[0].qipai, seatOf = (l) => (q.jushu + l) % 4, byWind = (a) => a.map((_, l) => a[seatOf(l)]), scores = [];
      q.defen.forEach((x, l) => { scores[seatOf(l)] = x; });
      const err = (m) => { out.errors.push(`${g.title}／第 ${hi + 1} 局：${m}`); };
      try {
        const full = C.makeRules(rules);
        let s = C.newGame({ rules, walls: [wallFor(h, full)], at: { wind: q.zhuangfeng % 4, kyoku: q.jushu, honba: q.changbang, sticks: q.lizhibang, scores } });
        const act = (a) => { const r = C.apply(s, a); if (!r.ok) throw new Error(`${r.code} ${JSON.stringify(a)}`); s = r.s; out.actions++; };
        const passAll = (skip = []) => { for (let guard = 0; s.phase === 'call' && guard < 4; guard++) { const w = C.waiting(s).filter((x) => !skip.includes(x)); if (!w.length) break; act({ seat: w[0], t: 'pass' }); } };
        const wins = h.filter((e) => e.hule).map((e) => e.hule), end = h.find((e) => e.pingju);
        for (let i = 1; i < h.length; i++) {
          const e = h[i];
          if (e.zimo || e.gangzimo) {
            passAll();
            const d = e.zimo || e.gangzimo;
            if (s.phase !== 'act' || s.turn !== seatOf(d.l)) throw new Error('輪到的人不同');
            if (!s.hands[s.turn].split(',')[0].replace('*', '').endsWith(d.p)) throw new Error('摸到的牌不同');
          } else if (e.dapai) {
            const riichi = e.dapai.p.includes('*'); let p = e.dapai.p.replace('*', '');
            if (!s.opt.discard.includes(p)) p = s.opt.discard.find((x) => x.slice(0, 2) === p.slice(0, 2)) || p;
            act({ seat: seatOf(e.dapai.l), t: 'discard', p, ...(riichi ? { riichi: true } : {}) });
          } else if (e.fulou) {
            const m = e.fulou.m, seat = seatOf(e.fulou.l), n = m.replace(/0/g, '5').match(/\d/g);
            passAll([seat]);
            act({ seat, t: n.length === 4 ? 'kan' : n[0] === n[1] ? 'pon' : 'chi', m });
          } else if (e.gang) act({ seat: seatOf(e.gang.l), t: 'kan', m: e.gang.m });
          else if (e.hule) {
            const ron = e.hule.baojia !== null;
            if (!ron) { passAll(); act({ seat: seatOf(e.hule.l), t: 'tsumo' }); } else {
              for (const w of wins) act({ seat: seatOf(w.l), t: 'ron' });
              passAll(wins.map((w) => seatOf(w.l)));
            }
            break;
          } else if (e.pingju) { passAll(); break; }
        }
        const special = end && end.pingju.name !== '荒牌平局' ? end.pingju.name : wins.some((w) => (w.hupai || []).some((y) => y.baojia)) ? '包牌' : '';
        if (special) { out.partial[special] = (out.partial[special] || 0) + 1; return; }
        if (s.phase !== 'end' && s.phase !== 'over') return err('應該已經結束');
        if (end) {
          if (s.result.type !== 'draw') return err('應該是荒牌流局');
          if (byWind(s.result.delta).join() !== end.pingju.fenpei.join()) return err('罰符 ' + byWind(s.result.delta) + ' / ' + end.pingju.fenpei);
        } else {
          if (s.result.winners.length !== wins.length) return err('贏家人數');
          wins.forEach((w, i) => {
            const x = s.result.winners[i], names = (l) => l.map((y) => y.join(':')).sort().join();
            if (x.seat !== seatOf(w.l)) err('贏家順序');
            if (x.points !== w.defen || x.fu !== (w.fu || 0) || x.han !== (w.fanshu || 0)) err(`算點 ${x.han}翻${x.fu}符${x.points} / ${w.fanshu}翻${w.fu}符${w.defen}`);
            if (byWind(x.delta).join() !== w.fenpei.join()) err('收付 ' + byWind(x.delta) + ' / ' + w.fenpei);
            if (names(x.yaku.map((y) => [y.name, y.han || y.yakuman])) !== names(w.hupai.map((y) => [C.YAKU[y.name][1], y.fanshu.length || y.fanshu]))) err('役 ' + JSON.stringify(x.yaku));
          });
        }
        out.compared++;
        const nx = g.log[hi + 1];
        if (nx && s.phase === 'end') {
          const n = nx[0].qipai, r = s.result.next;
          const got = [r.wind, r.kyoku, r.honba, s.sticks, ...[0, 1, 2, 3].map((l) => s.scores[(n.jushu + l) % 4])].join(), want = [n.zhuangfeng, n.jushu, n.changbang, n.lizhibang, ...n.defen].join();
          if (got !== want) err(`下一局 ${got} / ${want}`); else out.next++;
        }
      } catch (e) { err(e.message); }
    });
  }
  return out;
}
module.exports = { replay, load, tilesOf };
if (require.main === module) { const r = replay(); console.log({ ...r, errors: r.errors.length }); console.log(r.errors.slice(0, 30).join('\n')); }
