import { describe, expect, it } from 'vitest'
import { tickCountFor, tickStep, ticksBetween } from './ticks'

describe('ticks', () => {
  it('are a round distance apart', () => {
    expect(tickStep(1000, 8)).toBe(200)
    expect(tickStep(740, 8)).toBe(100)
    expect(tickStep(3100, 8)).toBe(500)
    expect(tickStep(7300, 8)).toBe(1000)
    expect(tickStep(1.3, 8)).toBeCloseTo(0.2)
  })

  it('are never more than asked for, apart from the one at the start', () => {
    for (let length = 1; length < 1e6; length *= 1.37)
      expect(ticksBetween(0, length, tickStep(length, 6)).length).toBeLessThanOrEqual(7)
  })

  it('cover both ends', () => {
    expect(ticksBetween(0, 1000, 500)).toEqual([0, 500, 1000])
    expect(ticksBetween(0.1 + 0.2, 0.7, 0.1).map((t) => t.toFixed(1))).toEqual([
      '0.3',
      '0.4',
      '0.5',
      '0.6',
      '0.7',
    ])
  })

  it('stay on round numbers when the scale does not start on one', () => {
    expect(ticksBetween(1234, 1301, 20)).toEqual([1240, 1260, 1280, 1300])
    expect(ticksBetween(11, 19, 20)).toEqual([])
  })

  it('leave room for their labels', () => {
    expect(tickCountFor(100)).toBe(2)
    expect(tickCountFor(360)).toBe(5)
    expect(tickCountFor(2000)).toBe(8)
  })
})
