# purePSF

Singapore property visualization focused on **real transaction prices** (not asking prices).
Map view of URA private sales + HDB resale, with PSF comparisons against nearby projects.

> Independent project. Data sourced from URA and HDB under the
> [Singapore Open Data Licence](https://www.ura.gov.sg/ms/eservices/Maps/acceptance-grant-licence).
> Not affiliated with or endorsed by URA, HDB, or any government agency.

## Architecture

```
┌──────────┐    ┌──────────────────────────────┐    ┌──────────────┐    ┌────────────┐
│ URA API  │ →  │ Python ETL (httpx + psycopg) │ →  │ Postgres 16  │ ←  │ Go backend │ → browser
│ HDB API  │    │ • ura_transactions           │    │ + PostGIS 3  │    │ chi + pgx  │
│ OneMap   │    │ • hdb_resale (+ geocode)     │    │              │    │            │
└──────────┘    └──────────────────────────────┘    └──────────────┘    └────────────┘
                                                                              │
                                                                              ↓
                                                                       React + Vite +
                                                                       MapLibre GL JS
```

Python ETL and Go backend are independent processes. Their only shared interface is the Postgres schema.

## Stack

| Layer | Tech |
|---|---|
| ETL | Python 3.12, `httpx`, `psycopg[binary]`, `pyproj` (SVY21↔WGS84), `tenacity` |
| DB | Postgres 16 + PostGIS 3 |
| Backend | Go 1.23, `chi` v5, `pgx` v5 |
| Frontend | React 18 + Vite + TypeScript + Tailwind, MapLibre GL JS, recharts |
| Tiles | OneMap raster (free, official SG) |

## Quickstart

```bash
cp .env.example .env       # fill URA_ACCESS_KEY, ONEMAP_EMAIL/PASSWORD, POSTGRES_PASSWORD
make up                    # postgres (docker) + apply schema
make etl-install           # python venv + install ETL package
cd etl && source ../.env && \
    .venv/bin/purepsf-etl ura-transactions && \
    .venv/bin/purepsf-etl hdb-property-info && \
    .venv/bin/purepsf-etl hdb-resale && \
    .venv/bin/purepsf-etl geocode-missing && \
    .venv/bin/purepsf-etl backfill-postal && \
    psql "$DATABASE_URL" -f ../infra/migrations/001_planning_subzones.sql && \
    .venv/bin/purepsf-etl planning-subzones --file ../data/mp19_subzones.geojson
make verify-db             # data sanity checks
make backend-run &         # Go API on :8080
make smoke-api             # API smoke tests
make frontend-dev          # Vite dev server on :5173
```

## Relative Value on project pages

`GET /api/projects/{id}/relative-value` serves the nearby resale comparison.
The legacy `/comparison` response is retained for old clients only. Never substitute
that raw neighbourhood average when a matched comparison is unavailable.

The provider is optional and deployed separately. Compose mounts `PUREPSF_VALUE_DIR`
(default `$HOME/.config/purepsf/relative-value`) read-only. For native runs, point
`RELATIVE_VALUE_QUERY` at the operator-supplied provider file. Restart the backend
after replacing it. Without the provider the card reports unavailability; transaction
history and the map work independently. Do not commit private provider assets.

## Trends snapshot

`/trends` is an independent static dashboard, not a live valuation. Vite serves it in
local development and builds `dist/trends.html` for nginx. Only aggregates go in
`frontend/trends/snapshot.json`; home page visitors do not load them. The raw and
experimental adjusted indices have a common 2022 Q3 base. The latter links annual
within-project (HDB: block and flat type) log-PSF regressions, controlling for log
area and the lower floor-band endpoint. A broken link never resets the index.
Leave-one-site-out sensitivity is not a confidence interval. See the dashboard for
coverage, omissions and separate same-project median methodology.

After verifying data completeness, regenerate for a closed September year-end from
the repository root with the native ETL environment (`make etl-install`) and a
read-only-capable `DATABASE_URL` in `.env`. For example:

```bash
etl/.venv/bin/python -m etl.trends --through-q3 2026 --output frontend/trends/snapshot.json
make etl-test
(cd frontend && node --test trends/render.test.mjs && npm run build)
```

Review source coverage, aggregate changes, the 2022 Q3 base and sparse cells before
releasing the frontend. This snapshot does not refresh automatically with `make data-update`.

## Refreshing live data

With Postgres running and `.env` populated, refresh every repeatable live feed
used by the current website/API with one command:

```bash
make data-update
```

This rebuilds the one-shot ETL image, updates URA transactions, HDB block
metadata and resale transactions, fills new OneMap coordinates/postcodes,
refreshes derived tenure fields, then updates the CEA salesperson registry and
transaction snapshot. It ends with freshness/count assertions from
`make verify-data`. All loaders are rerunnable; transaction inserts use stable
deduplication keys, metadata uses upserts, and the large CEA snapshot is staged
and table-swapped only after the bulk CSV has loaded and indexed successfully.

The CEA table swap temporarily needs free database storage comparable to the
live `salesperson_transactions` table (allow at least 1 GB of Docker VM free
space at the current dataset size). Planning subzones remain a one-off manual
GeoJSON load. Developer sales is not part of this command: the repository's
parser is still an explicit stub, so monthly figures must not be fabricated or
treated as refreshed until that parser is implemented and a URA workbook is
provided.

## Production deploy

```bash
cp .env.example .env       # set database credentials, URA_ACCESS_KEY, ONEMAP_* etc.
# Set COMPOSE_POSTGRES_HOST (and optionally COMPOSE_POSTGRES_PORT) in .env
# to an existing PostgreSQL server with the purePSF schema and PostGIS.
docker compose up -d       # backend + nginx; no local database is started
# First time: load polygons, then run ETLs inside the `etl` profile.
docker compose --profile etl run --rm etl ura-transactions
docker compose --profile etl run --rm etl hdb-property-info
docker compose --profile etl run --rm etl hdb-resale
docker compose --profile etl run --rm etl geocode-missing
docker compose --profile etl run --rm etl backfill-postal
docker compose --profile etl run --rm etl planning-subzones --file /data/mp19_subzones.geojson
```

Topology:

```
 host  ─── :80 ───►  nginx (frontend)
                      ├── /assets/*  → static
                      └── /api/* /healthz /p/* → backend:8080  (internal-only network)
                                            └── configured PostgreSQL server
```

The Compose ETL runner and `make psql` / `make verify-db` use the same database
settings as the backend. Native commands use `DATABASE_URL` in `.env`; point it
to the same server if running native ETL or the Go backend directly.

For local development only, leave `COMPOSE_POSTGRES_HOST` unset and run
`make local-db` before `make up`. That optional database binds to loopback.
The `etl` service is a one-shot runner — `docker compose --profile etl run --rm etl <subcommand>`.

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/healthz` | DB ping |
| GET | `/api/projects?bbox=lng1,lat1,lng2,lat2&property_type=&top_after=&min_price=&max_price=` | Projects within map viewport (≤ 500), optionally filtered by `hdb` / `condo` / `ec` / `landed`, TOP/lease year, and average transaction price |
| GET | `/api/projects/{id}/transactions?from=&to=` | Per-project transaction list |
| GET | `/api/projects/{id}/comparison` | Own avg PSF, 500m-nearby avg PSF (last 24mo), premium % |
| GET | `/p/{id}/{slug}` | Server-rendered property HTML; non-canonical slugs redirect, unknown IDs return HTTP 404 |
| GET | `/api/tracked` | Tracked projects + latest stats |
| GET | `/api/subzones/stats?from=&to=&source=` | GeoJSON FeatureCollection of MP19 subzones with avg PSF per polygon |

## API discovery

The homepage response advertises the API catalog with the registered
`api-catalog` Link relation from RFC 9727:

```http
Link: </.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"
```

`GET` and `HEAD` requests to `/.well-known/api-catalog` return an RFC 9264
JSON Linkset using the RFC 9727 profile. Verify a running deployment with:

```bash
./scripts/verify_agent_discovery.sh https://purepsf.tet.sg
```

## External listing links

`external_project_links` stores manually curated outbound links to listing
portals such as PropertyGuru. These links are used for "available listings"
buttons only; third-party listing contents are not ingested or mirrored.

Example:

```sql
INSERT INTO external_project_links
  (project_id, provider, url_sale, url_rent, url_project, match_method, confidence)
VALUES
  (123, 'propertyguru',
   'https://www.propertyguru.com.sg/project-listings/example-condo-123/sale/1',
   'https://www.propertyguru.com.sg/project-listings/example-condo-123/rent/1',
   'https://www.propertyguru.com.sg/project/example-condo-123',
   'manual', 1.0)
ON CONFLICT (project_id, provider) DO UPDATE
SET url_sale = EXCLUDED.url_sale,
    url_rent = EXCLUDED.url_rent,
    url_project = EXCLUDED.url_project,
    match_method = EXCLUDED.match_method,
    confidence = EXCLUDED.confidence,
    updated_at = now();
```

If no curated PropertyGuru URL exists, the frontend checks PropertyGuru's
autocomplete endpoint and only shows sale/rent buttons for an exact project or
HDB block match. It does not fall back to broad free-text search links. If only
a PropertyGuru project URL is curated, the frontend derives the corresponding
`project-listings/.../sale/1` and `project-listings/.../rent/1` available-unit
links.

## Data sources

| Source | Coverage | Update cadence |
|---|---|---|
| URA Data Service `PMI_Resi_Transaction` | Private sales, past 5 years, with SVY21 coords | Tue/Fri |
| data.gov.sg `d_17f5382f26140b1fdae0ba2ef6239d2f` | HDB block metadata: completion year, floor count, dwelling/rental unit mix | Periodic |
| data.gov.sg `d_8b84c4ee58e3cfc0ece0d773c8ca6abc` | HDB resale, block + street | Monthly |
| OneMap `/api/common/elastic/search` | HDB block → lat/lng/postcode | On demand (15k/hr) |
| data.gov.sg `d_07c63be0f37e6e59c07a4ddc2fd87fcb` | CEA salesperson registry | Monthly |
| data.gov.sg `d_ee7e46d3c57f7865790704632b0aef71` bulk CSV | CEA salesperson residential transactions | Monthly |
| data.gov.sg "Master Plan 2019 Subzone Boundary (No Sea)" | ~330 planning subzone polygons | One-off (manual GeoJSON download to `data/mp19_subzones.geojson`) |

## Known limits

- URA Data Service only returns the last 5 years. Older history requires the URA quarterly datasets on data.gov.sg (not yet ingested).
- Developer sales (units launched / sold / unsold) is **not** available via the free Data Service API — only quarterly PDFs. Deferred to v1.
- Tracked projects table is empty until manually seeded (see `infra/seed_tracked.sql`).

## Layout

```
backend/   Go API (chi + pgx)
etl/       Python pipelines (URA, HDB, OneMap)
frontend/  React + Vite + MapLibre
infra/     schema.sql, migrations, seed, verify.sql
scripts/   smoke_api.sh
data/      Local-only working files (gitignored)
```
