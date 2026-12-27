import test from 'node:test'
import assert from 'node:assert/strict'
import { findMatches, readFilters } from '../src/lib/valueFinder.ts'

const row = {
  id: 2,
  name: 'Example',
  area: 'Bedok',
  type: 'HDB',
  lease: 65,
  tier: 'robust',
  gap: -6,
  trend: 1.4,
  newlyLower: false,
  matched: 12,
  total: 15,
  below: 10,
  sales: [
    ['2026-11', 820000, 110, -4.5, '5 ROOM', 51],
    ['2026-09', 510000, 70, -3, '3 ROOM', 31],
  ],
}
const run = (query, items = [row]) => findMatches(items, readFilters(new URLSearchParams(query)), '2026-12')

test('price, size, flat and activity refer to the same observed resale', () => {
  assert.equal(run('max=600000&min=1000').length, 0)
  assert.equal(run('max=600000&flat=5+ROOM').length, 0)
  assert.equal(run('max=600000&recent=3').length, 0)
  const hit = run('max=820000&min=1100&flat=5+ROOM&recent=3&lease=65')[0]
  assert.equal(hit.example[1], 820000)
  assert.equal(hit.example[5], 51)
  assert.equal(hit.count, 1)
  assert.equal(run('lease=66').length, 0)
  assert.equal(run('lease=66', [{ ...row, lease: null }]).length, 0)
  assert.equal(run('lease=66', [{ ...row, lease: 'FH' }]).length, 1)
})
test('never rank limited evidence as a discount or unknown trends as positive', () => {
  const weak = { ...row, tier: 'limited', gap: null, trend: null }
  assert.equal(run('', [weak]).length, 0)
  assert.equal(run('scope=below', [weak]).length, 0)
  assert.equal(run('scope=limited', [weak]).length, 1)
  assert.equal(run('rising=1', [{ ...row, trend: null }]).length, 0)
  assert.equal(run('rising=1', [{ ...row, trend: -2 }]).length, 0)
  assert.equal(run('scope=new', [{ ...row, tier: 'below', newlyLower: true }]).length, 1)
})
test('top pick remains the largest discount in each group', () => {
  const rows = [
    row,
    { ...row, id: 3, gap: -7, matched: 10 },
    { ...row, id: 4, area: 'Tampines' },
    { ...row, id: 5, type: 'EC' },
  ]
  assert.deepEqual(
    run('leaders=1&sort=sample', rows).map((r) => r.project.id),
    [3, 4, 5],
  )
  assert.equal(readFilters(new URLSearchParams('scope=limited&leaders=1')).leaders, false)
})

test('area, type, sample filters and ordering', () => {
  assert.equal(run('area=Woodlands').length, 0)
  assert.equal(run('type=EC').length, 0)
  assert.equal(run('scope=consistent', [{ ...row, tier: 'below' }]).length, 0)
  assert.equal(run('scope=consistent').length, 1)
  assert.equal(run('scope=below', [row, { ...row, id: 3, gap: -9 }])[0].project.id, 3)
  assert.equal(run('sort=sample', [row, { ...row, id: 3, matched: 20 }])[0].project.id, 3)
  assert.equal(readFilters(new URLSearchParams('max=-2&min=NaN&scope=nope')).scope, 'robust')
})
