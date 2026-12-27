'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const lab = window.OrbitLab;
  const datasets = {
    apf: { name: 'APF', rows: lab.parseCSV(OrbitData.apf) },
    hires: { name: 'HIRES', rows: lab.parseCSV(OrbitData.hires) },
  };
  let active, rank, residuals = false;

  function message(id, text = '') {
    $(id).textContent = text;
    $(id).hidden = !text;
  }

  function draw() {
    const { result, fit, other } = active;
    const model = result.peaks[rank];
    const series = [{ name: fit.name, rows: lab.measurements(model, fit.rows) }];
    if (other && $('showCheck').checked) {
      series.push({ name: other.name, test:true,
        rows: lab.measurements(model, other.rows, result.checks[rank]) });
    }
    OrbitCharts.velocity($('velocity'), model, series, residuals);
    OrbitCharts.spectrum($('power'), result, rank, select);
  }

  function select(index) {
    rank = index;
    const { result, fit, other } = active;
    const model = result.peaks[rank], check = result.checks[rank];
    const dof = fit.rows.length - 4;
    const period = model.period < .001 ? model.period.toPrecision(5) : model.period.toFixed(5);
    $('period').textContent = period;
    $('amp').textContent = model.amplitude.toFixed(2);
    $('rms').textContent = model.rms.toFixed(2);
    $('checkLabel').textContent = other ? other.name + ' check RMS' : 'GLS power';
    $('check').textContent = check ? check.rms.toFixed(2) : model.power.toFixed(4);
    $('checkUnit').hidden = !other;
    $('insightTitle').textContent = check ? 'Cross-check · ' + other.name : 'Single instrument';
    if (check) {
      const percent = 100 * (1 - check.rms / check.nullRms);
      $('insightText').textContent = 'RMS is ' + Math.abs(percent).toFixed(1) + '% ' +
        (percent >= 0 ? 'lower' : 'higher') + ' than the constant baseline (' +
        check.nullRms.toFixed(2) + ' m/s). Only the velocity offset was refitted.';
    } else {
      $('insightText').textContent = 'This fit uses ' + result.stats.count +
        ' observations. Import a second series to check the model on a different instrument.';
    }
    const edge = model.period === result.settings.minPeriod || model.period === result.settings.maxPeriod;
    if (edge) $('insightText').textContent += ' This peak is on the search boundary. Try a wider range.';
    $('diagnostic').textContent = 'Selected model · ' + fit.name + ' offset ' +
      model.offset.toFixed(2) + ' m/s, maximum at day ' + model.epoch.toFixed(5) +
      ', nominal reduced χ² = ' + (model.chi2 / dof).toFixed(2) + ' (' + dof + ' degrees of freedom).' +
      (check ? ' ' + other.name + ' offset ' + check.offset.toFixed(2) + ' m/s.' : '');
    Array.from($('ranking').children).forEach((b, i) => b.setAttribute('aria-pressed', i === rank));
    $('status').textContent = 'Rank ' + (index + 1) + ' selected. Period ' + period + ' days. ' +
      $('insightText').textContent;
    draw();
  }

  function apply(key, sample) {
    const custom = key === 'custom';
    const fit = custom ? sample.fit : datasets[key];
    const other = custom ? sample.other : datasets[key === 'apf' ? 'hires' : 'apf'];
    const result = lab.analyze(fit.rows, other?.rows, {
      minPeriod: $('min').valueAsNumber, maxPeriod: $('max').valueAsNumber,
    });
    active = { key, fit, other, result, sample };
    message('error');
    $('type').textContent = custom ? 'Local observations' : 'Exoplanet system';
    $('name').textContent = custom ? sample.filename : '51 Pegasi';
    $('name').title = $('name').textContent;
    $('subtitle').textContent = custom ? result.stats.count + ' velocities over ' +
      result.stats.span.toFixed(2) + ' days' : 'Can one telescope predict what another sees?';
    $('attribution').hidden = custom;
    $('sky').hidden = custom;
    $('legendFit').textContent = fit.name + ' · fit';
    $('compare').hidden = !other;
    $('showCheck').checked = true;
    $('legendCheck').textContent = other ? other.name + ' · check' : '';
    $('count').textContent = result.stats.count + ' RVs';
    $('resolution').textContent = result.periods.length.toLocaleString('en-US') + ' trials · ' +
      result.stats.span.toFixed(1) + ' d baseline';
    $('otherRms').textContent = other ? 'Check RMS' : 'Fit RMS';
    $('ranking').replaceChildren();
    result.peaks.forEach((m, i) => {
      const b = document.createElement('button');
      b.className = 'candidate';
      b.title = 'Inspect rank ' + (i + 1) + ' · RMS in m/s';
      for (const value of ['0' + (i + 1), Number(m.period.toPrecision(6)), m.power.toFixed(4),
        (result.checks[i] || m).rms.toFixed(2)]) {
        const span = document.createElement('span');
        span.textContent = value;
        b.appendChild(span);
      }
      b.onclick = () => select(i);
      $('ranking').appendChild(b);
    });
    select(0);
  }

  function search() {
    try { apply($('source').value, uploaded); }
    catch (e) {
      $('source').value = active.key;
      message('error', e.message + ' The previous results are still displayed.');
    }
  }

  function view(showResiduals) {
    residuals = showResiduals;
    $('phase').setAttribute('aria-pressed', !residuals);
    $('residuals').setAttribute('aria-pressed', residuals);
    $('legendModel').hidden = residuals;
    $('plotNote').textContent = residuals
      ? 'Observed minus predicted velocity. Error bars show the reported ±1σ.'
      : 'Offsets removed · Phase 0 marks maximum velocity · Bars show ±1σ.';
    draw();
  }

  async function load(file) {
    if (file.size > 1024 * 1024) throw new RangeError('File exceeds 1 MiB.');
    return lab.parseCSV(await file.text());
  }
  let uploaded;
  $('method').onclick = () => $('guide').showModal();
  $('import').onclick = () => {
    message('fileError');
    $('files').reset();
    $('upload').showModal();
  };
  $('files').onsubmit = async e => {
    e.preventDefault();
    const file = $('train').files[0], checkFile = $('test').files[0];
    try {
      const sample = {
        filename: file.name,
        fit: { name: 'Local', rows: await load(file) },
        other: checkFile ? { name: 'Second', rows: await load(checkFile) } : null,
      };
      apply('custom', sample);
      uploaded = sample;
      if (!$('source').querySelector('[value="custom"]')) {
        $('source').add(new Option('Imported CSV', 'custom'));
      }
      $('source').value = 'custom';
      $('upload').close();
    } catch (error) { message('fileError', error.message); }
  };
  $('export').onclick = () => {
    const { result, fit, other, key } = active;
    const csv = lab.exportCSV(result.peaks[rank], fit.rows, other?.rows, result.checks[rank]);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type:'text/csv;charset=utf-8' }));
    link.download = 'orbitfold-' + key + '-rank-' + (rank + 1) + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  };
  $('source').onchange = search;
  $('settings').onsubmit = e => { e.preventDefault(); search(); };
  $('phase').onclick = () => view(false);
  $('residuals').onclick = () => view(true);
  $('showCheck').onchange = draw;
  $('settings').reset();
  apply('apf');
  view(false);
  new ResizeObserver(draw).observe($('velocity'));
})();
