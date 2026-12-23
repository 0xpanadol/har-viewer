import { describe, expect, it } from 'vitest'
import { mergeLog } from './merge'
import { entry, harEntry } from './test-utils'

describe('mergeLog', () => {
  it('orders all requests by time and numbers the added ones after the rest', () => {
    const existing = [entry(3, { start: 20 }), entry(8, { start: 40 })]
    const added = { entries: [harEntry({ start: 30 }), harEntry({ start: 10 }), harEntry({ start: 40 })] }
    const merged = mergeLog({ entries: [] }, existing, added)
    expect(merged.entries.map((e) => e.id)).toEqual([10, 3, 9, 8, 11])
    expect(merged.entries[1]).toBe(existing[0])
    expect(merged.log.entries).toEqual(merged.entries.map((e) => e.raw))
  })

  it('puts requests without a readable date last instead of leaving the rest unsorted', () => {
    const undated = { ...harEntry(), startedDateTime: 'yesterday' }
    const added = { entries: [undated, harEntry({ start: 10 }), harEntry({ start: 5 })] }
    const merged = mergeLog({ entries: [] }, [entry(0, { start: 7 })], added)
    expect(merged.entries.map((e) => e.id)).toEqual([3, 0, 2, 1])
  })

  it('merges into a capture whose requests were all deleted', () => {
    const merged = mergeLog({ entries: [], pages: [] }, [], { entries: [harEntry()] })
    expect(merged.entries.map((e) => e.id)).toEqual([0])
  })
})
