import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { slugify } from '../lib/slug'
import { compare, landRate } from '../lib/housing'
import info from '../data/housing.json'
import './research.css'

const links = info.urls
const tabs = { buy: 'Buy or wait', supply: 'New flats', land: 'Land sales' } as const
type Tab = keyof typeof tabs
const towns = [...new Set([...info.towns.map((x) => x.town), 'Tengah'])].sort()
const n = (x: number) => x.toLocaleString('en-SG', { maximumFractionDigits: 2 })
const money = (x: number) => 'S$' + n(Math.round(x))
const exact = (x: number) => 'S$' + n(x)
const ref = (town: string, room: number) => info.towns.find((x) => x.town === town && x.room === room)
const monthName = (s: string) =>
  new Date(s + 'T00:00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
const byTown = (town: string, room: number) => info.bto.filter((x) => x.town === town && x.room === room)
const link = (url: string, title: string) => (
  <a href={url} target="_blank" rel="noreferrer">
    {title} ↗
  </a>
)
const sbfRate = (town: string, room: number) =>
  info.sbf.find(
    (x) =>
      x.room === room &&
      x.town ===
        (town.startsWith('Jurong ') ? 'Jurong East/ West' : town.replace('Kallang/Whampoa', 'Kallang Whampoa')),
  )
const groups = ['All', 'Residential', 'EC', 'Mixed']
const btoLink = (s: string) => (s === 'nov' ? links.nov : s === 'june' ? links.june : links.feb)
function Source({ children }: { children: ReactNode }) {
  return <div className="rs-sources">{children}</div>
}
function Land() {
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get('site')?.slice(0, 80) || ''),
    [kind, setKind] = useState(''),
    [area, setArea] = useState(''),
    [order, setOrder] = useState('date')
  const sites = info.awards.filter(
    (x) =>
      (!kind || x.kind === kind) &&
      (!area || x.area === area) &&
      [x.site, x.project, x.buyer, x.area, x.parcel].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  )
  if (order === 'price') sites.sort((a, b) => b.amount - a.amount)
  if (order === 'rate') sites.sort((a, b) => landRate(b.amount, b.gfa) - landRate(a.amount, a.gfa))
  return (
    <>
      <div className="rs-title">
        <div>
          <h1>What did developers pay for land?</h1>
          <p>Government land awards from 2020 to 2026. Search by street, developer or EC project.</p>
        </div>
        {link(links.archive, 'URA archive')}
      </div>
      <section className="rs-card">
        <div className="rs-filters">
          <label>
            Site or successful tenderer
            <input
              id="land-filter"
              type="search"
              placeholder="East Coast Road, Rivelle…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <label>
            Area
            <select value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">All areas</option>
              {[...new Set(info.awards.map((x) => x.area))].sort().map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Use
            <select id="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {groups.map((x) => (
                <option value={x === 'All' ? '' : x} key={x}>
                  {x}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sort
            <select value={order} onChange={(e) => setOrder(e.target.value)}>
              <option value="date">Latest award</option>
              <option value="rate">Highest land psf</option>
              <option value="price">Largest total bid</option>
            </select>
          </label>
        </div>
        <p>
          <b>Land psf</b> divides the winning bid by permissible gross floor area, not the plot size. Home psf
          uses a different area. The difference is not profit, a launch-price forecast or a BTO price.
        </p>
      </section>
      <div className="rs-title">
        <h2 aria-live="polite">
          {sites.length} awarded {sites.length === 1 ? 'site' : 'sites'}
        </h2>
        <button
          onClick={() => {
            setArea('')
            setKind('')
            setQ('')
            setOrder('date')
          }}
        >
          Clear filters
        </button>
      </div>
      <section className="rs-list" id="land-rows">
        <div className="rs-award rs-hdr">
          <span>Site · award date</span>
          <span>Winning bidder</span>
          <span>Tender price</span>
          <span>Land psf · GFA</span>
        </div>
        {sites.map((x) => (
          <article key={x.date + x.site} className="rs-award">
            <div>
              <b>{x.site}</b>
              <small>
                {x.parcel || x.area} · {x.kind}
              </small>
              <small>{monthName(x.date)}</small>
            </div>
            <div>
              <span className="rs-mobile">Winning bidder</span>
              {x.buyer}
            </div>
            <div>
              <span className="rs-mobile">Tender price</span>
              <b>{exact(x.amount)}</b>
              {x.nextBid && (
                <small>
                  Next bid {exact(x.nextBid)} · won by {((x.amount / x.nextBid - 1) * 100).toFixed(2)}%
                </small>
              )}
              <small>
                {x.bids} {x.kind === 'EC' ? 'bidders' : 'bids'} ·{' '}
                {link(x.kind === 'EC' ? links.ec : links.ura, x.kind === 'EC' ? 'HDB' : 'URA')}
              </small>
            </div>
            <div>
              <span className="rs-mobile">Land psf</span>
              <strong>{money(landRate(x.amount, x.gfa))}</strong> / sqft<small>{n(x.gfa)} m² GFA</small>
            </div>
            {x.project && (
              <div className="rs-ec">
                {x.sale ? (
                  <>
                    <Link to={`/p/${x.sale.id}/${slugify(x.project)}`}>{x.project} ↗</Link> · Median new sale{' '}
                    <b>{money(x.sale.psf)} psf</b> · {x.sale.count} recorded sales, {x.sale.start.slice(0, 7)}{' '}
                    to {x.sale.end.slice(0, 7)}
                  </>
                ) : (
                  <>{x.project} · No verified sales series in this snapshot</>
                )}
              </div>
            )}
          </article>
        ))}
        {sites.length === 0 && (
          <p className="rs-none">No matching land awards. Try another street or clear filters.</p>
        )}
      </section>
      <Source>
        99-year residential and mixed residential awards in the URA vacant-sites register and HDB EC register.
        Excludes white sites and non-residential uses. Areas use URA planning areas or HDB EC parcel towns.{' '}
        {link(links.ura, 'URA workbook')} · {link(links.ec, 'HDB EC register')} ·{' '}
        {link(links.mof, 'How BTO pricing differs')}
      </Source>
      <details className="rs-card" open>
        <summary>Coming up · first half of 2027</summary>
        <p>
          Confirmed-list land releases, not home sales. Unit counts and tender launch months are estimates. No
          winning bid is assumed.
        </p>
        <div className="rs-grid">
          {info.pipeline.map((x) => (
            <div className="rs-entry" key={x.site}>
              <b>{x.site}</b>
              <small>
                {x.month} · {x.agency} · ~{n(x.units)} homes
              </small>
              <small>
                {x.ha} ha · plot ratio {x.plot}
              </small>
            </div>
          ))}
        </div>
        <Source>{link(links.plan, 'URA confirmed list & footnotes')}</Source>
      </details>
    </>
  )
}

type Choice = { town: string; room: number }
function NewFlats({
  select,
  choice,
}: {
  select: (town: string, room: number, lo?: number) => void
  choice: Choice
}) {
  const [town, setTown] = useState(''),
    [room, setRoom] = useState(choice.room || 4)
  const history = info.bto.filter((x) => (!town || town === x.town) && x.room === room)
  const rates = info.sbf.filter((x) => x.room === room && (!town || x === sbfRate(town, room)))
  return (
    <>
      <div className="rs-title">
        <div>
          <h1>New HDB flats</h1>
          <p>February 2027 preview · planned supply, not available listings.</p>
        </div>
        {link(links.news, 'HDB announcement')}
      </div>
      <section className="rs-card">
        <h2>Build-To-Order · about 4,300 flats</h2>
        <p>
          Project counts include all offered types. Choose a town to calculate what you could pay before waiting
          costs outweigh the price gap.
        </p>
        <div className="rs-grid">
          {info.future.map((x) => (
            <div className="rs-entry" key={x.site}>
              <b>
                {x.town} · {n(x.units)} flats
              </b>
              <p>{x.site}</p>
              <small>{x.mix.map((m) => `${n(m.count)} × ${m.flat}`).join(' · ')}</small>
              <button onClick={() => select(x.town, x.rooms.includes(room) ? room : 4)}>
                Compare with resale →
              </button>
            </div>
          ))}
        </div>
        <Source>
          {link(links.sites, 'Straits Times project preview')} · {link(links.edge, 'EdgeProp supply report')} ·
          Confirm the final mix, eligibility and timing with HDB.
        </Source>
      </section>
      <section className="rs-card">
        <h2>Sale of Balance Flats · about 5,000 planned</h2>
        <p>
          Some SBF homes are already complete, others are still being built. Use the actual key date plus time
          for selection and renovation. Prices, locations and handover dates are not assumed here.
        </p>
        <button onClick={() => select(choice.town, room)}>Test an SBF offer →</button>{' '}
        <span>{link(links.edge, '2027 supply')}</span>
      </section>
      <div className="rs-title">
        <h2>Past exercises · 2026</h2>
      </div>
      <div className="rs-pair">
        <label>
          Town
          <select id="history-town" value={town} onChange={(e) => setTown(e.target.value)}>
            <option value="">All towns</option>
            {towns.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Size
          <select value={room} onChange={(e) => setRoom(+e.target.value)}>
            {[2, 3, 4, 5].map((k) => (
              <option key={k} value={k}>
                {k}-room
              </option>
            ))}
          </select>
        </label>
      </div>
      <section className="rs-card">
        <h2>BTO · price ranges before grants</h2>
        <p>
          Historical ranges only. HDB’s published wait runs from selection to projected completion, not from
          today. Prices can include different fittings.
        </p>
        <div className="rs-grid">
          {history.map((x) => (
            <div className="rs-entry" key={x.name + x.size + x.type}>
              <b>{x.name}</b>
              <small>
                {x.town} · {x.kind} · {x.type} · {x.size} m²
              </small>
              <strong>
                {money(x.low)} – {money(x.high)}
              </strong>
              <small>
                {x.wait} months · {n(x.units)} units ·{' '}
                {link(btoLink(x.launch), x.launch.toUpperCase() + ' 2026')}
              </small>
              <button onClick={() => select(x.town, room, x.low)}>Test low price</button> ·{' '}
              <button onClick={() => select(x.town, room, x.high)}>Test high price</button>
            </div>
          ))}
        </div>
        {!history.length && <p>No matching BTO price in the covered exercises.</p>}
      </section>
      <section className="rs-card">
        <h2>SBF · February 2026 demand</h2>
        <p>
          Past first-timer family application rates are not personal ballot odds. Some town and flat categories
          are combined. {link(links.sbfdata, 'HDB applications')}
        </p>
        <div className="rs-grid">
          {rates.map((x) => (
            <div className="rs-entry" key={x.town + x.flat}>
              <b>
                {x.town} · {x.flat}
              </b>
              <small>
                {n(x.units)} flats · {n(x.apps)} applicants
              </small>
              First-timer families: {x.first}
            </div>
          ))}
        </div>
        {!rates.length && <p>No matching 3-room or larger category. See HDB for other flat types.</p>}
      </section>
    </>
  )
}

function initial(town: string, room: number, price?: number) {
  const t = ref(town, room)
  return {
    town,
    room,
    resale: String(price || t?.resale || ''),
    rent: String(t?.rent || ''),
    bto: '',
    sbf: '',
    move: '3',
    bMove: '48',
    sMove: '12',
    grant: '0',
    bGrant: '0',
    sGrant: '0',
    cost: '0',
    bCost: '0',
    sCost: '0',
    owner: '0',
  }
}
type Inputs = ReturnType<typeof initial>
function Decision({ v }: { v: Inputs }) {
  if (
    [
      v.resale,
      v.rent,
      v.move,
      v.bMove,
      v.sMove,
      v.owner,
      v.grant,
      v.bGrant,
      v.sGrant,
      v.cost,
      v.bCost,
      v.sCost,
    ].some((x) => !x.trim())
  )
    return (
      <p role="status" className="rs-none">
        Fill in the resale price, rent, move-in dates and costs. Enter 0 for any cost you do not pay.
      </p>
    )
  const buy = { price: Number(v.resale), month: +v.move, grant: +v.grant, fees: +v.cost }
  try {
    const results = [
      { name: 'BTO', price: v.bto, month: +v.bMove, grant: +v.bGrant, fees: +v.bCost },
      { name: 'SBF', price: v.sbf, month: +v.sMove, grant: +v.sGrant, fees: +v.sCost },
    ].map((r) => ({ ...r, ...compare(buy, { ...r, price: r.price ? +r.price : null }, +v.rent, +v.owner) }))
    return (
      <>
        <h2>When does waiting cost less?</h2>
        <p>
          The break-even price is before grants. Pay less than this and waiting costs less under your
          assumptions.
        </p>
        {results.map((r) => (
          <div key={r.name} className="rs-result">
            <div className="rs-split">
              <b>
                {r.name} · move in at month {r.month}
              </b>
              <small>
                {r.delta === 0
                  ? 'Same date'
                  : `${Math.abs(r.delta)} months ${r.delta > 0 ? 'later' : 'earlier'}`}
              </small>
            </div>
            <strong className="rs-amount">
              {r.ceiling <= r.grant ? 'No cheaper eligible price' : money(r.ceiling)}
            </strong>
            <small>Break-even {r.name} price</small>
            <p>
              {money(Math.abs(r.extraRent))} {r.extraRent < 0 ? 'less' : 'more'} rent than resale
              {r.netMonth !== +v.rent
                ? ` · ${money(Math.abs(r.delta * Number(v.owner)))} ${r.delta >= 0 ? 'less' : 'more'} ownership cost`
                : ''}
            </p>
            {r.saving == null ? (
              <p>Enter a {r.name} price to compare totals.</p>
            ) : (
              <>
                <div className="rs-verdict">
                  {Math.abs(r.saving) < 0.5
                    ? 'Same estimated cost'
                    : `${r.saving > 0 ? r.name : 'Resale'} costs ${money(Math.abs(r.saving))} less`}
                </div>
                <p>
                  {r.name} price {money(+r.price)} · Including rent and adjustments: {money(r.waitTotal!)} vs
                  resale {money(r.resaleTotal)}
                </p>
                {r.breakRent != null && r.breakRent >= 0 && (
                  <p>
                    Rent break-even: <b>{money(r.breakRent)}/mo</b>
                  </p>
                )}
                {r.limit != null && r.limit >= 0 && (
                  <p>
                    Latest move-in without paying more: <b>month {r.limit}</b>
                  </p>
                )}
              </>
            )}
            <p className="rs-delay">
              If delayed 12 months:{' '}
              {r.ceiling - 12 * r.netMonth > r.grant
                ? `break-even ${money(r.ceiling - 12 * r.netMonth)}`
                : 'no cheaper eligible price'}
              .
            </p>
          </div>
        ))}
      </>
    )
  } catch {
    return <p role="alert">Use valid prices, months from 0 to 300 and grants no larger than each price.</p>
  }
}
export default function Research() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'land' ? 'land' : params.get('tab') === 'supply' ? 'supply' : 'buy'
  const incoming = Number(params.get('price'))
  const imported = incoming > 0 && incoming < 10000000
  const town = towns.includes(params.get('town') || '') ? params.get('town')! : imported ? 'Other' : 'Tampines'
  const room = [2, 3, 4, 5].includes(Number(params.get('room'))) ? Number(params.get('room')) : imported ? 0 : 4
  const [v, setV] = useState(() => initial(town, room, imported ? incoming : undefined))
  const [note, setNote] = useState(
    imported
      ? 'Resale price from the selected historical sale. Check the HDB town and actual rent; planning areas may differ.'
      : '',
  )
  const rate = sbfRate(v.town, v.room),
    bench = ref(v.town, v.room),
    history = byTown(v.town, v.room)
  function show(t: Tab) {
    const q = new URLSearchParams(params)
    q.set('tab', t)
    setParams(q, { replace: true })
    document.getElementById('research')?.scrollTo(0, 0)
  }
  function select(t: string, size: number, lo?: number) {
    setV({ ...initial(t, size), bto: lo ? String(lo) : '' })
    setNote(
      lo
        ? 'Historical BTO price for illustration. Set months from today yourself.'
        : 'Town medians reloaded. Check rent and move-in times.',
    )
    show('buy')
  }
  const field = (key: Exclude<keyof Inputs, 'town' | 'room'>, title: string, placeholder = '0') => (
    <label>
      {title}
      <input
        type="text"
        id={key}
        inputMode="numeric"
        value={v[key]}
        placeholder={placeholder}
        onChange={(e) => {
          const s = e.target.value.replace(/[ ,]/g, '')
          if (/^\d{0,9}$/.test(s)) setV({ ...v, [key]: s })
        }}
      />
    </label>
  )
  return (
    <div id="research">
      <Helmet>
        <title>{tabs[tab]} · Housing research | purePSF</title>
        <meta
          name="description"
          content="Compare rent while waiting for BTO or SBF against buying an HDB resale, explore upcoming homes and see Singapore government land awards."
        />
      </Helmet>
      <div className="rs-wrap">
        <div className="rs-toolbar">
          <div className="rs-tabs" role="group" aria-label="Research views">
            {(Object.keys(tabs) as Tab[]).map((t) => (
              <button key={t} aria-pressed={tab === t} onClick={() => show(t)}>
                {tabs[t]}
              </button>
            ))}
          </div>
          <small>Research snapshot · 27 Dec 2026</small>
        </div>
        <div hidden={tab !== 'buy'}>
          <div className="rs-title">
            <div>
              <h1>Buy resale now or rent while waiting?</h1>
              <p>
                Compare BTO and Sale of Balance Flats (SBF) with a resale flat. All amounts in Singapore
                dollars.
              </p>
            </div>
            <button onClick={() => select(v.town, v.room)}>Reset inputs</button>
          </div>
          <div className="rs-columns">
            <div>
              <section className="rs-card">
                <h2>1. Your resale alternative</h2>
                <div className="rs-pair">
                  <label>
                    HDB town
                    <select value={v.town} id="town" onChange={(e) => select(e.target.value, v.room)}>
                      {[...towns, 'Other'].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Flat type
                    <select value={v.room} id="room" onChange={(e) => select(v.town, +e.target.value)}>
                      {[2, 3, 4, 5, 0].map((k) => (
                        <option value={k} key={k}>
                          {k ? k + '-room' : 'Other'}
                        </option>
                      ))}
                    </select>
                  </label>
                  {field('resale', 'Resale price', 'Enter price')}
                  {field('rent', 'Monthly rent', 'Enter rent')}
                  {field('move', 'Months until resale move-in')}
                  {field('owner', 'Monthly ownership cost')}
                </div>
                <p>
                  Q3 2026 town medians: resale {bench?.resale ? money(bench.resale) : 'unavailable'} ·
                  whole-flat rent {bench?.rent ? money(bench.rent) : 'unavailable'}. Replace these with your
                  actual numbers. Changing town or type resets inputs.
                </p>
                {note && <p className="rs-note">{note}</p>}
                <p>
                  Ownership cost: average interest and other non-recoverable expenses while the other option
                  still rents. Exclude principal. Default 0 means excluded.
                </p>
                <Source>
                  {link(links.resale, 'HDB resale medians')} · {link(links.rent, 'HDB rents')} ·{' '}
                  <Link
                    to={
                      '/value-finder?type=HDB&scope=below' +
                      (v.town !== 'Other' ? '&area=' + encodeURIComponent(v.town) : '')
                    }
                  >
                    Browse resale examples →
                  </Link>
                </Source>
              </section>
              <section className="rs-card">
                <h2>2. Your new-flat scenarios</h2>
                <p>
                  Enter gross prices if known. Leave blank to find your price ceiling. All move-in months are
                  editable examples, not delivery forecasts.
                </p>
                <div className="rs-pair">
                  {field('bto', 'BTO price', 'Unknown')}
                  {field('bMove', 'Months until BTO move-in')}
                  {field('sbf', 'SBF price', 'Unknown')}
                  {field('sMove', 'Months until SBF move-in')}
                </div>
                <p>
                  Count from today through application, selection, keys and renovation. Add extra time if you
                  might need another ballot.
                </p>
                <details>
                  <summary>Grants, renovation &amp; other costs</summary>
                  <div className="rs-pair">
                    {field('grant', 'Resale grants')}
                    {field('cost', 'Resale one-off costs')}
                    {field('bGrant', 'BTO grants')}
                    {field('bCost', 'BTO one-off costs')}
                    {field('sGrant', 'SBF grants')}
                    {field('sCost', 'SBF one-off costs')}
                  </div>
                  <p>
                    Include renovation, stamp duties, legal fees, moving expenses and levies if applicable.
                    Enter eligible grants only once.
                  </p>
                </details>
              </section>
            </div>
            <section id="decision" aria-live="polite" className="rs-card">
              <Decision v={v} />
            </section>
          </div>
          <section className="rs-card">
            <h2>
              Evidence for {v.town} · {v.room ? v.room + '-room' : 'other flat types'}
            </h2>
            <div className="rs-pair">
              <div>
                <b>2026 BTO launches</b>
                {history.map((x) => (
                  <p key={x.name + x.size}>
                    {x.name} · {x.size} m² · {money(x.low)} – {money(x.high)} before grants · {x.wait} months
                    from selection. {link(btoLink(x.launch), 'HDB')}
                  </p>
                ))}
                {!history.length && <p>No matching historical range here.</p>}
              </div>
              <div>
                <b>February 2026 SBF</b>
                {rate ? (
                  <p>
                    {rate.town} · {rate.flat}: {rate.units} flats, {rate.apps} applicants. First-timer family
                    rate: {rate.first}. Not your personal ballot odds. {link(links.sbfdata, 'HDB')}
                  </p>
                ) : (
                  <p>No matching rate in the covered table.</p>
                )}
                <button onClick={() => show('supply')}>See 2027 supply →</button>
              </div>
            </div>
          </section>
          <section className="rs-card">
            <h2>What could change the result?</h2>
            <p>
              This compares price less grants, one-off costs, rent and the earlier owner’s carrying costs up to
              the later move-in date for each pair. It assumes constant rent and a successful application. It is
              not a forecast of wealth, cash needed at signing or loan approval. CPF opportunity cost, future
              home values, resale restrictions and the remaining lease are not priced in.
            </p>
            <p>
              Check your HFE letter, available cash, grant eligibility and flat-specific minimum occupation
              period. Plus and Prime flats can have resale restrictions and subsidy recovery.{' '}
              {link(links.classes, 'HDB classifications')} · {link(links.hfe, 'Buying a new flat')}
            </p>
          </section>
        </div>
        {tab === 'supply' && <NewFlats choice={v} select={select} />}
        {tab === 'land' && <Land />}
      </div>
    </div>
  )
}
