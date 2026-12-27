'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');
const lab = require('../analysis.js');

const root = join(__dirname, '..');
const demo = name => lab.parseCSV(readFileSync(join(root, 'data', name + '.csv'), 'utf8'));
const apf = demo('apf'), hires = demo('hires');
const close = (x, y, tol = 1e-5) => assert.ok(Math.abs(x - y) < tol, `${x} vs ${y}`);
function cli(...args) {
  return spawnSync(process.execPath, ['cli.js', ...args], { cwd: root, encoding: 'utf8' });
}

test('CSV accepts decimal scientific notation and diagnoses malformed lines', () => {
  const csv = '\uFEFF Time, RV, sigma\r\n0, -2.5e+1, .2\r\n\r\n1,0,1\n2,1,1\n3,2,1\n4,3,1';
  assert.deepEqual(lab.parseCSV(csv)[0], { time: 0, rv: -25, sigma: 0.2 });
  for (const bad of ['1,,1', '1,0xF,1', '1,1e400,1', '1,2', '1,1,1,1', '1,0,0']) {
    assert.throws(() => lab.parseCSV(csv.replace('1,0,1', bad)), /Line 4/);
  }
  assert.throws(() => lab.parseCSV('time,sigma,rv'), /header/);
  assert.throws(() => lab.parseCSV(' '.repeat(1024 * 1024 + 1)), /1 MiB/);
});

for (const [source, other, period, amplitude, rms, cross, baseline] of [
  ['apf', 'hires', 4.23056091, 55.112803, 2.404601, 3.978283, 38.911549],
  ['hires', 'apf', 4.23085013, 56.015178, 2.839578, 2.806502, 38.357731],
]) {
  test(`CLI recovers ${source} and checks ${other} with the default range`, () => {
    const run = cli('--demo', source, '--json');
    assert.equal(run.status, 0, run.stderr);
    const result = JSON.parse(run.stdout);
    assert.equal(result.comparison, other);
    close(result.best.period, period, 1e-8);
    close(result.best.amplitude, amplitude);
    close(result.best.rms, rms);
    close(result.check.rms, cross);
    close(result.check.nullRms, baseline);
  });
}

test('transfer fits just one weighted zero point even for mismatched data', () => {
  const model = Object.freeze({ period: 4, epoch: 0, amplitude: 4, offset: 100 });
  const rows = [11, 7, 3, 7, 16].map((rv, time) => ({ time, rv, sigma: time === 4 ? 2 : 1 }));
  const check = lab.transfer(model, rows);
  const offset = (4 * 7 + 12 / 4) / 4.25;
  close(check.offset, offset);
  close(check.rms, Math.sqrt((4 * (7 - offset) ** 2 + (12 - offset) ** 2) / 5));
  close(lab.measurements(model, rows, check)[0].prediction, offset + 4);
});

test('a check series favoring the runner-up cannot rerank training peaks', () => {
  const train = lab.analyze(apf);
  const alternate = train.peaks[1];
  const rows = lab.measurements(alternate, hires).map(r => ({ ...r, rv: r.prediction + 17 }));
  const result = lab.analyze(apf, rows);
  assert.deepEqual(result.peaks, train.peaks);
  assert.ok(result.check.rms > 1);
  close(result.checks[1].rms, 0);
});

test('CSV export preserves measured values, phases and residuals for both instruments', () => {
  const { best, check } = lab.analyze(apf, hires);
  const csv = lab.exportCSV(best, apf, hires, check);
  assert.equal(cli('--csv').stdout, csv);
  const [header, ...lines] = csv.trim().split('\n');
  assert.equal(header, 'series,time,rv,sigma,phase,prediction,residual,period_days');
  const rows = [...apf, ...hires];
  assert.equal(lines.length, rows.length);
  for (const [i, line] of lines.entries()) {
    const [series, ...fields] = line.split(',');
    const [time, rv, sigma, phase, prediction, residual, period] = fields.map(Number);
    assert.equal(series, i < apf.length ? 'fit' : 'check');
    assert.deepEqual({ time, rv, sigma }, rows[i]);
    assert.ok(phase >= 0 && phase < 1);
    assert.equal(period, best.period);
    close(prediction + residual, rv);
    const offset = series === 'fit' ? best.offset : check.offset;
    close(prediction, offset + best.amplitude * Math.cos(2 * Math.PI * phase));
  }
});

test('CLI supports custom ranges and an optional independent CSV', () => {
  const single = JSON.parse(cli('data/apf.csv', '--min', '1', '--max', '2', '--json').stdout);
  assert.equal(single.check, null);
  assert.ok(single.peaks.every(m => m.period >= 1 && m.period <= 2));
  const pair = cli('data/apf.csv', '--check', 'data/hires.csv', '--csv');
  assert.equal(pair.stdout, cli('--demo', 'apf', '--csv').stdout);
  assert.match(cli('-h').stdout, /--check/);
});

test('CLI rejects invalid options without contaminating stdout', () => {
  for (const args of [['--demo', 'unknown'], ['--csv', '--json'], ['--check', 'data/apf.csv'],
    ['--min', '40'], ['--max', 'not-a-period'], ['--demo', 'apf', 'data/apf.csv']]) {
    const run = cli(...args);
    assert.equal(run.status, 1);
    assert.equal(run.stdout, '');
    assert.match(run.stderr, /^orbitfold:/);
  }
});

test('transfer rejects extreme error scales instead of reporting a nonfinite RMS', () => {
  const { best } = lab.analyze(apf);
  for (const sigma of [1e-300, 1e300]) {
    assert.throws(() => lab.transfer(best, hires.map(r => ({ ...r, sigma }))), RangeError);
  }
});

test('both offline datasets match the source CSVs byte for byte', () => {
  const context = { window: {} };
  require('node:vm').runInNewContext(readFileSync(join(root, 'data/demo.js'), 'utf8'), context);
  for (const name of ['apf', 'hires']) {
    assert.equal(context.window.OrbitData[name], readFileSync(join(root, 'data', name + '.csv'), 'utf8'));
  }
});
