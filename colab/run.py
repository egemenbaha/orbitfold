"""Run the default OrbitFold study in a fresh Python process.

Data from Morgan et al. (2026), AJ 172, 60, Table 1, © 2026 The Authors.
https://doi.org/10.3847/1538-3881/ae6cfa
Licensed under CC BY 4.0, https://creativecommons.org/licenses/by/4.0/
OrbitFold split the table by instrument, removed the instrument column,
normalized minus signs and renamed the remaining columns.
"""

import matplotlib
matplotlib.use('Agg')

# **Compute budget** · Select standard CPU and keep High-RAM off before connecting. The check below stops work if it detects an accelerator. It cannot control billing. No Drive mount or network download is needed.

import os, platform, sys, json, time, importlib.metadata as meta
from pathlib import Path
from datetime import datetime, timezone

ALLOW_CUDA = False  # This notebook is CPU-only.
_EPDS_ACTIVE = False
_EPDS_TPU = any(os.getenv(k) for k in ('COLAB_TPU_ADDR', 'TPU_NAME', 'TPU_WORKER_ID', 'TPU_ACCELERATOR_TYPE')) or any(Path('/dev').glob('accel[0-9]*')) or Path('/dev/vfio/0').exists()
_EPDS_GPU = (os.getenv('COLAB_GPU', '0').strip().lower() not in ('', '0', 'false', 'none')
             or Path('/dev/nvidia0').exists() or Path('/proc/driver/nvidia/gpus').exists())
if not __debug__:
    raise RuntimeError('Restart Python without -O so validation checks remain active.')
if _EPDS_TPU or _EPDS_GPU:
    raise RuntimeError('Disconnect this accelerator runtime and choose standard CPU before running.')
_EPDS_ACTIVE = True
_EPDS_RESULTS = {}
_EPDS_ENV = dict(python=platform.python_version(), machine=platform.machine(),
                 runtime='Colab' if 'google.colab' in sys.modules or 'COLAB_RELEASE_TAG' in os.environ else 'local',
                 started_utc=datetime.now(timezone.utc).isoformat(),
                 versions={p:meta.version(p) for p in ('numpy','scipy','matplotlib')})
print('EPDS  |  Standard CPU checks' if not ALLOW_CUDA else 'EPDS  |  CUDA enabled for the large oscillator run')
print(_EPDS_ENV)

def _epds_check(name):
    if not _EPDS_ACTIVE or name != _current:
        raise RuntimeError('Run the setup cell and the relevant project in order.')

def _epds_record(name, results, steps, digest):
    _epds_check(name)
    if _done != list(range(steps)) or not isinstance(results,dict) or not results:
        raise RuntimeError('Incomplete run. Use Run all from the start.')
    item = dict(checks='PASS', elapsed_s=round(time.perf_counter()-_start,5),
                source_sha256_at_build=digest, metrics=results)
    _EPDS_RESULTS[name] = json.loads(json.dumps(item, allow_nan=False))
    print(f"{name}  ·  PASS  ·  {item['elapsed_s']:.3f} s")

# 1 · The observations

_current = 'OrbitFold'
_done, RESULTS, _start = [], None, time.perf_counter()
_epds_check('OrbitFold')
from io import StringIO
from time import perf_counter
from hashlib import sha256
import json
import numpy as np
from scipy.optimize import minimize_scalar
import matplotlib.pyplot as plt

TAU = 2 * np.pi
_done.append(0)

_epds_check('OrbitFold')
RAW = {
    "APF": """time,rv,sigma
2459966.60283,-51.91,3.10
2459968.59859,54.66,4.32
2459971.59723,-10.33,3.96
2459976.60235,46.57,3.03
2460128.99502,49.53,3.97
2460131.95315,-37.07,2.90
2460133.98319,48.30,3.68
2460135.99968,-53.43,3.77
2460214.75186,27.25,3.48
2460233.72405,-23.32,3.55
2460238.67556,30.85,3.34
2460252.65951,31.93,3.12
2460563.82532,-17.29,3.10
2460827.97072,36.23,2.19
""",
    "HIRES": """time,rv,sigma
2459004.12133,46.68,1.07
2459047.04229,14.49,1.25
2459072.85525,-19.29,1.21
2459155.85953,38.00,1.24
2459382.11558,-45.60,1.16
2459398.07252,22.98,1.08
2459417.91345,21.22,1.27
2459418.04586,36.58,1.42
2459418.05205,36.19,1.08
2459592.69364,27.93,1.21
2459947.68791,42.06,1.17
2459953.69176,-68.28,1.27
2460148.14054,-56.98,1.23
""",
}
DIGESTS = {
    "APF": "7a91220579bc5709c79c7045c150b1bc192362651044936047b0fcc13b40faf2",
    "HIRES": "4703b199579fd5f60ca94e5ab49af1e83271bf7075c822fce8cf23b5f7119e61",
}

def load_obs(name):
    raw = RAW[name]
    if sha256(raw.encode()).hexdigest() != DIGESTS[name]:
        raise ValueError(f"{name} CSV no longer matches the reference revision")
    arr = np.loadtxt(StringIO(raw), delimiter=",", skiprows=1, dtype=np.float64)
    t, v, s = arr.T
    assert np.isfinite(arr).all() and (s > 0).all() and (np.diff(t) > 0).all()
    print(f"{name:5s}  {len(t):2d} measurements spanning {np.ptp(t):.1f} days")
    return t, v, s

APF, HIRES = map(load_obs, ("APF", "HIRES"))
assert len(APF[0]) == 14 and len(HIRES[0]) == 13
assert np.intersect1d(APF[0], HIRES[0]).size == 0
_done.append(1)

# 2 · Fit the period using one instrument

_epds_check('OrbitFold')
def grid_power(obs, frequencies, batch=2048):
    t, v, s = obs
    dt = t - np.median(t)
    w = s**-2
    y = v - np.average(v, weights=w)
    null = np.sum(w * y**2)
    if null <= 0:
        raise ValueError("Constant velocities have no identifiable period.")
    scores = np.full(frequencies.size, -np.inf)
    for start in range(0, frequencies.size, batch):
        sl = slice(start, start + batch)
        theta = TAU * frequencies[sl, None] * dt
        C, S = np.cos(theta), np.sin(theta)
        C -= (C * w).sum(axis=1, keepdims=True) / w.sum()
        S -= (S * w).sum(axis=1, keepdims=True) / w.sum()
        cc, cs, ss = [(u * v1 * w).sum(axis=1) for u, v1 in ((C, C), (C, S), (S, S))]
        cy, sy = [(u * (y*w)).sum(axis=1) for u in (C, S)]
        det = cc * ss - cs**2
        ok = det > 1e-12 * (cc + ss)**2
        gain = ss*cy**2 - 2*cs*cy*sy + cc*sy**2
        np.divide(gain, null * det, where=ok, out=scores[sl])
    return scores

def direct(obs, f):
    t, v, s = obs
    angle = TAU * f * (t - np.median(t))
    X = np.column_stack((np.ones_like(t), np.cos(angle), np.sin(angle)))
    coef, _, rank, _ = np.linalg.lstsq(X / s[:, None], v / s, rcond=None)
    if rank != 3:
        raise ValueError("This cadence does not identify all three coefficients.")
    residual = v - X @ coef
    return float(np.sum((residual/s)**2)), coef, residual

def rms(x):
    return float(np.sqrt(np.mean(x*x)))

def fit(obs, f):
    chi2, (gamma, a, b), residual = direct(obs, f)
    null = np.sum(((obs[1] - np.average(obs[1], weights=obs[2]**-2)) / obs[2])**2)
    return dict(period_d=float(1/f), K_ms=float(np.hypot(a,b)), power=float(1-chi2/null),
                train_rms_ms=rms(residual), chi2=chi2, gamma_ms=float(gamma), a=float(a),
                b=float(b), t0_d=float(np.median(obs[0])))
_done.append(2)

_epds_check('OrbitFold')
def search(obs, n_grid=50_001):
    grid = np.linspace(1/30, 2, n_grid)
    power = grid_power(obs, grid)
    idx = np.flatnonzero((power[1:-1] >= power[:-2]) & (power[1:-1] > power[2:])) + 1
    if power.argmax() in (0, n_grid-1):
        raise ValueError("The peak lies on a search boundary. Reconsider the range.")
    step = grid[1] - grid[0]
    refined = []
    for i in idx[np.argsort(power[idx])[::-1][:32]]:
        # Refine in units of one grid step to avoid loss of precision.
        opt = minimize_scalar(lambda x: direct(obs, grid[i] + x*step)[0],
                              method="bounded", bounds=(-1, 1), options={"xatol": 1e-10})
        if not opt.success:
            raise RuntimeError(opt.message)
        refined.append(fit(obs, grid[i] + opt.x*step))
    peaks = []
    for candidate in sorted(refined, key=lambda row: row["chi2"]):
        if all(abs(1/candidate["period_d"] - 1/p["period_d"]) >= 1/np.ptp(obs[0]) for p in peaks):
            peaks.append(candidate)
        if len(peaks) == 2:
            break
    assert len(peaks) == 2
    return peaks

start_search = perf_counter()
apf_best, apf_second = search(APF)
hires_best, _ = search(HIRES)
seconds = perf_counter() - start_search
print(f"Two 50,001-frequency searches and refinements took {seconds:.3f} s on this runtime.")
for label, row in [("APF 1", apf_best), ("APF 2", apf_second), ("HIRES 1", hires_best)]:
    print(f"{label:8s}  {row['period_d']:.7f} days    power {row['power']:.4f}")
_done.append(3)

# 3 · Test the frozen waveform

_epds_check('OrbitFold')
def transfer(model, test):
    t, v, s = test
    angle = TAU * (1/model["period_d"]) * (t - model["t0_d"])
    difference = v - model["a"]*np.cos(angle) - model["b"]*np.sin(angle)
    offset = np.average(difference, weights=s**-2)
    return dict(test_offset_ms=float(offset), test_rms_ms=rms(difference-offset),
                null_rms_ms=rms(v-np.average(v, weights=s**-2)))

trials = {"APF → HIRES": (apf_best, HIRES),
          "APF #2 → HIRES": (apf_second, HIRES),
          "HIRES → APF": (hires_best, APF)}
scores = {name: {**model, **transfer(model, test)} for name, (model, test) in trials.items()}
print("All velocities and RMS values in m/s")
print(f"{'Fit → test':16s} {'P (days)':>10s} {'K':>8s} {'Fit RMS':>10s} {'Test RMS':>10s} {'Null RMS':>10s}")
for name, row in scores.items():
    print(f"{name:16s} {row['period_d']:10.6f} {row['K_ms']:8.3f} {row['train_rms_ms']:10.3f}"
          f" {row['test_rms_ms']:10.3f} {row['null_rms_ms']:10.3f}")
_done.append(4)

_epds_check('OrbitFold')
def phase(model, t):
    lag = np.arctan2(model["b"], model["a"]) / TAU
    return ((t-model["t0_d"])/model["period_d"] - lag) % 1

fig, axes = plt.subplots(1, 2, sharey=True, figsize=(10.6, 4.6), layout="constrained")
phi = np.linspace(0, 1, 500)
for ax, name in zip(axes, ["APF → HIRES", "APF #2 → HIRES"]):
    row = scores[name]
    ax.plot(phi, row["K_ms"]*np.cos(TAU*phi), color="#203D55", lw=1.6, label="APF fit")
    for obs, field, color, marker, label in [
        (APF, "gamma_ms", "#126590", "o", "APF"),
        (HIRES, "test_offset_ms", "#B44515", "D", "HIRES")]:
        t, v, s = obs
        ax.errorbar(phase(row,t), v-row[field], yerr=s, fmt=marker, ms=5, capsize=2,
                    markeredgewidth=0.8, color=color, label=label)
    ax.set(title=f"{row['period_d']:.5f} d  ·  HIRES RMS {row['test_rms_ms']:.2f} m/s",
           xlabel="Phase from velocity maximum (cycles)", xlim=(-.035,1.035), ylim=(-90,92))
    ax.set_xticks(np.arange(0,1.01,.25))
    ax.grid(axis="y", alpha=.2)
    ax.spines[["top", "right"]].set_visible(False)
axes[0].set_ylabel("Relative velocity after offset removal (m/s)")
axes[0].legend(loc="upper center", ncol=3, frameon=False, fontsize=9)
plt.savefig('OrbitFold-figure.png', dpi=160, bbox_inches='tight')
plt.close('all')
plt.close(fig)
_done.append(5)

# 4 · Try to falsify the result

_epds_check('OrbitFold')
checks = np.linspace(1/30, 2, 97)
errors = []
for obs in (APF, HIRES):
    direct_power = np.array([fit(obs, f)["power"] for f in checks])
    errors.append(float(np.max(np.abs(grid_power(obs, checks)-direct_power))))
assert max(errors) < 1e-9
coarse, _ = search(APF, 25_001)
grid_shift_d = abs(apf_best["period_d"]-coarse["period_d"])
assert grid_shift_d < 1e-8

# An exact sinusoid on the APF cadence with a known offset and amplitude.
t, _, s = APF
theta = TAU*(1/3.72)*(t-np.median(t))
mock = (t, 7 + 4*np.cos(theta) - 3*np.sin(theta), s)
recovered, _ = search(mock, 25_001)
np.testing.assert_allclose([recovered["period_d"], recovered["K_ms"], recovered["gamma_ms"]],
                           [3.72, 5, 7], rtol=0, atol=1e-6)

# Values from node cli.js --demo apf --json and the analogous HIRES run.
reference = {
    "APF → HIRES":      (4.23056090996, 55.112803, 2.404601, 3.978283, 38.911549),
    "APF #2 → HIRES":   (0.80689336426, 49.347764, 12.209351, 37.089958, 38.911549),
    "HIRES → APF":      (4.23085012952, 56.015178, 2.839578, 2.806502, 38.357731),
}
fields = ("period_d", "K_ms", "train_rms_ms", "test_rms_ms", "null_rms_ms")
for name, expected in reference.items():
    values = [scores[name][key] for key in fields]
    np.testing.assert_allclose(values[0], expected[0], rtol=0, atol=1e-8)
    np.testing.assert_allclose(values[1:], expected[1:], rtol=0, atol=1e-4)
nominal_reduced_chi2 = hires_best["chi2"] / (len(HIRES[0])-4)
RESULTS = dict(project="OrbitFold", revision="8e5c594a0849206a7475746e01d9825938c93edb",
               inputs_sha256=DIGESTS, searches_s=seconds, comparisons=scores,
               max_power_error=max(errors), grid_shift_d=grid_shift_d,
               synthetic_period_d=recovered["period_d"],
               hires_reduced_chi2=nominal_reduced_chi2, validated=True)
json.dumps(RESULTS, allow_nan=False)
print(f"PASS · maximum power discrepancy {max(errors):.2e} · APF grid shift {grid_shift_d:.2e} d")
print(f"HIRES nominal reduced χ² = {nominal_reduced_chi2:.2f} with 9 degrees of freedom.")
_done.append(6)

# 5 · Interpret the evidence

_epds_record('OrbitFold', RESULTS, 7, '96d1875bb3fbe732c9ab0938138c8c5f78ac3b8c091c094ff72e3c9316821d30')

# Run record

expected_projects = ['OrbitFold']
if list(_EPDS_RESULTS) != expected_projects:
    raise RuntimeError('Project checks are missing. Review earlier cells.')
report = dict(environment=_EPDS_ENV, projects=_EPDS_RESULTS)
target = Path('OrbitFold-validation.json')
target.write_text(json.dumps(report,indent=2,allow_nan=False),encoding='utf-8')
for key, item in _EPDS_RESULTS.items():
    print(f"{key:17} {item['checks']}   {item['elapsed_s']:8.3f} s")
print('Validation record saved to',target)
