const test = require('node:test'), assert = require('node:assert/strict');
const P = require('../senior/physics/photoelectric_core.js');
const close = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} !≈ ${b}`);

test('光子能量、頻率、門檻', () => {
  close(P.photonEnergy(500), 2.48, 0.01);
  close(P.frequency(500), 6.0, 0.01);
  close(P.thresholdWavelength(2.3), 539, 1);
  close(P.thresholdFrequency(2.3), 5.56, 0.02);
  assert.equal(P.emits(650, 2.3), false); assert.equal(P.emits(500, 2.3), true);
  assert.equal(P.band(250), '紫外線');
});

test('停止電壓和光強度無關、和頻率有關', () => {
  close(P.stopping(400, 2.3), 3.0996 - 2.3, 0.001);
  // 電流在 V = −Vs 時歸零，與功率無關
  for (const pw of [10, 90]) { assert.ok(P.current(-0.79, pw, 400, 2.3) > 0); assert.equal(P.current(-0.81, pw, 400, 2.3), 0); }
  assert.ok(P.stopping(300, 2.3) > P.stopping(400, 2.3));
});

test('飽和電流和功率成正比；同功率下波長越短電流越小', () => {
  close(P.saturation(90, 400, 2.3) / P.saturation(30, 400, 2.3), 3, 1e-9);
  assert.ok(P.saturation(50, 300, 2.3) < P.saturation(50, 450, 2.3));
  assert.equal(P.saturation(100, 650, 2.3), 0);
  // 正向電壓越大越接近飽和
  const Is = P.saturation(50, 400, 2.3);
  assert.ok(P.current(0, 50, 400, 2.3) < P.current(2, 50, 400, 2.3)); close(P.current(10, 50, 400, 2.3), Is, Is * 0.01);
});

test('I–V 曲線連續、單調', () => {
  const pts = P.sweep(50, 350, 2.3);
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i][1] >= pts[i - 1][1] - 1e-12);
  close(P.passFraction(0), 1, 1e-12); close(P.passFraction(1), 0, 1e-12); assert.ok(P.passFraction(0.5) > 0 && P.passFraction(0.5) < 0.5);
  close(P.current(-1e-9, 50, 350, 2.3), P.current(0, 50, 350, 2.3), 1e-6);
});

test('停止電壓量測判定', () => {
  assert.equal(P.judgeStop(-0.5, 400, 2.3).why, 'flowing');
  assert.equal(P.judgeStop(-2, 400, 2.3).why, 'over');
  assert.ok(P.judgeStop(-0.81, 400, 2.3).ok);
  assert.equal(P.judgeStop(-1, 650, 2.3).why, 'none');
});

test('由停止電壓對頻率的斜率求出普朗克常數', () => {
  const pts = [250, 300, 350, 400, 450].map(wl => [P.frequency(wl), P.stopping(wl, 2.3)]);
  const fit = P.fitLine(pts);
  close(P.planckFromSlope(fit.slope), 6.63e-34, 0.03e-34);
  close(fit.intercept, -2.3, 0.02);   // 截距 = −φ／e
  const zn = P.fitLine([200, 250].map(wl => [P.frequency(wl), P.stopping(wl, 4.3)]));
  close(zn.slope, fit.slope, 1e-3);   // 換金屬：直線平行
  assert.equal(P.fitLine([[1, 1]]), null);
});

test('波動說預測：光越弱等越久、動能隨強度增加、和頻率無關', () => {
  assert.ok(P.waveDelay(1, 2.3) > 100 * P.waveDelay(100, 2.3) - 1e-9);
  assert.ok(P.waveKmax(90) > P.waveKmax(30));
  assert.equal(P.waveDelay(0, 2.3), Infinity);
});
