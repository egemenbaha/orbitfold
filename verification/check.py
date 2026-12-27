"""Cross-check both demo searches and their held-out predictions against NumPy/SciPy."""

import json
import math
from pathlib import Path
import subprocess

import numpy as np
from scipy.optimize import minimize_scalar


ROOT = Path(__file__).resolve().parents[1]
TAU = 2 * np.pi

# Absolute tolerances for numerical agreement, not measurement uncertainties.
TOLERANCE = {
    "period": 1e-8, "epoch": 1e-6,  # days
    "power": 1e-9, "chi2": 1e-6,
    "amplitude": 1e-4, "offset": 1e-4, "rms": 1e-4, "nullRms": 1e-4,  # m/s
}


def observations(name):
    return np.loadtxt(ROOT / "data" / f"{name}.csv", delimiter=",", skiprows=1, unpack=True)


def rms(values):
    return np.sqrt(np.mean(values**2))


def reference(train, test):
    time, rv, sigma = observations(train)
    origin = np.median(time)
    dt = time - origin
    target = rv / sigma

    def solve(frequency):
        angle = TAU * frequency * dt
        design = np.column_stack((np.ones_like(time), np.cos(angle), np.sin(angle)))
        # Solve the full whitened design matrix, including its constant column.
        coef, _, rank, _ = np.linalg.lstsq(design / sigma[:, None], target, rcond=None)
        residual = rv - design @ coef
        chi2 = np.sum((residual / sigma)**2) if rank == 3 else np.inf
        return chi2, coef, residual

    # A separate, denser search over 0.5–30 days, without a literature initial guess.
    grid = np.linspace(1 / 30, 2, 50_001)
    i = min(range(len(grid)), key=lambda j: solve(grid[j])[0])
    if i == 0 or i == len(grid) - 1:
        raise ValueError(f"{train} demo peak at search boundary")

    # Optimize a small dimensionless shift to avoid rounding near the grid frequency.
    step = grid[1] - grid[0]
    result = minimize_scalar(
        lambda shift: solve(grid[i] + shift * step)[0],
        bounds=(-1, 1), method="bounded", options={"xatol": 1e-10},
    )
    if not result.success:
        raise RuntimeError(result.message)
    frequency = grid[i] + step * result.x
    chi2, (gamma, a, b), residual = solve(frequency)
    null = rv - np.average(rv, weights=sigma**-2)
    first_phase = (np.arctan2(b, a) / TAU - frequency * dt.min()) % 1
    best = {
        "period": 1 / frequency, "amplitude": np.hypot(a, b), "offset": gamma,
        "rms": rms(residual), "chi2": chi2, "epoch": time.min() + first_phase / frequency,
        "power": 1 - chi2 / np.sum((null / sigma)**2),
    }

    # Keep both oscillatory coefficients fixed. Only the test zero point is learned.
    time2, rv2, sigma2 = observations(test)
    angle = TAU * frequency * (time2 - origin)
    diff = rv2 - a * np.cos(angle) - b * np.sin(angle)
    offset = np.average(diff, weights=sigma2**-2)
    check = {
        "offset": offset, "rms": rms(diff - offset),
        "nullRms": rms(rv2 - np.average(rv2, weights=sigma2**-2)),
    }
    return {"best": best, "check": check}


def verify(train, test):
    actual = json.loads(subprocess.check_output(
        ["node", "cli.js", "--demo", train, "--json"], cwd=ROOT, text=True,
    ))
    expected = reference(train, test)
    for section, fields in expected.items():
        for key, value in fields.items():
            observed = actual[section][key]
            if not math.isclose(observed, value, rel_tol=0, abs_tol=TOLERANCE[key]):
                raise AssertionError(
                    f"{train} {section}.{key}: CLI {observed}, reference {value}, "
                    f"tolerance {TOLERANCE[key]}"
                )

    best, check = expected["best"], expected["check"]
    print(f"PASS {train.upper()} -> {test.upper()}  P={best['period']:.7f} d  "
          f"K={best['amplitude']:.3f} m/s  test RMS={check['rms']:.3f} m/s  "
          f"constant RMS={check['nullRms']:.3f} m/s")


if __name__ == "__main__":
    verify("apf", "hires")
    verify("hires", "apf")
