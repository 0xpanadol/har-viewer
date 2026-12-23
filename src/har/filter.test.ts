import { describe, expect, it } from 'vitest'
import { computeFacets, countValues, FACET_VALUES } from './facets'
import {
  applyTimeWindow,
  compileMatcher,
  countActiveFilters,
  EMPTY_CRITERIA,
  filterEntries,
  parseByteSize,
  pinFirst,
  sortEntries,
  type FilterCriteria,
} from './filter'
import { entry } from './test-utils'

const entries = [
  entry(0, { method: 'GET', url: 'https://a.com/api/users', status: 200, time: 120, size: 2048 }),
  entry(1, {
    method: 'POST',
    url: 'https://a.com/api/login',
    status: 401,
    time: 900,
    size: 64,
    requestBody: '{"password":"x"}',
  }),
  entry(2, {
    method: 'GET',
    url: 'https://cdn.b.com/app.js',
    status: 200,
    mime: 'application/javascript',
    time: 40,
    size: 90_000,
  }),
  entry(3, {
    method: 'GET',
    url: 'https://a.com/health',
    status: 503,
    time: 3000,
    size: 10,
    responseHeaders: [{ name: 'x-trace', value: 'abc123' }],
  }),
]

describe('filterEntries', () => {
  it('shows requests with a note, a pin, or either', () => {
    const marks = { notes: { 1: { text: 'Token expired?' } }, pinned: new Set([1, 2]) }
    const ids = (c: Partial<FilterCriteria>) =>
      filterEntries(entries, { ...EMPTY_CRITERIA, ...c }, marks).map((e) => e.id)
    expect(ids({ marks: ['note'] })).toEqual([1])
    expect(ids({ marks: ['pin'] })).toEqual([1, 2])
    expect(ids({ marks: ['note', 'pin'], methods: ['GET'] })).toEqual([2])
    expect(countActiveFilters({ ...EMPTY_CRITERIA, marks: ['note', 'pin'] })).toBe(1)
  })

  it('finds what notes say, unless only headers or bodies are searched', () => {
    const marks = { notes: { 1: { text: 'Token expired?' } }, pinned: new Set<number>() }
    const ids = (c: Partial<FilterCriteria>) =>
      filterEntries(entries, { ...EMPTY_CRITERIA, query: 'expired', ...c }, marks).map((e) => e.id)
    expect(ids({})).toEqual([1])
    expect(ids({ scope: 'all' })).toEqual([1])
    expect(ids({ scope: 'body' })).toEqual([])
    expect(ids({ negate: true })).toEqual([0, 2, 3])
  })

  it('returns everything for empty criteria', () => {
    expect(filterEntries(entries, EMPTY_CRITERIA)).toHaveLength(4)
  })

  it('ORs values within a facet and ANDs across facets', () => {
    const result = filterEntries(entries, { ...EMPTY_CRITERIA, statuses: ['4xx', '5xx'], methods: ['GET'] })
    expect(result.map((e) => e.id)).toEqual([3])
  })

  it('filters by domain, duration and size ranges', () => {
    expect(filterEntries(entries, { ...EMPTY_CRITERIA, domains: ['a.com'] })).toHaveLength(3)
    expect(
      filterEntries(entries, { ...EMPTY_CRITERIA, minTime: 100, maxTime: 1000 }).map((e) => e.id),
    ).toEqual([0, 1])
    expect(filterEntries(entries, { ...EMPTY_CRITERIA, minSize: 1024 }).map((e) => e.id)).toEqual([0, 2])
  })

  it('leaves out hidden values, also when others of the same facet are picked', () => {
    const ids = (c: Partial<FilterCriteria>) =>
      filterEntries(entries, { ...EMPTY_CRITERIA, ...c }).map((e) => e.id)
    expect(ids({ hidden: { domains: ['cdn.b.com'] } })).toEqual([0, 1, 3])
    expect(ids({ hidden: { domains: ['cdn.b.com'], statuses: ['4xx'] } })).toEqual([0, 3])
    expect(ids({ methods: ['GET'], hidden: { methods: ['POST'], kinds: ['js'] } })).toEqual([0, 3])
    expect(ids({ domains: ['a.com'], hidden: { domains: ['a.com'] } })).toEqual([])
  })

  it('finds and filters GraphQL operations by name', () => {
    const ask = (id: number, query: string) => entry(id, { requestBody: JSON.stringify({ query }) })
    const mixed = [entry(0), ask(1, 'query Cart { a }'), ask(2, 'mutation AddToCart { a }')]
    const ids = (c: Partial<FilterCriteria>) =>
      filterEntries(mixed, { ...EMPTY_CRITERIA, ...c }).map((e) => e.id)
    expect(ids({ query: 'mutation add' })).toEqual([2])
    expect(ids({ operations: ['Cart'] })).toEqual([1])
    expect(ids({ hidden: { operations: ['Cart'] } })).toEqual([0, 2])
    expect(computeFacets(mixed).operations).toEqual([
      { value: 'AddToCart', count: 1 },
      { value: 'Cart', count: 1 },
    ])
    expect(sortEntries(mixed, { column: 'url', direction: 'asc' }).map((e) => e.id)).toEqual([0, 2, 1])
  })

  it('takes a URL to be the same whatever its query', () => {
    const calls = ['/poll?t=1', '/poll?t=2', '/poll/x', '/poll#a'].map((path, i) =>
      entry(i, { url: `https://a.com${path}` }),
    )
    const poll = FACET_VALUES.urls(calls[0]!)
    expect(poll).toBe('a.com/poll')
    expect(filterEntries(calls, { ...EMPTY_CRITERIA, urls: [poll] }).map((e) => e.id)).toEqual([0, 1, 3])
    expect(filterEntries(calls, { ...EMPTY_CRITERIA, hidden: { urls: [poll] } }).map((e) => e.id)).toEqual([
      2,
    ])
    expect(countValues(calls, 'urls', [poll, 'a.com/gone'])).toEqual([
      { value: poll, count: 3 },
      { value: 'a.com/gone', count: 0 },
    ])
  })

  it('searches the selected scope and supports negation', () => {
    expect(filterEntries(entries, { ...EMPTY_CRITERIA, query: 'api' }).map((e) => e.id)).toEqual([0, 1])
    expect(
      filterEntries(entries, { ...EMPTY_CRITERIA, query: 'api', negate: true }).map((e) => e.id),
    ).toEqual([2, 3])
    expect(filterEntries(entries, { ...EMPTY_CRITERIA, query: 'abc123' })).toHaveLength(0)
    expect(
      filterEntries(entries, { ...EMPTY_CRITERIA, query: 'abc123', scope: 'headers' }).map((e) => e.id),
    ).toEqual([3])
    expect(
      filterEntries(entries, { ...EMPTY_CRITERIA, query: 'password', scope: 'body' }).map((e) => e.id),
    ).toEqual([1])
  })

  it('finds requests by why they failed', () => {
    const failed = [entry(0), entry(1, { status: 0, error: 'net::ERR_NAME_NOT_RESOLVED' })]
    expect(filterEntries(failed, { ...EMPTY_CRITERIA, query: 'name_not' }).map((e) => e.id)).toEqual([1])
  })

  it('treats an invalid regex as plain text instead of throwing', () => {
    expect(filterEntries(entries, { ...EMPTY_CRITERIA, query: 'api/(', useRegex: true })).toHaveLength(0)
    expect(filterEntries(entries, { ...EMPTY_CRITERIA, query: 'users|login', useRegex: true })).toHaveLength(
      2,
    )
  })
})

describe('compileMatcher', () => {
  it('is case-insensitive', () => {
    expect(compileMatcher('HeLLo', false)?.('say hello')).toBe(true)
    expect(compileMatcher('^say', true)?.('SAY hi')).toBe(true)
  })
})

describe('sorting and pinning', () => {
  it('puts requests that have nothing there last, in either direction', () => {
    const failed = [
      entry(0),
      entry(1, { status: 0, error: 'net::ERR_FAILED' }),
      entry(2, { status: 0, error: 'net::ERR_ABORTED' }),
    ]
    const ids = (direction: 'asc' | 'desc') =>
      sortEntries(failed, { column: 'error', direction }).map((e) => e.id)
    expect(ids('asc')).toEqual([2, 1, 0])
    expect(ids('desc')).toEqual([1, 2, 0])
  })

  it('sorts priorities by how urgent they are, whatever the browser calls them', () => {
    const recorded = ['High', 'VeryLow', 'Normal', undefined, 'VeryHigh', 'low']
    const entries = recorded.map((_priority, id) => entry(id, { extra: { _priority } }))
    const sorted = sortEntries(entries, { column: 'priority', direction: 'desc' })
    expect(sorted.map((e) => e.priority)).toEqual(['Highest', 'High', 'Medium', 'Low', 'Lowest', ''])
  })

  it('sorts with a stable id tiebreak', () => {
    const byTime = sortEntries(entries, { column: 'time', direction: 'desc' })
    expect(byTime.map((e) => e.id)).toEqual([3, 1, 0, 2])
    expect(sortEntries(entries, { column: null, direction: 'asc' })).toBe(entries)
  })

  it('floats pinned entries to the top preserving order', () => {
    expect(pinFirst(entries, new Set([3, 1])).map((e) => e.id)).toEqual([1, 3, 0, 2])
  })
})

describe('applyTimeWindow', () => {
  it('keeps entries whose start offset falls inside the window', () => {
    const timed = [entry(0, { start: 0 }), entry(1, { start: 500 }), entry(2, { start: 1500 })]
    const start = timed[0]!.startTime
    expect(applyTimeWindow(timed, [400, 1000], start).map((e) => e.id)).toEqual([1])
    expect(applyTimeWindow(timed, null, start)).toBe(timed)
  })
})

describe('helpers', () => {
  it('parses human byte sizes', () => {
    expect(parseByteSize('250')).toBe(250)
    expect(parseByteSize('10kb')).toBe(10_240)
    expect(parseByteSize('1.5 MB')).toBe(1_572_864)
    expect(parseByteSize('abc')).toBeNull()
  })

  it('counts active filter groups', () => {
    expect(countActiveFilters(EMPTY_CRITERIA)).toBe(0)
    expect(
      countActiveFilters({
        ...EMPTY_CRITERIA,
        query: 'x',
        methods: ['GET', 'POST'],
        minTime: 10,
        timeWindow: [0, 1],
      }),
    ).toBe(4)
  })
})
