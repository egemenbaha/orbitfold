// The CLI and the browser share import, ranking, transfer and export semantics.
(function (root) {
  'use strict';
  const engine = typeof module === 'object' ? require('./engine.js') : root.OrbitEngine;
  const defaults = Object.freeze({ minPeriod: 0.5, maxPeriod: 30, oversampling: 8 });
  const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

  function parseCSV(text) {
    if (text.length > 1024 * 1024) throw new RangeError('File exceeds 1 MiB.');
    const lines = text.trim().split(/\r?\n/);
    const cells = line => line.split(',').map(s => s.trim());
    if (cells(lines.shift()).join(',').toLowerCase() !== 'time,rv,sigma') {
      throw new Error('Expected the header time,rv,sigma (days, m/s, m/s).');
    }
    const rows = [];
    for (const [index, line] of lines.entries()) {
      if (!line.trim()) continue;
      const fields = cells(line);
      if (fields.length !== 3 || !fields.every(s => decimal.test(s) && Number.isFinite(+s))) {
        throw new Error(`Line ${index + 2} must contain three numeric fields.`);
      }
      const [time, rv, sigma] = fields.map(Number);
      if (sigma <= 0) throw new RangeError(`Line ${index + 2} needs a positive uncertainty.`);
      rows.push({ time, rv, sigma });
    }
    engine.validate(rows);
    return rows;
  }

  // Keep the entire periodic signal frozen. A new spectrograph has an unknown
  // velocity zero point, so both it and its constant baseline get one intercept.
  function transfer(model, rows) {
    engine.validate(rows);
    const signal = rows.map(r => engine.predict(model, r.time) - model.offset);
    const weights = rows.map(r => 1 / r.sigma ** 2);
    const total = weights.reduce((sum, w) => sum + w, 0);
    if (!(total > 0) || !Number.isFinite(total) || weights.includes(0)) {
      throw new RangeError('Check uncertainties are outside numerical range.');
    }
    const mean = values => values.reduce((sum, v, i) => sum + v * weights[i], 0) / total;
    const rms = values => Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length);
    const constant = mean(rows.map(r => r.rv));
    const offset = mean(rows.map((r, i) => r.rv - signal[i]));
    const result = {
      offset, constant,
      rms: rms(rows.map((r, i) => r.rv - offset - signal[i])),
      nullRms: rms(rows.map(r => r.rv - constant)),
    };
    if (!Object.values(result).every(Number.isFinite) || !(result.nullRms > 0)) {
      throw new RangeError('Check data exceed the supported numerical range.');
    }
    return result;
  }

  function analyze(rows, other = null, options = {}) {
    const settings = { ...defaults, ...options };
    const stats = engine.validate(rows);
    const scan = engine.scan(rows, settings);
    const checks = scan.peaks.map(m => other ? transfer(m, other) : null);
    return { ...scan, settings, stats, checks, check: checks[0] };
  }

  function measurements(model, rows, check = null) {
    const fit = check ? { ...model, offset: check.offset } : model;
    return rows.map(({ time, rv, sigma }) => {
      const prediction = engine.predict(fit, time);
      return { time, rv, sigma, phase: engine.phase(fit, time), prediction,
        residual: rv - prediction, centered: rv - fit.offset };
    });
  }

  function exportCSV(model, rows, other = null, check = null) {
    const output = ['series,time,rv,sigma,phase,prediction,residual,period_days'];
    const add = (name, data) => data.forEach(r => output.push([
      name, r.time, r.rv, r.sigma, r.phase, r.prediction, r.residual, model.period,
    ].join(',')));
    add('fit', measurements(model, rows));
    if (other && check) add('check', measurements(model, other, check));
    return output.join('\n') + '\n';
  }

  const api = Object.freeze({ defaults, parseCSV, analyze, transfer, measurements, exportCSV });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OrbitLab = api;
})(globalThis);
