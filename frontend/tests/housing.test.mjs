import test from 'node:test'
import assert from 'node:assert/strict'
import { compare, landRate } from '../src/lib/housing.ts'
const buy = { price: 670000, month: 3, grant: 0, fees: 0 }
const wait = { price: 500000, month: 48, grant: 0, fees: 0 }
test('only incremental rent counts in the difference; price can be unknown', () => {
  const a = compare(buy, wait, 3500, 0)
  assert.equal(a.ceiling, 512500)
  assert.equal(a.saving, 12500)
  assert.equal(a.extraRent, 157500)
  assert.equal(a.breakRent, 170000 / 45)
  assert.equal(a.limit, 51)
  assert.equal(compare(buy, { ...wait, price: null }, 3500, 0).saving, null)
  assert.equal(compare(buy, { ...wait, price: null }, 3500, 0).ceiling, 512500)
})
test('grants, fees, earlier occupancy and symmetric move-in costs', () => {
  const a = compare({ ...buy, grant: 45000, fees: 30000 }, { ...wait, grant: 12000, fees: 20000 }, 3000, 500)
  assert.equal(a.ceiling, 534500)
  assert.equal(a.saving, 34500)
  const rev = compare(wait, buy, 3000, 500)
  assert.equal(rev.saving, -compare(buy, wait, 3000, 500).saving)
  assert.equal(compare(buy, wait, 0, 0).limit, null)
  assert.equal(compare(buy, { ...wait, month: 3 }, 3000, 0).breakRent, null)
  assert.equal(compare(buy, { ...wait, month: 3, price: 670000 }, 3000, 0).saving, 0)
  assert.throws(() => compare(buy, { ...wait, month: -5 }, 3000, 0))
  assert.throws(() => compare(buy, wait, -1, 0))
  assert.throws(() => compare({ ...buy, grant: 800000 }, wait, 0, 0))
})
test('land per sq ft of permissible gross floor area, not site area', () => {
  assert.equal(Math.round(landRate(142258000, 8805)), 1501)
  assert.equal(Math.round(landRate(163903000, 18457)), 825)
  assert.throws(() => landRate(1, 0))
})

import { readFileSync } from 'node:fs'
test('published figures, linked sales and missing town medians', () => {
  const d = JSON.parse(readFileSync(new URL('../src/data/housing.json', import.meta.url), 'utf8'))
  assert.equal(new Set(d.awards.map((x) => x.date + x.site)).size, d.awards.length)
  assert.equal(d.awards.length, 88)
  assert.equal(d.awards.filter((x) => x.kind === 'EC').length, 17)
  assert.equal(d.awards.filter((x) => x.sale).length, 11)
  assert.equal(d.awards.filter((x) => x.nextBid).length, 17)
  assert.equal(d.awards.find((x) => x.parcel === 'Tampines E18').nextBid, 457520000)
  for (const x of d.future)
    assert.equal(
      x.mix.reduce((s, m) => s + m.count, 0),
      x.units,
    )
  for (const a of d.awards) {
    assert.ok(a.amount > 0 && a.buyer && a.gfa > 0 && a.bids > 0 && a.date <= d.asOf)
    if (a.sale) assert.ok(a.sale.start > a.date)
  }
  assert.equal(
    d.pipeline.reduce((s, x) => s + x.units, 0),
    4760,
  )
  assert.equal(
    d.future.reduce((s, x) => s + x.units, 0),
    4280,
  )
  assert.equal(new Set(d.bto.map((x) => x.name)).size, 20)
  assert.equal(d.towns.length, 104)
  assert.equal(d.towns.find((x) => x.town === 'Tampines' && x.room === 4).rent, 3500)
  assert.equal(d.towns.find((x) => x.town === 'Bukit Timah' && x.room === 4).resale, null)
  assert.equal(d.sbf.find((x) => x.town === 'Tampines' && x.room === 4).units, 45)
  for (const x of d.bto) assert.ok(x.low > 0 && x.high >= x.low && x.units > 0 && x.wait)
})
