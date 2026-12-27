"""Reproducible, read-only resale snapshot for the Trends dashboard."""

import argparse
import json
import os
from pathlib import Path

import numpy as np
import pandas as pd
import psycopg
from dotenv import load_dotenv


def adjusted(frame):
    """Two-period log PSF regression within common project by flat type cells.

    Absorb cell intercepts by demeaning. Sum normal equations by site to refit
    after dropping each block/project, including all its flat types together.
    """
    x = frame.dropna(subset=["floor", "flat", "sqm", "psf", "site"]).copy()
    cell = ["site", "flat"]
    x = x[x.groupby(cell)["period"].transform("nunique") == 2].copy()
    n0, n1 = int((x.period == 0).sum()), int((x.period == 1).sum())
    codes, names = pd.factorize(x.site)
    sites = len(names)
    if min(n0, n1) < 30 or sites < 5:
        return None
    x["log_size"] = np.log(x.sqm / 90)
    x["log_price"] = np.log(x.psf)
    cols = ["period", "log_size", "floor", "log_price"]
    values = (x[cols] - x.groupby(cell)[cols].transform("mean")).to_numpy(dtype=float)
    parts = np.zeros((sites, 4, 4))
    np.add.at(parts, codes, values[:, :, None] * values[:, None, :])
    total = parts.sum(axis=0)
    fits = np.concatenate([total[None], total - parts])
    # A period perfectly predicted by size/floor has no identifiable price shift.
    # Redundant control columns are OK if the time coefficient remains identified.
    cross = fits[:, 1:3, 1:3]
    weights = np.einsum("nij,nj->ni", np.linalg.pinv(cross, rcond=1e-10), fits[:, 1:3, 0])
    residual = fits[:, 0, :] - np.einsum("ni,nij->nj", weights, fits[:, 1:3, :])
    if (residual[:, 0] < 1e-6).any():
        return None
    delta = 100 * np.expm1(residual[:, 3] / residual[:, 0])
    if not np.isfinite(delta).all():
        return None
    return dict(
        change=float(delta[0]),
        low=float(delta[1:].min()),
        high=float(delta[1:].max()),
        sites=sites,
        prior=n0,
        current=n1,
    )


def series(f, last):
    """Quarterly medians plus a chain of non-overlapping annual links (Q3 ends)."""
    out = {"1": [], "4": [], "adjusted": [None] * (last + 1)}
    for k in range(last + 1):
        for width in (1, 4):
            s = f[f.q.between(k - width + 1, k)] if k >= width - 1 else f.iloc[:0]
            out[str(width)].append(
                [
                    len(s),
                    float(s.psf.median()) if len(s) >= 20 else None,
                    int(s.site.nunique()),
                    float(s.price.median()) if len(s) >= 20 else None,
                ]
            )
    level = 100.0
    for k in range(8, last + 1, 4):
        years = f[f.q.between(k - 7, k)].copy()
        years["period"] = (years.q > k - 4).astype(int)
        fit = adjusted(years)
        if not fit:
            level = None
            continue
        if level is not None:
            level *= 1 + fit["change"] / 100
        out["adjusted"][k] = {**fit, "index": level}
    if last >= 8 and out["adjusted"][8]:
        out["adjusted"][4] = {"index": 100.0}
    return out


def snapshot(f, last):
    out = {"Singapore": {t: series(g, last) for t, g in f.groupby("typ")}}
    matched = []
    for (a, t), part in f.groupby(["area", "typ"]):
        stats = series(part, last)
        out.setdefault(a, {})[t] = stats
        if t == "HDB":
            continue
        pair = part[part.q.between(last - 7, last)].copy()
        pair["period"] = (pair.q > last - 4).astype(int)
        by = pair.groupby(["site", "period"]).psf.agg(["size", "median"]).unstack()
        if len(by.columns) < 4:
            continue
        by = by[(by["size"] >= 10).all(axis=1)]
        if len(by) >= 3:
            delta = np.average(np.log(by["median"][1] / by["median"][0]), weights=by["size"][0])
            raw = stats["4"][last][1] / stats["4"][last - 4][1] - 1
            matched.append(
                [a, t, round(100 * raw, 2), len(by), round(float(np.expm1(delta)) * 100, 2)]
            )
    return dict(
        data=out, unmapped=int(f.area.isna().sum()), matched=matched, last=last, records=len(f)
    )


SQL = """
WITH geo AS MATERIALIZED (
 SELECT p.id, CASE WHEN count(z.id)=1 THEN initcap(min(z.planning_area)) END AS area
 FROM projects p LEFT JOIN planning_subzones z ON ST_Contains(z.geom,p.geom) GROUP BY p.id
)
SELECT geo.area, t.project_id, CASE WHEN t.source='HDB' THEN 'HDB'
 WHEN t.property_type='Executive Condominium' THEN 'EC' ELSE 'Condo' END,
 (extract(year from contract_date)::int-2021)*4 + extract(quarter from contract_date)::int-3,
 t.psf::float8,t.price::float8,t.area_sqm::float8,
 substring(t.floor_range from '^([0-9]+)')::int,
 CASE WHEN t.source='HDB' THEN t.flat_type ELSE 'Private' END, t.contract_date
FROM transactions t JOIN geo ON geo.id=t.project_id
WHERE t.type_of_sale='Resale' AND t.psf>0 AND t.area_sqm>0
 AND (t.source='HDB' OR (t.source='URA' AND t.property_type IN
 ('Condominium','Executive Condominium') AND t.no_of_units=1))
 AND contract_date >= '2021-07-01' AND contract_date < %s
ORDER BY t.id
"""


def load_sales(end_year):
    load_dotenv()
    with psycopg.connect(
        os.environ["DATABASE_URL"],
        connect_timeout=8,
        options="-c default_transaction_read_only=on -c statement_timeout=90000",
    ) as conn:
        rows = conn.execute(SQL, (f"{end_year}-10-01",)).fetchall()
    f = pd.DataFrame(
        rows, columns=["area", "site", "typ", "q", "psf", "price", "sqm", "floor", "flat", "month"]
    )
    if set(f.typ) != {"HDB", "EC", "Condo"} or f.area.isna().mean() > 0.05:
        raise ValueError("Check transaction and geographical coverage before export")
    expected = (end_year - 2021) * 12 + 3
    if not (f.groupby("typ").month.nunique() == expected).all():
        raise ValueError("Missing source months; do not publish a partial annual link")
    return f


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--through-q3", type=int, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    f = load_sales(args.through_q3)
    payload = snapshot(f, 4 * (args.through_q3 - 2021))
    text = json.dumps(payload, separators=(",", ":"), allow_nan=False)
    target = args.output
    tmp = target.with_suffix(".tmp")
    tmp.write_text(text + "\n", encoding="utf-8")
    tmp.replace(target)
    print(f"{len(f)} records; {len(payload['data']) - 1} areas; {payload['unmapped']} unmapped")


if __name__ == "__main__":
    main()
