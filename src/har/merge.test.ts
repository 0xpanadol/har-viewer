import { describe, expect, it } from 'vitest'
import { mergeLog } from './merge'
import { toEntries } from './parse'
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

  it('keeps pages apart that have the same id in both captures', () => {
    const pages = (...ids: string[]) => ids.map((id) => ({ id, title: `https://x.com/${id}` }))
    const log = { entries: [], pages: pages('page_1', 'page_1-2') }
    const added = {
      pages: pages('page_1', 'page_2'),
      entries: [
        harEntry({ page: 'page_1', start: 1 }),
        harEntry({ page: 'page_2', start: 2 }),
        harEntry({ page: 'elsewhere', start: 3 }),
      ],
    }
    const merged = mergeLog(log, [entry(0, { page: 'page_1' })], added)
    expect(merged.log.pages?.map((p) => p.id)).toEqual(['page_1', 'page_1-2', 'page_1-3', 'page_2'])
    expect(merged.entries.map((e) => e.page)).toEqual(['page_1', 'page_1-3', 'page_2', ''])
    // The log is what gets saved, so its requests have to refer to the new id as well.
    expect(toEntries(merged.log).map((e) => e.page)).toEqual(['page_1', 'page_1-3', 'page_2', ''])
    expect(added.entries[0]!.pageref).toBe('page_1')
  })

  it('merges into a capture whose requests were all deleted', () => {
    const merged = mergeLog({ entries: [], pages: [] }, [], { entries: [harEntry()] })
    expect(merged.entries.map((e) => e.id)).toEqual([0])
  })
})
