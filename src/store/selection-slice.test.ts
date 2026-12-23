import { describe, expect, it } from 'vitest'
import { idsBetween } from './selection-slice'

describe('idsBetween', () => {
  const rows = [7, 2, 9, 4, 1].map((id) => ({ id }))

  it('covers the rows as they are listed, in either direction', () => {
    expect(idsBetween(rows, 2, 4)).toEqual([2, 9, 4])
    expect(idsBetween(rows, 4, 2)).toEqual([2, 9, 4])
    expect(idsBetween(rows, 9, 9)).toEqual([9])
  })

  it('is empty when a row is no longer listed', () => {
    expect(idsBetween(rows, 3, 4)).toEqual([])
    expect(idsBetween(rows, 4, 3)).toEqual([])
  })
})
