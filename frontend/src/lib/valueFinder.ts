export const scopes = {
  robust: 'Consistent value',
  consistent: 'Lower in both years',
  below: 'All below nearby',
  new: 'Newly lower',
  limited: 'Limited data',
}
export const kinds = ['HDB', 'EC', 'Condo'] as const
export type Sale = [
  month: string,
  price: number,
  sqm: number,
  gap: number,
  flat: string | null,
  saleId: number,
]
export type Property = {
  id: number
  name: string
  area: string
  type: (typeof kinds)[number]
  lease: number | 'FH' | null
  tier: 'robust' | 'consistent' | 'below' | 'limited'
  gap: number | null
  matched: number
  total: number
  below: number
  newlyLower: boolean
  trend: number | null
  yearGaps: [number | null, number | null]
  sales: Sale[]
}
export type Dataset = {
  asOf: string
  start: string
  mid: string
  end: string
  trendPeriod: string
  areas: string[]
  projects: Property[]
}
export type Match = { project: Property; example: Sale; count: number }
export const toFeet = (sqm: number) => sqm / 0.09290304
export const flatTypes = ['2 ROOM', '3 ROOM', '4 ROOM', '5 ROOM', 'EXECUTIVE']
export function readFilters(params: URLSearchParams) {
  const text = (name: string) => params.get(name) || ''
  const n = (name: string) => (/^\d{1,10}$/.test(text(name)) ? Number(text(name)) : 0)
  const scope = text('scope')
  return {
    area: text('area'),
    type: text('type'),
    flat: text('flat'),
    max: n('max'),
    min: n('min'),
    lease: n('lease'),
    recent: n('recent'),
    scope: Object.prototype.hasOwnProperty.call(scopes, scope) ? (scope as keyof typeof scopes) : 'robust',
    sort: text('leaders') === '1' && scope !== 'limited' ? 'discount' : text('sort') || 'discount',
    rising: text('rising') === '1',
    leaders: scope !== 'limited' && text('leaders') === '1',
  }
}
export type Filters = ReturnType<typeof readFilters>
const monthIndex = (s: string) => Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7))
export function findMatches(projects: Property[], f: Filters, end: string) {
  const rows: Match[] = []
  const cutoff = monthIndex(end) - f.recent
  for (const p of projects) {
    if ((f.area && f.area !== p.area) || (f.type && f.type !== p.type)) continue
    if (f.rising && (p.trend == null || p.trend <= 0)) continue
    if (f.lease && p.lease !== 'FH' && (p.lease == null || p.lease < f.lease)) continue
    if ((f.scope === 'limited') !== (p.tier === 'limited')) continue
    if (f.scope === 'robust' && p.tier !== 'robust') continue
    if (f.scope === 'consistent' && p.tier === 'below') continue
    if (f.scope === 'new' && !p.newlyLower) continue
    const hits = p.sales.filter(
      ([date, price, size, , flat]) =>
        (!f.max || price <= f.max) &&
        (!f.min || toFeet(size) >= f.min) &&
        (!f.flat || flat === f.flat) &&
        (!f.recent || monthIndex(date) > cutoff),
    )
    if (hits.length === 0) continue
    const example = f.sort === 'price' ? hits.reduce((x, y) => (x[1] <= y[1] ? x : y)) : hits[0]
    rows.push({ project: p, example, count: hits.length })
  }
  rows.sort((a, b) => {
    if (f.sort === 'price' && a.example[1] !== b.example[1]) return a.example[1] - b.example[1]
    if (
      (f.sort === 'recent' || (f.scope === 'limited' && f.sort === 'discount')) &&
      a.example[0] !== b.example[0]
    )
      return b.example[0].localeCompare(a.example[0])
    if (f.sort === 'sample' && a.project.matched !== b.project.matched)
      return b.project.matched - a.project.matched
    return (
      (a.project.gap ?? 0) - (b.project.gap ?? 0) ||
      b.project.matched - a.project.matched ||
      a.project.name.localeCompare(b.project.name)
    )
  })
  if (!f.leaders || f.scope === 'limited') return rows
  const used = new Set<string>()
  return rows.filter(({ project: p }) => {
    const key = p.area + ':' + p.type
    if (used.has(key)) return false
    used.add(key)
    return true
  })
}
