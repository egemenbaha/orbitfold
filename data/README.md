# Observations of 51 Pegasi

Marvin Morgan et al. (2026), [*An Outer Giant Planet or Brown Dwarf in the 51 Pegasi System?*](https://doi.org/10.3847/1538-3881/ae6cfa), The Astronomical Journal **172**, 60, Table 1. © 2026 The Authors. Distributed under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).

These are all 27 new relative radial velocities in Table 1. We split the table by instrument, removed the instrument column, converted typographic minus signs to ASCII, and renamed the columns. No observations were filtered, averaged or rescaled.

| File | Instrument | Rows |
| --- | --- | ---: |
| [apf.csv](apf.csv) | Levy on the Automated Planet Finder, Lick Observatory | 14 |
| [hires.csv](hires.csv) | HIRES on Keck I | 13 |

The time column is barycentric Julian date in days. Both relative radial velocity (rv) and its reported standard uncertainty (sigma) are in m/s. The zero points of the two instruments are independent. Treating the two series as one without accounting for those offsets will change the fitted signal.

The [embedded copy](demo.js) allows the web app to open offline. Regenerate it with `node verification/embed.js` from the repository root. The same attribution applies to the embedded data and [derived figure](../docs/comparison.svg).
