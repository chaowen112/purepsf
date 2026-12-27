import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { fetchRelativeValue, type ProjectSummary, type RelativeValue, type SaleValue } from '../api'

const money = (n: number) => `S$${Math.round(n).toLocaleString('en-SG')}`
const gap = (n: number) => n === 0 ? 'Same price per sq ft' : `${Math.abs(n).toFixed(1)}% ${n < 0 ? 'lower' : 'higher'}`
const month = (s: string) => new Date(`${s}-01T00:00:00Z`).toLocaleDateString('en-GB', {
  month: 'short', year: 'numeric', timeZone: 'UTC',
})

function IndividualSales({ sales }: { sales: SaleValue[] }) {
  const [params] = useSearchParams()
  const requested = params.get('sale')
  const initial = sales.findIndex(s => String(s.id) === requested)
  const [index, setIndex] = useState(Math.max(0, initial))
  const sale = sales[index]
  return (
    <details open={initial >= 0} className="mt-3 border-t border-slate-200 pt-2">
      <summary className="cursor-pointer py-1 text-sm font-medium text-blue-700 focus-visible:outline-blue-600">
        {requested && initial < 0 ? 'Selected sale unavailable. See other sales' : 'Compare individual sales'}
      </summary>
      <label className="mt-2 block text-xs text-slate-600">
        Select a resale here
        <select className="mt-1 block w-full min-w-0 rounded-md border border-slate-300 bg-white px-1 py-2 text-sm text-slate-900"
          value={index} onChange={e => setIndex(Number(e.target.value))}>
          {sales.map((s, i) => (
            <option key={s.id} value={i}>{month(s.month)} · {s.sqm} m² · {money(s.price)}</option>
          ))}
        </select>
      </label>
      <output className="mt-2 block text-xs leading-5 text-slate-600" aria-live="polite">
        {sale.flat ? `${sale.flat} · ` : ''}{sale.sqm} m² · Floor {sale.floor} · {money(sale.price)}
        <span className="mt-2 grid grid-cols-2 gap-2 rounded-md bg-slate-50 p-2">
          <span>This sale<strong className="block text-base text-slate-900">{money(sale.psf)} <span className="text-xs font-normal">psf</span></strong></span>
          <span>Nearby sales<strong className="block text-base text-slate-900">{money(sale.nearby_psf)} <span className="text-xs font-normal">psf</span></strong></span>
        </span>
        <strong className="mt-1 block text-sm text-slate-800">{gap(sale.gap_pct)}{sale.gap_pct !== 0 && ' per sq ft at the time'}</strong>
      </output>
    </details>
  )
}

const missing = {
  limited: 'Not enough similar sales nearby for an overall comparison.',
  no_sales: 'No recent resales here to compare.',
  no_location: 'Location unavailable. Nearby prices can’t be compared.',
  unsupported: 'No comparison for this property type yet.',
}

function Result({ data, hdb }: { data: RelativeValue; hdb: boolean }) {
  const { direction, gap_pct: pct } = data
  const neutral = direction === 'similar'
  const tone = neutral ? 'text-slate-800' : direction === 'below' ? 'text-teal-800' : 'text-amber-800'
  return <>
    {data.status === 'ok' && pct != null ? (
      <>
        <p className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${tone}`}>
          {neutral ? 'About the same' : `${gap(pct)} per sq ft`}
        </p>
        <p className="mt-1 text-sm leading-5 text-slate-700">
          {neutral ? `Resales here were priced about the same as similar ${hdb ? 'flats' : 'homes'} nearby, per sq ft.` :
            `Compared with similar ${hdb ? 'flats' : 'homes'} sold nearby around the same time.`}
        </p>
        <p className="mt-2 text-xs leading-5 text-slate-600">
          <strong className="text-slate-800">{data.matched} of {data.total}</strong> resales here could be compared.
        </p>
      </>
    ) : data.status !== 'ok' && <p className="mt-1 text-sm leading-5 text-slate-700">{missing[data.status]}</p>}
    {data.status === 'limited' && data.matched > 0 && <p className="mt-2 text-xs text-slate-600">{data.matched} individual resales can still be compared.</p>}
    {data.status !== 'unsupported' && <p className="text-xs leading-5 text-slate-500">{month(data.since)} – {month(data.through)}</p>}
    {!!data.sales?.length && <>
      <IndividualSales sales={data.sales} />
      <p className="mt-2 text-xs leading-4 text-slate-500">Past sales, not a valuation of a specific unit.</p>
    </>}
  </>
}

export default function RelativeValueCard({ project }: { project: ProjectSummary }) {
  const [value, setValue] = useState<RelativeValue | null>(null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setError(false)
    setValue(null)
    fetchRelativeValue(project.id, controller.signal).then(data => {
      if (!controller.signal.aborted) setValue(data)
    }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [project.id, retry])

  return (
    <section id="relative-value" aria-labelledby="rv-heading" aria-busy={!value && !error}
      className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
      <h2 id="rv-heading" className="text-sm font-semibold text-slate-900">Relative Value</h2>
      {error ? (
        <p className="mt-2 text-sm text-slate-600" role="alert">Comparison unavailable right now.{' '}
          <button type="button" className="text-blue-700 underline" onClick={() => setRetry(n => n + 1)}>Retry</button>
        </p>
      ) : value ? <Result data={value} hdb={project.source === 'HDB'} /> :
        <p className="mt-1 text-sm text-slate-500" role="status">Checking similar sales nearby…</p>}
    </section>
  )
}
