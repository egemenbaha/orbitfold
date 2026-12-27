'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { fit, scan, validate, limits, predict, phase } = require('../engine.js');

function close(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `Expected ${expected} ± ${tolerance}, received ${actual}`);
}

// Sample away from regular cadence, without using the model under test.
function observations(period = 4.23173, noise = 0) {
  return Array.from({ length: 83 }, (_, i) => {
    const t = 2.7 * i + 1.8 * Math.sin(i * 5.233);
    const sigma = 0.7 + (i % 6) / 4;
    return {
      time: 2450000 + t,
      rv: -23000 + 54 * Math.cos(2 * Math.PI * (t - 1.37) / period)
        + noise * sigma * Math.sin(17 * i),
      sigma,
    };
  });
}
const range = { minPeriod: 1.1, maxPeriod: 30 };

test('recovers off-grid period, semi-amplitude, offset and epoch', () => {
  const rows = observations();
  const { best, periods, powers } = scan(rows, range);
  close(best.period, 4.23173, 1e-9);
  close(best.amplitude, 54);
  close(best.offset, -23000);
  close(best.epoch, 2450001.37);
  close(best.power, 1);
  close(best.rms, 0, 1e-7);
  assert.ok(!periods.includes(best.period));
  assert.ok(best.power >= Math.max(...powers));
  for (const r of rows) close(predict(best, r.time), r.rv, 1e-7);
});

test('weights change the fit; estimates match an analytic four-phase example', () => {
  // At phase zero, 10 and 15 with weights 1 and 1/4 have a weighted mean of 11.
  // The other phase means are 8, 3 and 6. Thus offset=7, cos=4 and sin=1.
  const rows = [10, 8, 3, 6, 15].map((rv, time) => ({ time, rv, sigma: time === 4 ? 2 : 1 }));
  const model = fit(rows, 4);
  close(model.offset, 7);
  close(model.amplitude, Math.sqrt(17));
  close(model.epoch, 2 * Math.atan(1 / 4) / Math.PI);
  close(model.chi2, 1 + 16 / 4);
  close(model.rms, Math.sqrt(17 / 5));
  const mean = (10 + 8 + 3 + 6 + 15 / 4) / 4.25;
  const nullChi2 = rows.reduce((sum, r) => sum + ((r.rv - mean) / r.sigma) ** 2, 0);
  close(model.power, 1 - 5 / nullChi2);
  assert.notEqual(fit(rows.map(r => ({ ...r, sigma: 1 })), 4).amplitude, model.amplitude);
});

test('noisy fit satisfies all weighted normal equations', () => {
  const rows = observations(4.23173, 2);
  const model = fit(rows, 4.2);
  const dot = [0, 0, 0];
  for (const r of rows) {
    const angle = 2 * Math.PI * (r.time - rows[0].time) / model.period;
    const wr = (r.rv - predict(model, r.time)) / r.sigma ** 2;
    dot[0] += wr;
    dot[1] += wr * Math.cos(angle);
    dot[2] += wr * Math.sin(angle);
  }
  for (const value of dot) close(value, 0, 2e-6);
});

test('time and velocity shifts, row order and global uncertainty scaling preserve the signal', () => {
  const rows = observations(4.23173, 2);
  const shifted = rows.map(r => ({
    time: r.time - 2450000, rv: r.rv + 36000, sigma: r.sigma * 2,
  })).reverse();
  const original = scan(rows, range).best;
  const other = scan(shifted, range).best;
  close(other.period, original.period);
  close(other.power, original.power);
  close(other.amplitude, original.amplitude, 1e-6);
  close(other.offset, original.offset + 36000, 1e-6);
  close(other.epoch, original.epoch - 2450000, 1e-6);
  close(other.chi2, original.chi2 / 4);
  close(other.rms, original.rms, 1e-6);
});

test('closed, uniform frequency grid and distinct peaks sorted by power', () => {
  const rows = observations(4.23173, 1);
  const { span } = validate(rows);
  const { periods, powers, peaks, best } = scan(rows, range);
  assert.equal(periods.length, powers.length);
  assert.equal(periods[0], range.minPeriod);
  assert.equal(periods.at(-1), range.maxPeriod);
  const spacing = 1 / periods[0] - 1 / periods[1];
  assert.ok(spacing > 0 && spacing <= 1 / (8 * span));
  for (let i = 1; i < periods.length; i++) {
    close(1 / periods[i - 1] - 1 / periods[i], spacing, 1e-14);
  }
  assert.ok(powers.every(power => power >= 0 && power <= 1));
  assert.equal(peaks.length, 5);
  assert.equal(best, peaks[0]);
  for (const [i, p] of peaks.entries()) {
    for (const q of peaks.slice(0, i)) {
      assert.ok(p.power <= q.power);
      assert.ok(Math.abs(1 / p.period - 1 / q.period) >= 1 / span);
    }
  }
});

test('search includes both boundary optima and never extrapolates', () => {
  for (const p of [range.minPeriod, range.maxPeriod]) {
    const result = scan(observations(p), range);
    close(result.best.period, p, 1e-9);
    assert.ok(result.peaks.every(m => m.period >= range.minPeriod && m.period <= range.maxPeriod));
  }
});

test('phase wraps before and after the maximum', () => {
  const model = { epoch: 5, period: 4, offset: 10, amplitude: 3 };
  close(phase(model, 4), 0.75);
  close(phase(model, 13), 0);
  close(predict(model, 5), 13);
  close(predict(model, 3), 7);
});

test('singular cadence is rejected by fit and excluded from peak selection', () => {
  const rows = Array.from({ length: 24 }, (_, time) => ({
    time, rv: Math.cos(2 * Math.PI * time / 4), sigma: 1,
  }));
  assert.throws(() => fit(rows, 1), /constrain/);
  assert.throws(() => fit(rows, 2), /constrain/);
  const result = scan(rows, { minPeriod: 2, maxPeriod: 6 });
  assert.equal(result.powers[0], 0);
  close(result.best.period, 4);
});

test('invalid input and excessive scans fail before allocating the grid', () => {
  const rows = observations();
  assert.throws(() => validate([]), /observations/);
  assert.throws(() => validate(Array(limits.maxRows + 1).fill(rows[0])), /observations/);
  assert.throws(() => validate(rows.map(r => ({ ...r, time: 1 }))), /distinct/);
  assert.throws(() => validate(rows.map(r => ({ ...r, rv: 1 }))), /Constant/);
  for (const invalid of [{ time: NaN }, { rv: Infinity }, { sigma: 0 }, { sigma: -1 }, { sigma: '1' }]) {
    assert.throws(() => validate([{ ...rows[0], ...invalid }, ...rows.slice(1)]), /Observation 1/);
  }
  for (const period of [-1, 0, Infinity, NaN]) assert.throws(() => fit(rows, period), /positive/);
  assert.throws(() => scan(rows, { ...range, minPeriod: 40 }), /smaller/);
  assert.throws(() => scan(rows, { ...range, oversampling: 1 }), /Oversampling/);
  assert.throws(() => scan(rows, { ...range, minPeriod: 1e-5 }), /large/);
});
