# One star, two telescopes, two periods

*Measuring the orbital period of 51 Pegasi b from starlight*

[Read the article (PDF)](https://egemenbaha.github.io/orbitfold/paper/OrbitFold.pdf) · [Open the lab](https://egemenbaha.github.io/orbitfold/) · [View the main LaTeX file](OrbitFold.tex)

This eight-page tutorial uses 27 published measurements of a star to test two possible orbital periods. All you need for the main text is some algebra and a calculator set to radians.

| Pages | What to try |
| --- | --- |
| 1–2 | Trace the shift of a spectral line and estimate a period from the first two visits. |
| 3–4 | Predict a velocity by hand and find out why a second peak appears in the periodogram. |
| 5–6 | Compare the folded curves and decide which candidate works better at a second telescope. |
| 7 | Optional mathematics. Derive and solve the two linear equations behind each trial fit. |
| 8 | Try three exercises in the browser, then check the solutions and references. |

## Build the PDF

[Download the repository](https://github.com/egemenbaha/orbitfold/archive/refs/heads/main.zip) or clone it. The four TeX files in this directory are sufficient to compile the article. From the repository root, run the following command using Tectonic.

```sh
tectonic paper/OrbitFold.tex
```

Alternatively, use XeLaTeX with the packages listed in [layout.tex](layout.tex). Run it twice from inside the paper directory.

```sh
cd paper
xelatex -halt-on-error OrbitFold.tex
xelatex -halt-on-error OrbitFold.tex
```

For Overleaf, upload the four TeX files together, choose `OrbitFold.tex` as the main document and select XeLaTeX.

## Reproduce the figures

Figure 1 is an explanatory drawing. Figures 2–5 use the same CSV measurements and fitted models as the browser and CLI. [diagrams.tex](diagrams.tex) defines the axes, symbols and spectral line schematic. [plots.tex](plots.tex) contains the generated coordinates. For legibility the periodogram keeps the strongest sampled power in each of 480 frequency intervals. The two highlighted frequencies are refined separately.

To regenerate the coordinates from the repository root, use Node.js 22 or later. No npm packages are required.

```sh
node verification/paper-data.js
git diff --exit-code -- paper/plots.tex
```

The check should produce no difference on an unchanged checkout. If you change the data or model, review the numerical examples and plot limits in the article before recompiling. The [independent Python calculation](../verification/check.py) checks both directions of the experiment.

## Observations

Morgan et al. (2026), [*An Outer Giant Planet or Brown Dwarf in the 51 Pegasi System?*](https://doi.org/10.3847/1538-3881/ae6cfa), The Astronomical Journal **172**, 60, Table 1. © 2026 The Authors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [observations](../data/) were split by instrument and converted to CSV. All model fits and plots were recomputed for this tutorial.
