'use strict';

window.OrbitCharts = (() => {
  const amber = '#ff9951', blue = '#72d9ed', ice = '#f3f5f8';
  const ticks = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n)).join('');
  const text = (x, y, value, anchor = 'middle', cls = '') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}">${value}</text>`;
  const line = (x, y, u, v, color = '#252c36') =>
    `<path d="M${x},${y}L${u},${v}" stroke="${color}" fill="none"/>`;
  const compact = n => Number(n.toPrecision(5)).toString();
  const start = (w, h, label) =>
    `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-label="${label}">`;

  function tooltip(el, describe) {
    const tip = document.createElement('div');
    tip.className = 'tip';
    tip.hidden = true;
    el.append(tip);
    el.onpointermove = event => {
      const rect = el.getBoundingClientRect();
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      const message = describe(x, y);
      tip.hidden = !message;
      if (!message) return;
      tip.textContent = message;
      tip.style.left = Math.max(0, Math.min(rect.width - tip.offsetWidth, x + 12)) + 'px';
      tip.style.top = Math.max(0, y - tip.offsetHeight - 10) + 'px';
    };
    el.onpointerleave = () => { tip.hidden = true; };
  }

  function velocity(el, model, series, residuals) {
    const w = el.clientWidth, h = w > 500 ? 273 : 251;
    const left = 57, right = w - 14, top = 14, bottom = h - 48;
    const points = series.flatMap(({ rows, name, test }) => rows.map(r => ({
      ...r, name, test, value: residuals ? r.residual : r.centered,
    })));
    const lo = Math.min(...points.map(p => p.time));
    const hi = Math.max(...points.map(p => p.time));
    const span = hi - lo;
    const magnitude = Math.max(residuals ? 0 : model.amplitude,
      ...points.map(p => Math.abs(p.value) + p.sigma));
    const step = 10 ** Math.floor(Math.log10(magnitude / 2));
    const extent = 2 * step * [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12]
      .find(s => 2 * s * step >= magnitude * 1.035);
    const x = f => left + f * (right - left);
    const y = v => (top + bottom) / 2 - v / extent * (bottom - top) / 2;
    const ylabel = residuals ? 'Residual (m/s)' : 'Relative RV (m/s)';
    let svg = start(w, h, ylabel);
    svg += ticks(4, t => {
      const v = (1 - 2 * t) * extent;
      return line(left, y(v), right, y(v), t === .5 ? '#485566' : undefined) +
        text(left - 9, y(v) + 4, compact(v), 'end');
    });
    const divisions = residuals && w < 315 ? 2 : w < 470 ? 4 : 8;
    svg += ticks(divisions, t => line(x(t), top, x(t), bottom) +
      text(x(t), bottom + 19, residuals ? Number((t * span).toPrecision(w < 470 ? 4 : 5)) : Number(t.toFixed(3))));
    svg += text((left + right) / 2, h - 3,
      residuals ? 'Days since first visible observation' : 'Orbital phase', 'middle', 'axis');
    svg += `<g transform="translate(12,${(top + bottom) / 2}) rotate(-90)">${text(0,0,ylabel,'middle','axis')}</g>`;
    if (!residuals) {
      const curve = ticks(300, f => (f ? 'L' : 'M') + x(f).toFixed(2) + ',' +
        y(model.amplitude * Math.cos(2 * Math.PI * f)).toFixed(2));
      svg += `<path d="${curve}" stroke="${amber}" stroke-width="2.35" fill="none"/>`;
    }
    for (const p of points) {
      p.x = x(residuals ? (p.time - lo) / span : p.phase);
      p.y = y(p.value);
      const color = p.test ? blue : ice;
      const a = y(p.value - p.sigma), b = y(p.value + p.sigma);
      svg += line(p.x, a, p.x, b, color) + line(p.x-3,a,p.x+3,a,color) + line(p.x-3,b,p.x+3,b,color);
      svg += p.test
        ? `<path d="M${p.x},${p.y-5}l5,5 -5,5 -5,-5Z" fill="#10141b" stroke="${blue}" stroke-width="1.8"/>`
        : `<circle cx="${p.x}" cy="${p.y}" r="4.3" stroke="#10141b" stroke-width="1.25" fill="${ice}"/>`;
    }
    el.innerHTML = svg + '</svg>';
    tooltip(el, (mx, my) => {
      let closest, dist = 14;
      for (const p of points) {
        const d = Math.hypot(p.x - mx, p.y - my);
        if (d < dist) { closest = p; dist = d; }
      }
      const p = closest;
      return p && [p.name + ' · ' + p.time + ' d', 'Phase    ' + p.phase.toFixed(4),
        'RV       ' + p.rv.toFixed(2) + ' m/s', 'Error   ±' + p.sigma.toFixed(2) + ' m/s',
        'Residual ' + p.residual.toFixed(2) + ' m/s'].join('\n');
    });
  }

  function spectrum(el, result, selected, choose) {
    const { periods, powers, peaks } = result;
    const w = el.clientWidth, h = 220, left = 55, right = w - 23, top = 50, bottom = h - 46;
    const low = Math.log(periods[0]);
    const span = Math.log(periods.at(-1)) - low;
    const x = p => left + (Math.log(p) - low) / span * (right - left);
    const y = q => bottom - (bottom - top) * q;
    let svg = start(w, h, 'Period candidates and Lomb–Scargle power');
    svg += ticks(4, t => line(left, y(t), right, y(t)) + text(left - 8, y(t)+4, t, 'end'));
    svg += `<g transform="translate(11,${(top+bottom)/2}) rotate(-90)">${text(0,0,'Power','middle','axis')}</g>`;
    svg += text((left + right) / 2,h-3,'Period (days, log scale)','middle','axis');
    const marks = [periods[0]];
    for (let k = Math.floor(low / Math.LN10); k <= Math.ceil((low + span) / Math.LN10); k++) {
      for (const m of [1, 2, 5]) {
        const p = m * 10 ** k;
        if (x(p) > x(marks.at(-1)) + 53 && x(p) < right - 53) marks.push(p);
      }
    }
    marks.push(periods.at(-1));
    for (const p of marks) svg += line(x(p), top, x(p), bottom) + text(x(p),bottom+18,compact(p));

    // Preserve narrow maxima even when thousands of frequencies share a pixel.
    const bins = new Map();
    periods.forEach((p,i) => {
      const col = Math.round(x(p));
      if (!bins.has(col) || powers[i] > powers[bins.get(col)]) bins.set(col, i);
    });
    const path = [...bins].map(([col,i]) => 'L' + col + ',' + y(powers[i]).toFixed(2)).join('');
    svg += `<path d="M${left},${bottom}${path}L${right},${bottom}" fill="#243548" stroke="#7b96b5" stroke-width="1.1"/>`;

    // Spread crowded labels on a rail, with a leader to the actual refined peak.
    const labels = peaks.map((m,i) => ({ i, x: x(m.period), y:y(m.power) })).sort((a,b) => a.x-b.x);
    let next = left;
    for (const p of labels) { p.label = Math.max(next, p.x); next = p.label + 30; }
    next = right;
    for (const p of labels.reverse()) { p.label = Math.min(next, p.label); next = p.label - 30; }
    for (const p of labels) {
      const active = selected === p.i, color = active ? amber : '#879bb3';
      svg += `<g class="peak" data-rank="${p.i}" role="button" aria-label="Period rank ${p.i+1}" tabindex="0" aria-pressed="${active}">`;
      svg += line(p.label, 32, p.x, p.y, color);
      svg += `<circle cx="${p.x}" cy="${p.y}" r="3" fill="${color}"/><circle cx="${p.label}" cy="21" r="11.5" stroke="${color}" fill="${active ? amber : '#1c2633'}"/>`;
      svg += text(p.label,25,p.i+1) + '</g>';
    }
    el.innerHTML = svg + '</svg>';
    for (const g of el.querySelectorAll('.peak')) {
      const i = Number(g.dataset.rank);
      g.onclick = () => choose(i);
      g.onkeydown = e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          choose(i);
          el.querySelector('[data-rank="' + i + '"]').focus({ preventScroll: true });
        }
      };
    }
    tooltip(el, (mx, my) => {
      if (my < top || my > bottom || mx < left || mx > right) return;
      const i = bins.get(Math.round(mx));
      if (i !== undefined) return 'Grid peak  ' + compact(periods[i]) + ' d\nPower      ' + powers[i].toFixed(4);
    });
  }

  return { velocity, spectrum };
})();
