import numpy as np
import pandas as pd
import pytest

from etl.trends import adjusted


def sample():
    # Unit-test fixture: known 3% change, large shift in mix and home attributes.
    rows = []
    for site in range(12):
        for yr in [0, 1]:
            for j in range(6 + yr * site):
                size = 75 + 5 * (j % 4) + 12 * yr
                floor = 1 + 5 * ((site + j) % 3) + 5 * yr
                flat = "A" if j % 3 else "B"
                value = (500 + site * 100) * (1.15 if flat == "A" else 1)
                value *= 1.03**yr * (size / 90) ** -0.4 * np.exp(0.005 * floor)
                rows.append([site, yr, size, floor, flat, value])
    return pd.DataFrame(rows, columns=["site", "period", "sqm", "floor", "flat", "psf"])


def test_adjusts_composition_and_site_effects():
    frame = sample()
    r = adjusted(frame)
    assert r["change"] == pytest.approx(3)
    assert r["low"] == pytest.approx(3)
    assert r["high"] == pytest.approx(3)
    assert r["sites"] == 12


def test_influence_range_matches_brute_force_and_rejects_sparse_sites():
    x = sample()
    x.loc[(x.site == 4) & (x.period == 1), "psf"] *= 1.4
    r = adjusted(x)
    drops = [adjusted(x[x.site != s])["change"] for s in range(12)]
    assert [r["low"], r["high"]] == pytest.approx([min(drops), max(drops)])
    assert adjusted(x[x.site < 4]) is None
    assert adjusted(x.assign(floor=x.period + 1)) is None
    assert adjusted(x.assign(flat=x.period)) is None


def test_time_windows_and_no_bridging():
    from etl.trends import series

    f = sample()
    f["price"] = f.psf * 1000
    f["q"] = 4 + 4 * f.period
    result = series(f, 16)
    assert result["4"][8][0] == int(f.period.sum())
    assert result["4"][8][1] == pytest.approx(f[f.period == 1].psf.median())
    assert result["adjusted"][8]["index"] == pytest.approx(103)
    assert result["adjusted"][12] is None
    assert result["1"][9][1] is None
    f["q"] += 8
    assert series(f, 16)["adjusted"][16]["index"] is None


def test_totals_sparse_and_annual_price_gaps():
    from etl.trends import snapshot

    f = pd.concat([sample(), sample()], ignore_index=True)
    f["q"] = 12 + 4 * f.period
    f["area"] = "Test"
    f["price"] = f.psf * 1000
    f["typ"] = "Condo"
    f.loc[f.index[0], "area"] = None
    d = snapshot(f, 16)
    assert d["unmapped"] == 1
    assert d["data"]["Test"]["Condo"]["4"][12][0] + 1 == d["data"]["Singapore"]["Condo"]["4"][12][0]
    assert d["data"]["Test"]["Condo"]["4"][16][3] == pytest.approx(f[f.period == 1].price.median())
    assert d["data"]["Test"]["Condo"]["1"][0][3] is None
    assert len(d["matched"]) == 1
