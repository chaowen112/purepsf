import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { slugify } from '../lib/slug'
import {
  findMatches,
  flatTypes,
  kinds,
  readFilters,
  scopes,
  toFeet,
  type Dataset,
  type Match,
} from '../lib/valueFinder'
import './valueFinder.css'

const num = (n: number) => n.toLocaleString('en-SG')
const dateLabel = (s: string) =>
  new Date(s.length === 7 ? s + '-01' : s).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    month: 'short',
    year: 'numeric',
    day: s.length === 7 ? undefined : 'numeric',
  })
const signed = (n: number | null) => (n == null ? '—' : `${n > 0 ? '+' : ''}${n.toFixed(1)}%`)
const tags = {
  robust: 'Consistent value',
  consistent: 'Both years lower',
  below: 'Below nearby',
  limited: 'Limited data',
}
const tips = {
  robust: 'Prices stayed below similar homes nearby in both years, across different comparisons.',
  consistent:
    'Lower in both years, with recent sales. Includes results that depend more on the comparison group.',
  below: 'All properties with a lower typical resale price per sq ft than similar homes nearby.',
  new: 'At or above nearby in the first year, then below in the second. The two-year gap is also negative.',
  limited: 'Some sales were cheaper, but there is not enough evidence to rank the whole property.',
}
function ResultRow({ match, period, low }: { match: Match; period: string; low: boolean }) {
  const {
    project: p,
    example: [month, price, sqm, gap, flat, saleId],
    count,
  } = match
  const to = `/p/${p.id}/${slugify(p.name)}?sale=${saleId}`
  const [old, current] = p.yearGaps
  return (
    <article data-home={p.id} className="vf-row">
      <div>
        <div className="vf-caption">
          {p.area} · {p.type} ·{' '}
          {p.lease === 'FH' ? 'Freehold' : p.lease == null ? 'Lease unknown' : `${p.lease} yrs left`}
        </div>
        <Link className="vf-name" to={to} state={{ fromFinder: true }}>
          {p.name} <span aria-hidden="true">↗</span>
        </Link>
        <div className="vf-caption">
          {p.matched} of {p.total} resales compared
        </div>
      </div>
      <div>
        <span className="vf-mobile">Property vs nearby</span>
        {p.gap != null ? (
          <strong className="vf-gap">{Math.abs(p.gap).toFixed(1)}% lower</strong>
        ) : (
          <strong>Limited data</strong>
        )}
        <div className="vf-caption">
          {p.gap == null ? 'No overall estimate' : p.newlyLower ? 'Newly lower' : tags[p.tier]}
        </div>
        {p.gap != null && old != null && current != null && (
          <div className="vf-caption" title="First year gap → second year gap">
            Gap: {signed(old)} → {signed(current)}
          </div>
        )}
      </div>
      <div>
        <span className="vf-mobile">{low ? 'Lowest' : 'Latest'} matching sale</span>
        <Link
          className="vf-name"
          to={to}
          state={{ fromFinder: true }}
          aria-label={`View ${p.name} sale at S$${num(price)}`}
        >
          S${num(price)} ↗
        </Link>
        <div className="vf-caption">
          {num(Math.round(toFeet(sqm)))} sqft{flat ? ' · ' + flat.toLowerCase() : ''} · {dateLabel(month)}
        </div>
        {p.type === 'HDB' && <Link className="block text-xs" to={`/research?town=${encodeURIComponent(p.area)}&room=${Number(flat?.[0]) || 0}&price=${price}&project=${p.id}`}>Rent & wait vs buy ↗</Link>}
        <div className="vf-caption">
          {Math.abs(gap).toFixed(1)}% lower · {count} {count === 1 ? 'match' : 'matches'}
        </div>
      </div>
      <div className="vf-trend">
        <span className="vf-mobile">Area YoY · {period}</span>
        <strong>{signed(p.trend)}</strong>
        <a
          aria-label={`View ${p.area} price trends`}
          href={'/trends#area=' + encodeURIComponent(p.area) + '&view=adjusted'}
        >
          Trends ↗
        </a>
      </div>
    </article>
  )
}

function Finder({ data }: { data: Dataset }) {
  const [params, setParams] = useSearchParams()
  const f = useMemo(() => readFilters(params), [params])
  const results = useMemo(() => findMatches(data.projects, f, data.end), [data, f])
  const [limit, setLimit] = useState(30)
  function change(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key === 'type' && value !== 'HDB') next.delete('flat')
    if (key === 'scope' && value === 'limited') {
      next.delete('leaders')
      next.delete('sort')
    }
    if (key === 'leaders' && value) next.delete('sort')
    if (key === 'sort') next.delete('leaders')
    setLimit(30)
    setParams(next, { replace: true })
  }
  function reset() {
    setLimit(30)
    setParams({}, { replace: true })
  }
  const limited = f.scope === 'limited'
  const months = (s: string) =>
    new Date(Date.UTC(+s.slice(0, 4), +s.slice(5) - 2, 1)).toISOString().slice(0, 7)
  const start = dateLabel(data.start),
    end = dateLabel(data.end)
  const choices = (id: string, title: string, items: [string, string][], value: string) => (
    <label>
      {title}
      <select id={id} value={value} onChange={(e) => change(id, e.target.value)}>
        {items.map(([v, name]) => (
          <option key={v} value={v}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
  const amount = (id: 'min' | 'max', label: string, placeholder: string) => (
    <label>
      {label}
      <input
        id={id}
        type="text"
        inputMode="numeric"
        maxLength={13}
        placeholder={placeholder}
        value={f[id] ? num(f[id]) : ''}
        onChange={(e) => {
          const s = e.target.value.replace(/[, ]/g, '')
          if (/^\d{0,10}$/.test(s)) change(id, s)
        }}
      />
    </label>
  )
  return (
    <>
      <div className="vf-heading">
        <div>
          <h1>Value Finder</h1>
          <p>Find resales priced below similar homes nearby, per square foot.</p>
        </div>
        <span>Sales through {dateLabel(data.asOf)}</span>
      </div>
      <section className="vf-controls" aria-label="Search filters">
        <div className="vf-fields">
          {choices(
            'area',
            'Planning area',
            [['', 'All areas'], ...data.areas.map((a): [string, string] => [a, a])],
            f.area,
          )}
          {choices(
            'type',
            'Property type',
            [['', 'All types'], ...kinds.map((t): [string, string] => [t, t])],
            f.type,
          )}
          {amount('max', 'Max price (S$)', 'Any budget')}
          {amount('min', 'Min size (sqft)', 'Any size')}
          {choices(
            'lease',
            'Lease left',
            [
              ['', 'Any tenure'],
              ...['40', '50', '60', '70', '80', '90'].map((v): [string, string] => [v, `${v}+ years`]),
            ],
            f.lease ? String(f.lease) : '',
          )}
          {choices(
            'recent',
            'Sale date',
            [
              ['', 'Last 24 months'],
              ['12', 'Last 12 months'],
              ['6', 'Last 6 months'],
              ['3', 'Last 3 months'],
            ],
            f.recent ? String(f.recent) : '',
          )}
          {f.type === 'HDB' &&
            choices(
              'flat',
              'Flat type',
              [['', 'All flats'], ...flatTypes.map((t): [string, string] => [t, t.toLowerCase()])],
              f.flat,
            )}
        </div>
        <div className="vf-options">
          {choices('scope', 'Comparison', [...Object.entries(scopes)], f.scope)}
          <label>
            <input
              type="checkbox"
              id="rising"
              checked={f.rising}
              onChange={(e) => change('rising', e.target.checked ? '1' : '')}
            />{' '}
            Rising areas only
          </label>
          {!limited && (
            <label>
              <input
                type="checkbox"
                id="leaders"
                checked={f.leaders}
                onChange={(e) => change('leaders', e.target.checked ? '1' : '')}
              />{' '}
              Top pick per area &amp; type
            </label>
          )}
          <button type="button" className="vf-clear" id="reset" onClick={reset}>
            Reset filters
          </button>
        </div>
        <p className="vf-help">{tips[f.scope]}</p>
      </section>
      <div className="vf-results">
        <h2 aria-live="polite" id="vf-count" data-count={results.length}>
          {num(results.length)} {results.length === 1 ? 'property' : 'properties'}
          {f.area ? ' in ' + f.area : ''}
        </h2>
        {!f.leaders &&
          choices(
            'sort',
            'Sort by',
            [
              ...(!limited ? [['discount', 'Largest gap'] as [string, string]] : []),
              ['recent', 'Most recent'],
              ['price', 'Lowest sale price'],
              ['sample', 'Most comparisons'],
            ],
            limited && f.sort === 'discount' ? 'recent' : f.sort,
          )}
      </div>
      <p className="vf-help">
        Filters apply to the same sale. The property gap covers all comparable resales, not just the matches.
        These are past sales, not listings.
      </p>
      {results.length > 0 ? (
        <section aria-label="Matching properties" className="vf-table">
          <div className="vf-row vf-head">
            <span>Block or project</span>
            <span>Property vs nearby</span>
            <span>{f.sort === 'price' ? 'Lowest' : 'Latest'} matching sale</span>
            <span>Area YoY · {data.trendPeriod}</span>
          </div>
          {results.slice(0, limit).map((m) => (
            <ResultRow key={m.project.id} match={m} period={data.trendPeriod} low={f.sort === 'price'} />
          ))}
          {limit < results.length && (
            <button type="button" className="vf-more" onClick={() => setLimit((n) => n + 30)}>
              Show more · {num(results.length - limit)} remaining
            </button>
          )}
        </section>
      ) : (
        <section className="vf-empty">
          <h2>No matches for these filters</h2>
          <p>Not every area has enough similar sales. No match doesn’t mean prices are high.</p>
          {f.scope !== 'below' && (
            <button type="button" onClick={() => change('scope', 'below')}>
              Try all below nearby
            </button>
          )}
          <button type="button" onClick={reset}>
            Start over
          </button>
        </section>
      )}
      <details>
        <summary>How to read these prices</summary>
        <p>
          <b>Property vs nearby.</b> A typical resale price gap per sq ft for each HDB block, EC or
          condominium, {start} to {end}. This compares each property with its own neighbours, not one
          island-wide benchmark. Condo excludes apartments and mixed transaction types.
        </p>
        <p>
          <b>Year-to-year gaps.</b> The arrow compares {start} – {dateLabel(months(data.mid))} with{' '}
          {dateLabel(data.mid)} – {end}. A negative gap means the property sold for less than nearby homes. It
          is not a price decline.
        </p>
        <p>
          <b>Matching sales.</b> The sale shown was below similar nearby transactions at the time. Its price,
          size and date belong to one sale. The count covers lower-priced sales meeting your filters. Lease
          years are approximate at the snapshot date. Freehold qualifies for any minimum.
        </p>
        <p>
          <b>Area YoY.</b> Annual adjusted change for this type in the planning area through{' '}
          {data.trendPeriod}. A dash means no reliable trend. Rising areas have positive measured growth. The
          trend and resale windows differ.
        </p>
        <p>
          <b>Top picks.</b> Largest eligible gap per area and type. Gaps can reflect condition, views, access
          or other differences. This is not a valuation or a prediction. Recent sales may be incomplete.
        </p>
      </details>
      <p className="vf-help">
        Independent analysis of HDB and URA transactions · {start} – {end} ·{' '}
        <a
          href="https://www.ura.gov.sg/ms/eservices/Maps/acceptance-grant-licence"
          rel="noreferrer"
          target="_blank"
        >
          Singapore Open Data Licence
        </a>
      </p>
    </>
  )
}

export default function ValueFinder() {
  const [data, setData] = useState<Dataset | null>(null)
  const [retry, setRetry] = useState(0)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const c = new AbortController()
    setFailed(false)
    fetch('/api/value-finder', { signal: c.signal })
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then((v: Dataset) => {
        if (
          !Array.isArray(v?.projects) ||
          !v.projects.length ||
          !Array.isArray(v.areas) ||
          !v.asOf ||
          !v.end ||
          !v.mid
        )
          throw Error()
        if (!c.signal.aborted) setData(v)
      })
      .catch(() => {
        if (!c.signal.aborted) setFailed(true)
      })
    return () => c.abort()
  }, [retry])
  return (
    <div id="vf">
      <Helmet>
        <title>Value Finder · Singapore resale comparisons | purePSF</title>
        <meta
          name="description"
          content="Explore HDB, EC and condo resale prices below similar homes nearby. Filter by planning area, budget, size and remaining lease."
        />
      </Helmet>
      <div className="vf-inner">
        {data ? (
          <Finder data={data} />
        ) : failed ? (
          <div role="alert" className="vf-empty">
            <h1>Value Finder is unavailable</h1>
            <p>We couldn’t load the resale data.</p>
            <button onClick={() => setRetry((n) => n + 1)}>Retry</button>
          </div>
        ) : (
          <p role="status">Loading resale comparisons…</p>
        )}
      </div>
    </div>
  )
}
