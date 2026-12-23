import { describe, expect, it } from 'vitest'
import { lastUpTo } from './search-sorted'

describe('lastUpTo', () => {
  it('finds the last number that is not above the value', () => {
    const values = [2, 4, 4, 9]
    expect([1, 2, 3, 4, 8, 9, 10].map((value) => lastUpTo(values, value))).toEqual([-1, 0, 0, 2, 2, 3, 3])
    expect(lastUpTo([], 1)).toBe(-1)
  })
})
