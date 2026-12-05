const test = require('node:test'), assert = require('node:assert/strict');
const S = require('../senior/physics/spectrum_core.js');
const close = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} !≈ ${b}`);

test('氫：巴耳末系四條可見光與課本數值一致', () => {
  const H = S.ELEMENTS.H, wl = (u, l) => H.lines.find(x => x.u === 'n' + u && x.l === 'n' + l).wl;
  close(wl(3, 2), 656.3, 0.1); close(wl(4, 2), 486.1, 0.1); close(wl(5, 2), 434.0, 0.1); close(wl(6, 2), 410.2, 0.1);
  close(wl(2, 1), 121.6, 0.1); // 來曼 α 在紫外線
  close(S.levelOf(H, 'n1').E, -13.6, 0.01); close(S.levelOf(H, 'n2').E, -3.4, 0.01);
  // 可見光的四條（加 397 nm）全部落在 n = 2
  assert.ok(S.visibleLines(H).every(x => x.l === 'n2'));
  assert.equal(S.band(wl(4, 3)), 'ir');
});

test('每條譜線的波長都和能階差相符（誤差 < 0.01 eV）', () => {
  for (const key of S.ORDER) {
    const el = S.ELEMENTS[key];
    for (const line of el.lines) {
      assert.ok(S.levelOf(el, line.u) && S.levelOf(el, line.l), `${key} ${line.wl}`);
      const d = S.deltaE(el, line);
      assert.ok(d > 0, `${key} ${line.wl} 上下顛倒`);
      close(S.energyFromWavelength(line.wl), d, 0.01);
    }
  }
});

test('吸收：能量剛好才吸收，不符就穿過，夠大就游離', () => {
  const H = S.ELEMENTS.H;
  assert.equal(S.absorb(H, 'n1', 10.00).type, 'pass');
  const r = S.absorb(H, 'n1', 10.20); assert.equal(r.type, 'excite'); assert.equal(r.to, 'n2');
  assert.equal(S.absorb(H, 'n2', 1.89).to, 'n3');
  assert.equal(S.absorb(H, 'n1', 1.89).type, 'pass'); // 基態的氫不吸收紅光
  const ion = S.absorb(H, 'n1', 15); assert.equal(ion.type, 'ionize'); close(ion.excess, 1.4, 0.01);
  assert.equal(S.absorb(H, 'n2', 3.5).type, 'ionize');
  const Na = S.ELEMENTS.Na; assert.equal(S.absorb(Na, 'g', S.energyFromWavelength(589.0)).to, '3p3');
  assert.equal(S.absorb(Na, 'g', S.energyFromWavelength(589.6)).to, '3p1');
});

test('克希荷夫三種光譜', () => {
  const Na = S.ELEMENTS.Na, H = S.ELEMENTS.H;
  const cont = S.bench(null, { source: true, temp: 'none', view: 'front' });
  assert.equal(cont.continuum, 1); assert.equal(cont.lines.length, 0);
  // 室溫鈉蒸氣：吸收 589 雙線（下層是基態），568.8 等下層是激發態的不吸收
  const naRoom = S.bench(Na, { source: true, temp: 'room', view: 'front' });
  assert.deepEqual(naRoom.lines.map(x => x.wl).sort(), [589.0, 589.6]); assert.ok(naRoom.lines.every(x => x.kind === 'dark'));
  // 室溫氫氣：可見光沒有暗線（電子都在 n = 1）
  assert.equal(S.bench(H, { source: true, temp: 'room', view: 'front' }).lines.length, 0);
  // 高溫但比光源冷：巴耳末暗線出現
  assert.equal(S.bench(H, { source: true, temp: 'warm', view: 'front' }).lines.filter(x => x.kind === 'dark').length, 5);
  // 側面看冷氣體：被吸收的光往四面八方放出 → 微弱亮線
  assert.ok(S.bench(Na, { source: true, temp: 'room', view: 'side' }).lines.every(x => x.kind === 'bright' && x.s < 1));
  // 熱氣體：亮線；光源關掉時沒有連續光譜
  const hot = S.bench(H, { source: false, temp: 'hot', view: 'front' });
  assert.equal(hot.continuum, 0); assert.ok(hot.lines.length >= 4 && hot.lines.every(x => x.kind === 'bright'));
  assert.equal(S.bench(H, { source: false, temp: 'room', view: 'side' }).lines.length, 0);
});

test('放電管：大量原子時 Hα 比 Hβ 亮', () => {
  let seed = 7; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const count = {}; for (let i = 0; i < 4000; i++) for (const line of S.cascade(S.ELEMENTS.H, rng)) count[line.wl] = (count[line.wl] || 0) + 1;
  assert.ok(count[656.3] > count[486.1] && count[486.1] > count[434.0]);
  for (const key of S.ORDER) for (let i = 0; i < 50; i++) S.cascade(S.ELEMENTS[key], rng);
});

test('太陽光譜：暗線能對到氫、鈉，A、B 線來自地球大氣', () => {
  assert.deepEqual(S.sunMatches('Na').map(f => f.mark), ['D₂', 'D₁']);
  assert.ok(S.sunMatches('H').some(f => f.mark === 'C') && S.sunMatches('H').some(f => f.mark === 'F'));
  assert.ok(S.sunMatches('O2').every(f => f.earth));
  assert.equal(S.sunMatches('Ne').length, 0);
});

test('神秘光譜：出題與批改', () => {
  let i = 0; const seq = [0.1, 0.9, 0.5]; const rng = () => seq[i++ % seq.length];
  const t = S.mystery(rng, 2); assert.equal(t.length, 2); assert.equal(new Set(t).size, 2);
  assert.ok(S.mysteryLines(t).length > 0);
  assert.deepEqual(S.checkMystery(['Na', 'H'], ['H', 'Na']), { ok: true, missing: [], extra: [] });
  assert.deepEqual(S.checkMystery(['H'], ['H', 'Na']), { ok: false, missing: ['Na'], extra: [] });
});

test('顏色與單位換算', () => {
  assert.deepEqual(S.rgb(300), [0, 0, 0]); const red = S.rgb(650); assert.ok(red[0] > 200 && red[1] < 30);
  close(S.wavelengthFromEnergy(S.energyFromWavelength(500)), 500, 1e-9);
  close(S.energyFromWavelength(121.6), 10.2, 0.01);
});
