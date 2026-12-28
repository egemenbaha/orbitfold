# OrbitFold

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/egemenbaha/orbitfold/blob/main/colab/02_OrbitFold.ipynb)

**Can a signal fitted to Lick observations predict the Keck measurements?**

Egemen Baha BARUTCU · Engineering Physics and Data Science · December 2026

[Notebook source](02_OrbitFold.ipynb) · [Validation record](validation.json)

## Reference result

Fourteen APF radial velocities yield a 4.230561-day period. At that period, the RMS residual on 13 HIRES observations is 3.978 m/s, compared with 38.912 m/s for a constant and 37.090 m/s for the short-period alias.

![OrbitFold results from an isolated CPU run](reference.png)

## What the checks establish

Only the velocity offset is fitted on the second instrument. Direct least squares and a synthetic sinusoid check the numerical search. The HIRES training fit has reduced chi-square 7.68, so its reported measurement uncertainties alone leave substantial scatter unexplained.

## Run in Colab

Open the notebook and select a standard CPU runtime with High-RAM off. Choose **Runtime → Run all**. The notebook includes its inputs and needs no other project or mounted Drive. Download `OrbitFold-validation.json` from the Files panel to retain a new record before disconnecting. Reading the reference figure and JSON requires no runtime.

## Run locally

From the extracted project directory, create a fresh Python environment. The packages in `requirements.txt` match the tested local CPU environment with Python 3.14.6.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python run.py
```

The Python script saves `OrbitFold-figure.png` and `OrbitFold-validation.json` in the working directory. Running it again replaces those two outputs. The reference files remain unchanged.

## Reproducibility

The file `validation.json` contains an isolated local CPU run and this project's section of the earlier combined Colab CPU run. It records versions, measured values and 4 cross-runtime comparisons. Tolerances measure numerical repeatability. They do not measure scientific uncertainty. Execution times include different plotting and import costs.

## Further investigation

Reverse the instruments and compare how the observing cadence affects the period aliases.

## Observations

**Credit.** Marvin Morgan et al. (2026), [*An Outer Giant Planet or Brown Dwarf in the 51 Pegasi System?*](https://doi.org/10.3847/1538-3881/ae6cfa), AJ 172, 60, Table 1. © 2026 The Authors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [OrbitFold revision 8e5c594](https://github.com/egemenbaha/orbitfold/tree/8e5c594a0849206a7475746e01d9825938c93edb/data) split the table by instrument, removed the instrument column, normalized minus signs and renamed the remaining columns. All 27 measurements are included.
