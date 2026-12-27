// Rebuild the README comparison with the same CSV inputs and fits as the CLI.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { analyze, measurements, parseCSV } = require('../analysis.js');

const read = name => parseCSV(fs.readFileSync(path.join(__dirname, '../data', name + '.csv'), 'utf8'));
const apf = read('apf');
const hires = read('hires');
const { peaks, checks } = analyze(apf, hires);

const bg = '#0c1016', ivory = '#f6f3eb', muted = '#a7b3c2';
const cyan = '#72d9ed', orange = '#ff9951', grid = '#28333f', rule = '#3e4c5c';
const panels = peaks.slice(0, 2).map((model, i) => ({
  model, check: checks[i],
  fit: measurements(model, apf),
  test: measurements(model, hires, checks[i]),
}));
const [best, second] = panels;
const num = x => +x.toFixed(2);
const rms = panel => panel.check.rms.toFixed(2);
const period = panel => panel.model.period.toFixed(5);

const svg = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="452" viewBox="0 0 1100 452" role="img" aria-labelledby="title description">',
  '<title id="title">51 Pegasi: testing the two strongest APF periods with HIRES</title>',
  `<desc id="description">Phase-folded velocities after subtracting instrument offsets. The ${period(best)} day fit gives a HIRES RMS of ${rms(best)} m/s, versus ${rms(second)} m/s for the ${period(second)} day runner-up. The HIRES data determine only their own zero point.</desc>`,
  `<rect width="1100" height="452" fill="${bg}"/>`,
  '<g font-family="system-ui,Arial,sans-serif">',
];

function text(x, y, label, size, color = muted, anchor = 'start', weight = 400) {
  svg.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${label}</text>`);
}
function line(x1, y1, x2, y2, stroke = grid, width = 1) {
  svg.push(`<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${stroke}" stroke-width="${width}"/>`);
}
function circle(x, y) {
  svg.push(`<circle cx="${num(x)}" cy="${num(y)}" r="4.8" fill="${ivory}" stroke="${bg}" stroke-width="1.5"/>`);
}
function diamond(x, y) {
  // A transparent center preserves overlapping APF observations.
  const shape = `M${num(x)} ${num(y - 6.5)}l6.5 6.5 -6.5 6.5 -6.5 -6.5Z`;
  svg.push(`<path d="${shape}" stroke="${bg}" stroke-width="4" fill="none"/>`);
  svg.push(`<path d="${shape}" stroke="${cyan}" stroke-width="2.4" fill="none"/>`);
}

text(31, 44, '51 Pegasi', 28, ivory, 'start', 650);
line(190, 22, 190, 48, rule);
text(211, 43, 'Which period predicts HIRES?', 21, ivory);
circle(654, 36);
text(668, 42, `APF (${apf.length})`, 17, ivory);
diamond(785, 36);
text(802, 42, `HIRES (${hires.length})`, 17, ivory);
line(927, 36, 956, 36, orange, 3.5);
text(966, 42, 'APF model', 17, ivory);
line(31, 69, 1069, 69, rule);

// Matched axes keep the two instruments and both trial periods comparable.
const width = 442, top = 130, bottom = 350;
const limit = 75;
const y = velocity => num(top + (bottom - top) * (1 - velocity / limit) / 2);
svg.push('<g transform="translate(24 240) rotate(-90)">');
text(0, 0, 'Relative RV (m/s)', 16, muted, 'middle');
svg.push('</g>');

function panel({ model, check, fit, test }, index) {
  const left = index === 0 ? 82 : 620;
  const right = left + width;
  const x = phase => num(left + width * phase);
  text(left, 109, `${model.period.toFixed(5)} d`, 24, ivory, 'start', 650);
  text(left + 138, 108, index === 0 ? 'Best fit' : 'Runner-up', 16);
  text(right - 115, 108, 'HIRES RMS', 15, muted, 'end', 500);
  text(right, 109, `${check.rms.toFixed(2)} m/s`, 20, cyan, 'end', 650);

  for (const phase of [0, 0.25, 0.5, 0.75, 1]) {
    line(x(phase), top, x(phase), bottom);
    text(x(phase), 373, phase, 15, muted, 'middle');
  }
  for (const velocity of [-60, -30, 0, 30, 60]) {
    line(left, y(velocity), right, y(velocity), velocity === 0 ? rule : grid);
    text(left - 13, y(velocity) + 5, String(velocity).replace('-', '−'), 15, muted, 'end');
  }
  text(x(0.5), 397, 'Orbital phase', 16, muted, 'middle');

  const curve = Array.from({ length: 161 }, (_, j) => {
    const phase = j / 160;
    const velocity = model.amplitude * Math.cos(2 * Math.PI * phase);
    return `${x(phase)} ${y(velocity)}`;
  });
  svg.push(`<path d="M${curve.join('L')}" fill="none" stroke="${orange}" stroke-width="3.3" stroke-linecap="round"/>`);
  for (const { phase, centered } of fit) circle(x(phase), y(centered));
  for (const { phase, centered } of test) diamond(x(phase), y(centered));
}

panels.forEach(panel);
line(31, 412, 1069, 412, rule);
const reduction = Math.round(100 * (1 - best.check.rms / best.check.nullRms));
text(550, 439, `Only the HIRES offset is refit. The ${best.model.period.toFixed(2)} d model cuts HIRES RMS by ${reduction}% relative to a constant velocity.`, 17, ivory, 'middle');
svg.push('</g>', '</svg>');
fs.writeFileSync(path.join(__dirname, '../docs/comparison.svg'), svg.join('\n') + '\n');
