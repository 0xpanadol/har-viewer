import { describe, expect, it } from 'vitest'
import { entry } from '@/har/test-utils'
import { scaleOf } from '@/lib/time-scale'
import { packLanes, packRows, placeBars } from './pack-lanes'

describe('packRows', () => {
  const spans = (...pairs: Array<[number, number]>) => pairs.map(([start, end]) => ({ start, end }))

  it('puts what overlaps on rows of its own', () => {
    const [a, b, c] = spans([0, 10], [5, 15], [10, 20])
    expect(packRows([a!, b!, c!], (s) => s)).toEqual([[a, c], [b]])
  })

  it('stops at ten rows', () => {
    const items = spans(...Array.from({ length: 30 }, (_, i): [number, number] => [i, 100 + i]))
    expect(packRows(items, (s) => s)).toHaveLength(10)
  })
})

it('has a lane per domain, in the order of their first requests', () => {
  const lanes = packLanes([
    entry(1, { url: 'https://b.com/', start: 50, status: 500 }),
    entry(2, { url: 'https://a.com/', start: 0 }),
    entry(3, { url: 'https://b.com/', start: 60 }),
  ])
  expect(lanes.map(({ host, count, errors, rows }) => [host, count, errors, rows.length])).toEqual([
    ['a.com', 1, 0, 1],
    ['b.com', 2, 1, 2],
  ])
})

describe('placeBars', () => {
  const START = Date.UTC(2026, 0, 1)
  const range = { start: START, end: START + 1000 }
  const row = [
    entry(1, { start: 0, time: 100 }),
    entry(2, { start: 4, time: 100 }),
    entry(3, { start: 6, time: 100, status: 404 }),
    entry(4, { start: 100, time: 200 }),
    entry(5, { start: 500, time: 0 }),
  ]
  const place = (selectedId: number | null = null, zoom?: { start: number; end: number }) =>
    placeBars(row, scaleOf(range, zoom), 100, selectedId)

  it('leaves out bars that look the same as the one before', () => {
    expect(place().map((bar) => bar.entry.id)).toEqual([1, 3, 4, 5])
    expect(place(2).map((bar) => bar.entry.id)).toEqual([1, 2, 3, 4, 5])
  })

  it('makes room for even the shortest', () => {
    expect(place().at(-1)).toMatchObject({ left: 50, width: 3, series: 'ok' })
  })

  it('cuts off what is not on the chart', () => {
    const bars = place(null, { start: START + 50, end: START + 150 })
    expect(bars.map((bar) => [bar.entry.id, Math.round(bar.left), Math.round(bar.width)])).toEqual([
      [1, 0, 50],
      [2, 0, 54],
      [3, 0, 56],
      [4, 50, 50],
    ])
  })
})
