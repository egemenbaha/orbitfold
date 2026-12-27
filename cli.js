#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const lab = require('./analysis.js');

function read(file) {
  if (fs.statSync(file).size > 1024 * 1024) throw new Error('File exceeds 1 MiB.');
  return lab.parseCSV(fs.readFileSync(file, 'utf8'));
}

function run() {
  const { values: flags, positionals } = parseArgs({
    options: {
      demo: { type: 'string' }, check: { type: 'string' },
      min: { type: 'string' }, max: { type: 'string' },
      json: { type: 'boolean' }, csv: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    allowPositionals: true,
  });
  if (flags.help) {
    console.log(`node cli.js [--demo apf|hires | FILE.csv [--check OTHER.csv]]
            [--min DAYS] [--max DAYS] [--json | --csv]

Defaults to the APF demo, 0.5–30 days. CSV header: time,rv,sigma (d, m/s, m/s).
--json prints fitted candidates and cross-checks. --csv prints best-fit residuals.`);
    return;
  }
  if (positionals.length > 1 || (positionals.length && flags.demo !== undefined) ||
      (!positionals.length && flags.check !== undefined) || (flags.csv && flags.json)) {
    throw new Error('Incompatible arguments. See node cli.js --help.');
  }
  const settings = {};
  if (flags.min !== undefined) settings.minPeriod = Number(flags.min);
  if (flags.max !== undefined) settings.maxPeriod = Number(flags.max);
  const demo = !positionals.length;
  const source = demo ? (flags.demo ?? 'apf') : positionals[0];
  if (demo && !['apf', 'hires'].includes(source)) throw new Error('Select apf or hires.');
  const comparison = demo ? (source === 'apf' ? 'hires' : 'apf') : flags.check;
  const input = s => read(demo ? path.join(__dirname, 'data', s + '.csv') : s);
  const rows = input(source);
  const other = comparison === undefined ? null : input(comparison);
  const result = lab.analyze(rows, other, settings);
  const { best, check, peaks, checks, stats } = result;

  if (flags.csv) return process.stdout.write(lab.exportCSV(best, rows, other, check));
  if (flags.json) {
    console.log(JSON.stringify({ source, comparison, settings: result.settings, stats,
      bins: result.periods.length, best, check, peaks, checks }, null, 2));
    return;
  }
  console.log(`OrbitFold  /  ${source}  /  ${stats.count} velocities over ${stats.span.toFixed(2)} d`);
  console.table(peaks.map((m, i) => ({
    'P (d)': m.period.toFixed(7), 'K (m/s)': m.amplitude.toFixed(3),
    'GLS power': m.power.toFixed(5), 'RMS (m/s)': m.rms.toFixed(3),
    ...(other && { 'Check RMS (m/s)': checks[i].rms.toFixed(3) }),
  })));
  if (check) console.log(`Cross-check on ${comparison} (offset only). Constant RMS ${check.nullRms.toFixed(3)} m/s.`);
  console.log('Ranked on fit data only. GLS power is not a detection probability.');
}

try { run(); } catch (error) {
  console.error('orbitfold:', error.message);
  process.exitCode = 1;
}
