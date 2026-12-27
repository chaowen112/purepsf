type Option = { price: number | null; month: number; grant: number; fees: number }
export function compare(buy: Option & { price: number }, wait: Option, rent: number, owner: number) {
  for (const p of [buy, wait]) {
    if (
      !Number.isInteger(p.month) ||
      p.month < 0 ||
      p.month > 300 ||
      (p.price !== null && (!Number.isFinite(p.price) || p.price <= 0 || p.grant > p.price))
    )
      throw Error('Check the prices, grants and move-in months.')
  }
  if (![rent, owner, buy.grant, buy.fees, wait.grant, wait.fees].every((v) => Number.isFinite(v) && v >= 0))
    throw Error('Enter non-negative amounts.')
  const delta = wait.month - buy.month
  const extraRent = delta * rent
  const netMonth = rent - owner
  const grossRoom = buy.price - buy.grant + buy.fees + wait.grant - wait.fees
  const ceiling = grossRoom - delta * netMonth
  const saving = wait.price === null ? null : ceiling - wait.price
  const margin = wait.price === null ? null : grossRoom - wait.price
  const limit = margin !== null && netMonth > 0 ? Math.floor(buy.month + margin / netMonth) : null
  const breakRent = margin !== null && delta > 0 ? owner + margin / delta : null
  const horizon = Math.max(buy.month, wait.month)
  const resaleTotal = buy.price - buy.grant + buy.fees + rent * buy.month + owner * (horizon - buy.month)
  const waitTotal =
    wait.price === null
      ? null
      : wait.price - wait.grant + wait.fees + rent * wait.month + owner * (horizon - wait.month)
  return { ceiling, extraRent, saving, breakRent, limit, resaleTotal, waitTotal, delta, netMonth }
}
export function landRate(tender: number, gfa: number) {
  if (!(tender > 0 && gfa > 0 && Number.isFinite(tender) && Number.isFinite(gfa)))
    throw Error('Missing land price or GFA')
  return (tender / gfa) * 0.09290304
}
