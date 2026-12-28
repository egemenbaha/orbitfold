# OrbitFold

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/egemenbaha/orbitfold/blob/main/colab/02_OrbitFold.ipynb)  
Fit the two candidate periods and test them against the second telescope. [Notebook and validation](colab/)

**Can one telescope predict what another sees?** OrbitFold takes 14 radial velocities of 51 Pegasi from Lick Observatory, searches for an orbital period, then checks the result against 13 measurements from Keck.

[**Open the interactive lab →**](https://egemenbaha.github.io/orbitfold/) · [Observations](data/) · [Numerical verification](verification/check.py) · [Test runs](https://github.com/egemenbaha/orbitfold/actions/workflows/verify.yml)

**New to radial velocity?** Read [*One star, two telescopes, two periods* (PDF, 8 pages)](https://egemenbaha.github.io/orbitfold/paper/OrbitFold.pdf) · [LaTeX source and build instructions](paper/). Work through one observation by hand on page 3, then compare the two candidate periods on page 5.

![Two phase folds of 51 Pegasi. The 4.23056-day signal predicts the Keck velocities far better than the 0.80689-day alternative.](docs/comparison.svg)

Both candidates remove more than 90% of the weighted squared error on the APF data. The 4.23-day signal also tracks the HIRES observations closely. The orange curve was fitted exclusively to the white points. The blue diamonds get their own velocity offset, with the period, phase and amplitude fixed. Try **rank 2** in the lab, then switch to **Residuals**.

## Results

The default search spans 0.5–30 days. Reversing the instruments tests whether the recovered period depends on the choice of training sample.

| Fit → check | Period (days) | Semi-amplitude (m/s) | Fit RMS (m/s) | Check RMS (m/s) | Constant check RMS (m/s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| APF → HIRES | 4.230561 | 55.113 | 2.405 | **3.978** | 38.912 |
| HIRES → APF | 4.230850 | 56.015 | 2.840 | **2.807** | 38.358 |

[Morgan et al. (2026), Table 2](https://doi.org/10.3847/1538-3881/ae6cfa) report 4.2307916 days from a much larger analysis. Our APF result differs by about 20 seconds. Their analysis includes these observations, so the literature comparison reuses data. Displayed digits make the computation reproducible and do not establish measurement precision.

## Run locally

Open `index.html` in a browser, even offline. The lab has no build step, external fonts, analytics or data service. Imported files are processed in memory.

For the command line, use Node.js 22 or newer. No npm installation is required.

```sh
git clone https://github.com/egemenbaha/orbitfold.git
cd orbitfold
node cli.js
node cli.js --demo hires --json
node cli.js data/apf.csv --check data/hires.csv --min 0.5 --max 30 --csv > residuals.csv
node --test
```

Bring a plain CSV with the exact header `time,rv,sigma`. Use a consistent time system in days and velocities and positive standard uncertainties in m/s. See [the APF example](data/apf.csv). Supply one spectrograph per file and disjoint data for the optional check. The browser exports the selected candidate, while the CLI exports the highest ranked one.

## How the search works

For a circular orbit the line-of-sight velocity has the form

$$
v(t) = \gamma + a\cos(2\pi f(t-t_0)) + b\sin(2\pi f(t-t_0)), \qquad K=\sqrt{a^2+b^2}.
$$

1. **Fit at fixed frequency.** Use weights $w_i=1/\sigma_i^2$ and set $t_0$ to the first observation time. Center the velocities and both trigonometric columns by their weighted means. Solving the resulting two-by-two system leaves the intercept free at every frequency. Skip singular designs.
2. **Rank the peaks.** Evaluate $1-\chi^2(f)/\chi^2_{\rm constant}$ on a uniform frequency grid with spacing at most $1/(8T)$ for baseline $T$. Refine up to 32 high sampled maxima by bounded golden-section search. Keep at most five peaks separated by at least $1/T$ in frequency. This is a finite search and may miss peaks.
3. **Fold and compare.** Use phase zero at maximum modeled velocity. Subtract the instrument offset for display. On the other instrument refit only one weighted intercept, as for the constant baseline. Compare unweighted RMS in m/s. The check series cannot change the ranking.
4. **Inspect misfit.** The HIRES-only fit has nominal reduced χ² ≈ 7.68 for nine degrees of freedom. Its reported errors do not explain all the scatter. The model omits stellar jitter, eccentricity, additional companions and long-term trends.

This is a recovery experiment on a known system. A high periodogram peak alone cannot establish a planet or its false-alarm probability. Daily sampling aliases, correlated noise and searches over many frequencies matter. The [generalized Lomb–Scargle method](https://doi.org/10.1051/0004-6361:200811296) motivates the weighted floating-mean fit.

## Verify the numbers independently

The [Python check](verification/check.py) builds a full three-column design matrix and solves it with NumPy on a separate 50,001-frequency grid. SciPy refines the optimum. The script compares both directions against the Node CLI, including the fitted epoch, zero points and errors, and exits nonzero on disagreement.

```sh
python3.13 -m venv .venv
.venv/bin/python -m pip install -r verification/requirements.txt
.venv/bin/python verification/check.py
node verification/embed.js
node verification/figure.js
node verification/paper-data.js
git diff --exit-code -- data/demo.js docs/comparison.svg paper/plots.tex
```

The [engine](engine.js) is shared by the browser and CLI. [Tests](test/) cover uneven sampling, known analytic solutions, singular cadences, error weighting, numerical limits and a deliberately misleading second dataset.

## Data credit

Marvin Morgan et al. (2026), [*An Outer Giant Planet or Brown Dwarf in the 51 Pegasi System?*](https://doi.org/10.3847/1538-3881/ae6cfa), The Astronomical Journal **172**, 60, Table 1. © 2026 The Authors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The 27 measurements were split by instrument and reformatted as CSV. See [data provenance](data/README.md).
