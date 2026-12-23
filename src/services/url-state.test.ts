import { describe, expect, it, vi } from 'vitest'
import { EMPTY_CRITERIA } from '@/har/filter'
import { decodeCriteria, encodeCriteria } from './url-state'

vi.mock('@/store', () => ({ useAppStore: {} }))

const { timeWindow: _notShared, ...shared } = EMPTY_CRITERIA

describe('filters in the page address', () => {
  it('come back the same', () => {
    const criteria = {
      ...shared,
      query: 'a&b=c #1',
      useRegex: true,
      scope: 'body' as const,
      pages: ['page_2', '', 'a,b'],
      kinds: ['fetch', 'doc'],
      statuses: ['4xx'],
      operations: ['Cart', '{ me, posts }'],
      urls: ['x.com/a,b', 'x.com/c&d'],
      marks: ['note' as const],
      hidden: { domains: ['ads.com', 'x.net:8080'], urls: ['x.com/ping'], kinds: ['img'] },
      minTime: 0,
      maxSize: 1024,
    }
    expect(decodeCriteria(encodeCriteria({ ...criteria, timeWindow: null }))).toEqual(criteria)
  })

  it('are readable, and left out when unused', () => {
    expect(encodeCriteria(EMPTY_CRITERIA)).toBe('')
    expect(encodeCriteria({ ...EMPTY_CRITERIA, kinds: ['fetch'], hidden: { domains: ['ads.com'] } })).toBe(
      'k=fetch&-d=ads.com',
    )
  })

  it('still open links from before kinds and hiding', () => {
    expect(decodeCriteria('#q=api&m=GET%2CPOST&s=4xx')).toEqual({
      ...shared,
      query: 'api',
      methods: ['GET', 'POST'],
      statuses: ['4xx'],
    })
    expect(decodeCriteria('')).toBeNull()
  })
})
