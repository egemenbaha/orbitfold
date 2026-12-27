// Weighted, floating-mean Lomb–Scargle for single, circular radial-velocity signals.
(function (root) {
  'use strict';

  const TAU = 2 * Math.PI;
  const limits = Object.freeze({
    minRows: 5, maxRows: 5000, maxBins: 100000, maxEvaluations: 25000000,
    minOversampling: 2, maxOversampling: 32,
  });

  function validate(rows) {
    if (!Array.isArray(rows) || rows.length < limits.minRows || rows.length > limits.maxRows) {
      throw new RangeError(`Provide ${limits.minRows}–${limits.maxRows} observations.`);
    }
    const dates = new Set();
    let start = Infinity, end = -Infinity, varies = false;
    for (let i = 0; i < rows.length; i++) {
      const { time, rv, sigma } = rows[i] || {};
      if (![time, rv, sigma].every(Number.isFinite) || sigma <= 0) {
        throw new RangeError(`Observation ${i + 1} needs finite time, RV and positive sigma.`);
      }
      dates.add(time);
      start = Math.min(start, time);
      end = Math.max(end, time);
      if (rv !== rows[0].rv) varies = true;
    }
    if (dates.size < limits.minRows || !Number.isFinite(end - start)) {
      throw new RangeError(`Use at least ${limits.minRows} distinct times spanning a finite interval.`);
    }
    if (!varies) throw new RangeError('Constant velocities have no measurable period.');
    return { count: rows.length, start, end, span: end - start };
  }

  function prepare(rows) {
    const { count, start, span } = validate(rows);
    // Subtract a reference before averaging to retain small variations on a large offset.
    const reference = rows[0].rv;
    const time = Float64Array.from(rows, r => r.time - start);
    const y = Float64Array.from(rows, r => r.rv - reference);
    const w = Float64Array.from(rows, r => 1 / (r.sigma * r.sigma));
    let total = 0, mean = 0, nullChi2 = 0;
    for (let i = 0; i < count; i++) {
      total += w[i];
      mean += w[i] * y[i];
    }
    mean /= total;
    for (let i = 0; i < count; i++) {
      y[i] -= mean;
      nullChi2 += w[i] * y[i] * y[i];
    }
    if (!(nullChi2 > 0) || !Number.isFinite(nullChi2) || w.includes(0)) {
      throw new RangeError('Velocity or uncertainty scale is outside numerical range.');
    }

    // Center BOTH basis vectors to eliminate the intercept at each frequency.
    // Reuse two scratch arrays for every trial in this scan.
    const c = new Float64Array(count), s = new Float64Array(count);
    function solve(period) {
      let mc = 0, ms = 0;
      for (let i = 0; i < count; i++) {
        const angle = TAU * ((time[i] / period) % 1);
        c[i] = Math.cos(angle);
        s[i] = Math.sin(angle);
        mc += w[i] * c[i];
        ms += w[i] * s[i];
      }
      mc /= total;
      ms /= total;
      let cc = 0, ss = 0, cs = 0, yc = 0, ys = 0;
      for (let i = 0; i < count; i++) {
        c[i] -= mc;
        s[i] -= ms;
        const wc = w[i] * c[i], ws = w[i] * s[i];
        cc += wc * c[i];
        ss += ws * s[i];
        cs += wc * s[i];
        yc += wc * y[i];
        ys += ws * y[i];
      }
      const det = cc * ss - cs * cs;
      // Sampling at only one or two distinct phases cannot constrain both coefficients.
      if (!(det > 1e-12 * (cc + ss) ** 2) || cc + ss < 1e-20 * total) return null;
      const a = (ss * yc - cs * ys) / det;
      const b = (cc * ys - cs * yc) / det;
      let chi2 = 0, rss = 0;
      for (let i = 0; i < count; i++) {
        const residual = y[i] - a * c[i] - b * s[i];
        chi2 += w[i] * residual * residual;
        rss += residual * residual;
      }
      const angle = Math.atan2(b, a);
      return {
        period,
        power: Math.max(0, 1 - chi2 / nullChi2),
        amplitude: Math.hypot(a, b),
        offset: reference + (mean - a * mc - b * ms),
        epoch: start + (angle < 0 ? angle + TAU : angle) / TAU * period,
        chi2,
        rms: Math.sqrt(rss / count),
      };
    }
    return { solve, count, span };
  }

  function checkPeriod(period) {
    if (!Number.isFinite(period) || period <= 0 || !Number.isFinite(1 / period)) {
      throw new RangeError('Periods must be positive finite numbers in days.');
    }
  }

  function fit(rows, period) {
    checkPeriod(period);
    const result = prepare(rows).solve(period);
    if (!result) throw new RangeError('Sampling does not constrain a sinusoid at this period.');
    return result;
  }

  function phase(model, time) {
    const cycles = (time - model.epoch) / model.period;
    const fraction = cycles - Math.floor(cycles);
    return fraction === 1 ? 0 : fraction;
  }

  function predict(model, time) {
    return model.offset + model.amplitude * Math.cos(TAU * phase(model, time));
  }

  // Bounded golden-section search in frequency. Retain the grid point itself,
  // so even an optimum at the edge of the requested interval is eligible.
  function refine(solve, periods, i) {
    let lo = 1 / periods[Math.min(i + 1, periods.length - 1)];
    let hi = 1 / periods[Math.max(i - 1, 0)];
    let best = solve(periods[i]);
    function score(frequency) {
      const trial = solve(1 / frequency);
      if (!trial) return Infinity;
      if (trial.chi2 < best.chi2) best = trial;
      return trial.chi2;
    }
    const ratio = (Math.sqrt(5) - 1) / 2;
    let x = hi - ratio * (hi - lo), y = lo + ratio * (hi - lo);
    let left = score(x), right = score(y);
    for (let step = 0; step < 44; step++) {
      if (left < right) {
        hi = y;
        y = x;
        right = left;
        x = hi - ratio * (hi - lo);
        left = score(x);
      } else {
        lo = x;
        x = y;
        left = right;
        y = lo + ratio * (hi - lo);
        right = score(y);
      }
    }
    return best;
  }

  function scan(rows, { minPeriod, maxPeriod, oversampling = 8 } = {}) {
    checkPeriod(minPeriod);
    checkPeriod(maxPeriod);
    const high = 1 / minPeriod, low = 1 / maxPeriod;
    if (high <= low) throw new RangeError('Minimum period must be smaller than maximum period.');
    if (!Number.isInteger(oversampling) ||
        oversampling < limits.minOversampling || oversampling > limits.maxOversampling) {
      throw new RangeError('Oversampling must be an integer from 2 to 32.');
    }

    const { solve, count, span } = prepare(rows);
    const intervals = Math.max(2, Math.ceil((high - low) * span * oversampling));
    const bins = intervals + 1;
    if (bins > limits.maxBins || bins * count > limits.maxEvaluations) {
      throw new RangeError('Search too large. Narrow the period range or use fewer observations.');
    }
    // Equally spaced frequency grid, stored in order of increasing period.
    const periods = [], powers = [], candidates = [];
    for (let i = 0; i <= intervals; i++) {
      const frequency = low + (high - low) * ((intervals - i) / intervals);
      const period = i === 0 ? minPeriod : i === intervals ? maxPeriod : 1 / frequency;
      const trial = solve(period);
      periods.push(period);
      powers.push(trial ? trial.power : 0);
    }
    for (let i = 0; i < bins; i++) {
      if (powers[i] > 0 && powers[i] >= (powers[i - 1] ?? 0) && powers[i] >= (powers[i + 1] ?? 0)) {
        candidates.push(i);
      }
    }
    if (!candidates.length) throw new RangeError('No resolvable signal in the selected range.');
    // Bound the refinement work on long, noisy scans. This is a candidate
    // ranking, not a proof of global optimality or a false alarm probability.
    candidates.sort((a, b) => powers[b] - powers[a]);
    const refined = candidates.slice(0, 32).map(i => refine(solve, periods, i));
    refined.sort((a, b) => a.chi2 - b.chi2);
    const peaks = [];
    for (const trial of refined) {
      if (peaks.every(p => Math.abs(1 / p.period - 1 / trial.period) >= 1 / span)) {
        peaks.push(trial);
      }
      if (peaks.length === 5) break;
    }
    return { periods, powers, peaks, best: peaks[0] };
  }

  const api = Object.freeze({ validate, limits, scan, fit, predict, phase });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OrbitEngine = api;
})(globalThis);
