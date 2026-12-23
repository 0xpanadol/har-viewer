import { describe, expect, it } from 'vitest'
import { captureStats, diffCaptures, diffGeneral, diffHeaders, diffQuery, hasChanged } from './compare'
import { profilePerformance, summarize } from './metrics'
import { buildInitiatorTree, initiatorDetail, initiatorLabel } from './initiators'
import { detectIssues, type IssueCheck } from './issues'
import {
  captureRange,
  entryStatusGroup,
  growRange,
  normalizeLog,
  resourceType,
  statusGroup,
  toEntries,
} from './parse'
import { createSampleLog } from './sample'
import { entry, harEntry } from './test-utils'
import { phaseSegments } from './timings'
import type { Entry, HarEntry } from './types'
import { validateHar } from './validate'

describe('parse', () => {
  it('accepts a document or a bare log and rejects non-HAR JSON', () => {
    const log = { entries: [] }
    expect(normalizeLog({ log })).toBe(log)
    expect(normalizeLog(log)).toBe(log)
    expect(() => normalizeLog({ foo: 1 })).toThrow(/log.entries/)
  })

  it('maps status codes to groups', () => {
    expect(statusGroup(0)).toBe('failed')
    expect(statusGroup(204)).toBe('2xx')
    expect(statusGroup(304)).toBe('3xx')
    expect(statusGroup(599)).toBe('5xx')
  })

  it.each([
    ['image/svg+xml', 'img'],
    ['image/svg+xml; charset=utf-8', 'img'],
    ['image/png', 'img'],
    ['application/xhtml+xml', 'html'],
    ['application/rss+xml', 'xml'],
    ['text/xml', 'xml'],
    ['application/ld+json', 'json'],
    ['text/javascript', 'js'],
    ['application/x-www-form-urlencoded', 'form'],
    ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx'],
    ['application/x-protobuf', 'x-protobuf'],
    ['application/pdf', 'pdf'],
  ])('labels %s as %s', (mime, label) => {
    expect(resourceType(harEntry({ mime }))).toBe(label)
  })

  it('restores stable ids only when they align with the entries', () => {
    const log = createSampleLog()
    const ids = log.entries.map((_, i) => i * 10)
    expect(toEntries(log, ids)[3]!.id).toBe(30)
    expect(toEntries(log, [1, 2])[3]!.id).toBe(3)
  })

  it('computes the capture range without spreading large arrays', () => {
    const first = entry(0, { time: 5 })
    const many = Array.from({ length: 200_000 }, (_, i) => ({ ...first, startTime: first.startTime + i }))
    expect(captureRange(many)).toEqual({ start: first.startTime, end: first.startTime + 199_999 + 5 })
  })

  it('handles pending status group and grows range incrementally', () => {
    const e = entry(1, { start: 100, time: 50, status: 0 })
    expect(entryStatusGroup(e)).toBe('failed')
    expect(entryStatusGroup({ ...e, pending: true })).toBe('pending')
    const r1 = growRange({ start: 0, end: 0 }, e)
    expect(r1).toEqual({ start: e.startTime, end: e.startTime + 50 })
    const e2 = entry(2, { start: 200, time: 30 })
    expect(growRange(r1, e2)).toEqual({ start: e.startTime, end: e2.startTime + 30 })
  })
})

describe('transferred bytes', () => {
  // What Chrome exports for HTTP/2 and HTTP/3: no body size, the real total in `_transferSize`.
  const http2 = { size: 9000, bodySize: -1, transferSize: 2500 }

  it('uses the total Chrome reports over the sizes it may leave out', () => {
    expect(entry(0, http2).transferSize).toBe(2500)
    expect(entry(0, { bodySize: 400, transferSize: 520 }).transferSize).toBe(520)
  })

  it('falls back to headers plus body, and stays unknown without either', () => {
    expect(entry(0, { bodySize: 400 }).transferSize).toBe(500)
    expect(entry(0, { bodySize: 400, transferSize: -1 }).transferSize).toBe(500)
    expect(entry(0, { bodySize: -1 }).transferSize).toBe(-1)
  })

  it('adds up what is known and only reports unknown when nothing is', () => {
    const total = (entries: Entry[]) => summarize(entries).transferredBytes
    expect(total([entry(0, http2), entry(1, { bodySize: -1 }), entry(2, http2)])).toBe(5000)
    expect(total([entry(0, { bodySize: -1 })])).toBe(-1)
    expect(total([])).toBe(0)
  })

  it('counts HTTP/2 responses towards compression savings', () => {
    const gzip = [{ name: 'content-encoding', value: 'gzip' }]
    const profile = profilePerformance([entry(0, { ...http2, size: 10_000, responseHeaders: gzip })])
    expect(profile.compressionSavings).toBeCloseTo(0.75)
  })
})

describe('validateHar', () => {
  const log = {
    version: '1.2',
    creator: { name: 'test', version: '1.0' },
    entries: [harEntry(), harEntry({ url: '' })],
  }

  it('reports problems against entry ids, not positions in the file', () => {
    expect(validateHar(log, toEntries(log, [4, 9]))).toEqual([
      { entryId: 9, level: 'error', message: 'Missing request URL' },
    ])
  })

  it('reports log-level problems without an entry', () => {
    const issues = validateHar({ entries: [] }, [])
    expect(issues.map((i) => i.entryId)).toEqual([null, null])
  })

  it('has nothing against requests that failed', () => {
    const sample = createSampleLog()
    expect(sample.entries.some((e) => e.response.status === 0)).toBe(true)
    expect(validateHar(sample, toEntries(sample))).toEqual([])
  })
})

describe('phaseSegments', () => {
  it('lays phases end to end and subtracts TLS from connect', () => {
    const e = entry(0)
    e.timings = { blocked: 2, dns: 5, connect: 30, ssl: 20, send: 1, wait: 100, receive: 10 }
    const segments = phaseSegments(e)
    expect(segments.map((s) => [s.key, s.duration, s.offset])).toEqual([
      ['blocked', 2, 0],
      ['dns', 5, 2],
      ['connect', 10, 7],
      ['ssl', 20, 17],
      ['send', 1, 37],
      ['wait', 100, 38],
      ['receive', 10, 138],
    ])
  })
})

describe('detectIssues', () => {
  const byId = (checks: readonly IssueCheck[], id: string) => checks.find((c) => c.id === id)!

  it('flags errors, slow TTFB and duplicates', () => {
    const checks = detectIssues([
      entry(0, { url: 'https://x.com/a', status: 500 }),
      entry(1, { url: 'https://x.com/b', wait: 1500 }),
      entry(2, { url: 'https://x.com/b', wait: 10 }),
    ])
    expect(byId(checks, 'errors').items).toHaveLength(1)
    expect(byId(checks, 'ttfb').items[0]!.entries[0]!.id).toBe(1)
    expect(byId(checks, 'duplicates').items[0]!.metric).toBe('×2')
  })

  it('says why requests failed, and which responses broke off', () => {
    const checks = detectIssues([
      entry(0, { status: 0, error: 'net::ERR_CONNECTION_REFUSED' }),
      entry(1, { status: 200, error: 'net::ERR_INCOMPLETE_CHUNKED_ENCODING' }),
    ])
    expect(byId(checks, 'errors').items.map((item) => item.metric)).toEqual(['ERR_CONNECTION_REFUSED'])
    expect(byId(checks, 'interrupted').items.map((item) => item.entries[0]!.id)).toEqual([1])
  })

  it('tells GraphQL errors apart from responses that broke off', () => {
    const answer = { requestBody: '{"query":"{ a }"}', responseBody: '{"errors":[{"message":"No a"}]}' }
    const checks = detectIssues([
      entry(0, answer),
      entry(1, { ...answer, error: 'net::ERR_ABORTED' }),
      entry(2, { ...answer, status: 400 }),
      entry(3, { responseBody: answer.responseBody }),
    ])
    const found = (id: string) => byId(checks, id).items.map((item) => [item.entries[0]!.id, item.metric])
    expect(found('graphql')).toEqual([[0, 'No a']])
    expect(found('interrupted')).toEqual([[1, 'ERR_ABORTED']])
    expect(found('errors')).toEqual([[2, 'No a']])
  })

  it('takes requests with another body for different ones', () => {
    const post = (id: number, requestBody: string) => entry(id, { method: 'POST', requestBody })
    const checks = detectIssues([post(0, '{"a":1}'), post(1, '{"a":2}'), post(2, '{"a":1}')])
    expect(byId(checks, 'duplicates').items.map((item) => item.entries.map((e) => e.id))).toEqual([[0, 2]])
  })

  it('looks at every page by itself for duplicates and render-blocking resources', () => {
    const load = (page: string, from: number) => [
      entry(from, { page, url: 'https://x.com/app.js', mime: 'text/javascript', time: 300, start: from }),
      ...Array.from({ length: 25 }, (_, i) =>
        entry(from + 1 + i, { page, url: `https://x.com/${page}/${i}`, start: from + 1 + i }),
      ),
    ]
    const checks = detectIssues([...load('home', 0), ...load('cart', 100)])
    expect(byId(checks, 'duplicates').items).toEqual([])
    expect(byId(checks, 'blocking').items.map((item) => item.entries[0]!.id)).toEqual([0, 100])
  })

  it('lists redirects with the request they end at, the longest chain first', () => {
    const { items } = byId(
      detectIssues([
        entry(0, { url: 'https://x.com/old', status: 301, redirectURL: '/new' }),
        entry(1, { url: 'https://x.com/new' }),
        entry(2, { url: 'http://x.com/', status: 301, redirectURL: 'https://x.com/' }),
        entry(3, { url: 'https://x.com/', status: 302, redirectURL: 'https://x.com/home' }),
        entry(4, { url: 'https://x.com/home' }),
      ]),
      'redirects',
    )
    expect(items.map((item) => [item.entries.map((e) => e.id), item.metric])).toEqual([
      [[2, 3, 4], '2 hops'],
      [[0, 1], '1 hop'],
    ])
  })

  it('finds requests with a token that had expired', () => {
    const start = entry(0).startTime
    const token = (expires: number) =>
      [{ alg: 'none' }, { exp: expires / 1000 }]
        .map((o) => btoa(JSON.stringify(o)).replace(/=+$/, ''))
        .join('.') + '.'
    const request = (id: number, name: string, value: string) => {
      const e = entry(id)
      e.raw.request.headers = [{ name, value }]
      return e
    }
    const checks = detectIssues([
      request(0, 'authorization', `Bearer ${token(start - 300_000)}`),
      request(1, 'authorization', `Bearer ${token(start + 300_000)}`),
      request(2, 'Cookie', `session=${token(start - 300_000)}`),
      request(3, 'x-auth', token(start - 60_000)),
    ])
    expect(byId(checks, 'tokens').items.map(({ entries, metric }) => [entries[0]!.id, metric])).toEqual([
      [0, 'for 5 minutes'],
      [3, 'for 60 seconds'],
    ])
  })

  it('finds issues in the sample capture', () => {
    const checks = detectIssues(toEntries(createSampleLog()))
    expect(byId(checks, 'errors').items.length).toBeGreaterThanOrEqual(3)
    expect(byId(checks, 'redirects').items).toHaveLength(1)
    expect(byId(checks, 'tokens').items).not.toHaveLength(0)
  })
})

describe('compare', () => {
  it('matches endpoints ignoring query strings', () => {
    const before = [
      entry(0, { url: 'https://x.com/a?v=1', time: 100 }),
      entry(1, { url: 'https://x.com/gone' }),
    ]
    const after = [
      entry(0, { url: 'https://x.com/a?v=2', time: 400 }),
      entry(1, { url: 'https://x.com/new' }),
    ]
    const diff = diffCaptures(before, after)
    expect(diff.added.map((e) => e.url)).toEqual(['https://x.com/new'])
    expect(diff.removed.map((e) => e.url)).toEqual(['https://x.com/gone'])
    expect(diff.changed[0]!.timeDelta).toBe(300)
  })

  const api = 'https://x.com/api'
  const calls = (...overrides: Array<Parameters<typeof entry>[1]>) =>
    overrides.map((o, i) => entry(i, { url: api, ...o }))

  it('reports a new status even when time and size are the same', () => {
    const change = (before: number, after: number) =>
      diffCaptures(calls({ status: before }), calls({ status: after })).changed[0]?.statusChange
    expect(change(200, 500)).toBe('broke')
    expect(change(200, 0)).toBe('broke')
    expect(change(404, 200)).toBe('fixed')
    expect(change(200, 204)).toBe('other')
    expect(change(500, 503)).toBe('other')
    expect(change(200, 200)).toBeUndefined()
  })

  it('looks at every call to an endpoint and shows the one that changed the most', () => {
    const [change] = diffCaptures(
      calls({ time: 50 }, { time: 50 }, { time: 50 }),
      calls({ time: 50 }, { time: 9000 }, { time: 150 }),
    ).changed
    expect(change).toMatchObject({ timeDelta: 8950, calls: { before: 3, after: 3, changed: 2 } })
    expect(change!.pairs.map(([, after]) => after.id)).toEqual([1, 2])
  })

  it('tells GraphQL operations apart', () => {
    const ask = (name: string, time: number) => ({ requestBody: `{"query":"query ${name} { a }"}`, time })
    const diff = diffCaptures(
      calls(ask('A', 100), ask('B', 100), ask('Gone', 100)),
      calls(ask('B', 900), ask('A', 100), ask('New', 100)),
    )
    expect(diff.changed.map((c) => c.pairs[0][1].operation?.name)).toEqual(['B'])
    expect(diff.added.map((e) => e.operation?.name)).toEqual(['New'])
    expect(diff.removed.map((e) => e.operation?.name)).toEqual(['Gone'])
  })

  it('reports an endpoint that is called more or less often', () => {
    const [change] = diffCaptures(calls({}), calls({}, {}, {})).changed
    expect(change).toMatchObject({ timeDelta: 0, calls: { before: 1, after: 3, changed: 0 } })
    expect(diffCaptures(calls({}, {}), calls({}, {})).changed).toEqual([])
  })

  it('pairs the same calls even when they finish in another order', () => {
    const missing = { url: `${api}?id=2`, status: 404 }
    const found = { url: `${api}?id=1` }
    expect(diffCaptures(calls(found, missing), calls(missing, found)).changed).toEqual([])

    const slow = { requestBody: '{"query":"slow"}', time: 3000 }
    const fast = { requestBody: '{"query":"fast"}', time: 10 }
    expect(diffCaptures(calls(slow, fast, {}), calls({}, fast, slow)).changed).toEqual([])
  })

  it('lists what broke first, however large the other differences are', () => {
    const at = (path: string, o: Parameters<typeof entry>[1]) => entry(0, { url: `${api}/${path}`, ...o })
    const { changed } = diffCaptures(
      [at('slow', {}), at('fixed', { status: 500 }), at('broke', {})],
      [at('slow', { time: 60_000 }), at('fixed', {}), at('broke', { status: 500 })],
    )
    expect(changed.map((c) => c.key.split('/').at(-1))).toEqual(['broke', 'fixed', 'slow'])
  })

  it('does not compare what is unknown or still in flight', () => {
    expect(diffCaptures(calls({ size: -1 }), calls({ size: 5000 })).changed).toEqual([])
    const inFlight = { ...entry(0, { url: api, status: 0, time: 0 }), pending: true }
    expect(diffCaptures([inFlight], calls({ time: 5000 })).changed).toEqual([])
    expect(captureStats([inFlight]).errors).toBe(0)
  })

  it('stays fast when one endpoint is called thousands of times', () => {
    const many = Array.from({ length: 20_000 }, (_, i) => entry(i, { url: api, time: i % 40 }))
    const start = performance.now()
    expect(diffCaptures(many, many.toReversed()).changed).toEqual([])
    expect(performance.now() - start).toBeLessThan(500)
  })

  it('notices bodies that changed, however little', () => {
    const kinds = (before: Parameters<typeof entry>[1], after: Parameters<typeof entry>[1]) => [
      ...(diffCaptures(calls(before), calls(after)).changed[0]?.kinds ?? []),
    ]
    expect(kinds({ responseBody: '{"ok":true}' }, { responseBody: '{"ok":null}' })).toEqual(['response'])
    expect(kinds({ requestBody: '{"page":1}' }, { requestBody: '{"page":2}' })).toEqual(['request'])
    expect(kinds({ responseBody: 'same' }, { responseBody: 'same' })).toEqual([])
    expect(kinds({ responseBody: 'x', status: 200 }, { responseBody: 'y', status: 500, time: 900 })).toEqual([
      'status',
      'time',
      'response',
    ])
    // The body is there in one capture and left out of the other, which says nothing about it.
    expect(kinds({ responseBody: 'x' }, {})).toEqual([])
  })

  it('does not mistake another encoding for another body', () => {
    const plain = entry(0, { url: api, responseBody: 'héllo' })
    const encoded = entry(0, {
      url: api,
      responseBody: btoa(String.fromCharCode(...new TextEncoder().encode('héllo'))),
    })
    encoded.raw.response.content.encoding = 'base64'
    expect(diffCaptures([plain], [encoded]).changed).toEqual([])
  })

  it('lists every field of both sides, headers whatever their case', () => {
    const header = (name: string, value: string) => ({ name, value })
    const fields = diffHeaders([header('A', '1'), header('B', '2')], [header('a', '1'), header('C', '3')])
    expect(fields).toEqual([
      { name: 'a', before: '1', after: '1' },
      { name: 'b', before: '2', after: undefined },
      { name: 'c', before: undefined, after: '3' },
    ])
    expect(fields.filter(hasChanged).map((f) => f.name)).toEqual(['b', 'c'])
  })

  it('compares every value of a header that is sent more than once', () => {
    const cookies = (...values: string[]) => values.map((value) => ({ name: 'Set-Cookie', value }))
    const [field] = diffHeaders(cookies('a=1', 'b=1'), cookies('a=2', 'b=1'))
    expect(field).toEqual({ name: 'set-cookie', before: 'a=1\nb=1', after: 'a=2\nb=1' })
  })

  it('compares query parameters decoded, and leaves them out of the URL', () => {
    const before = entry(0, { url: 'https://x.com/a?q=caf%C3%A9&page=1' })
    const after = entry(1, { url: 'https://x.com/a?page=2&q=caf%C3%A9', status: 0 })
    expect(diffQuery(before, after)).toEqual([
      { name: 'page', before: '1', after: '2' },
      { name: 'q', before: 'café', after: 'café' },
    ])
    expect(diffGeneral(before, after).filter(hasChanged)).toEqual([
      { name: 'Status', before: '200', after: 'Failed' },
    ])
  })
})

describe('initiators', () => {
  const at = (url: string, lineNumber: number) => ({ url, lineNumber })
  const by = (_initiator: HarEntry['_initiator']) =>
    entry(0, {
      extra: { _initiator },
      requestHeaders: [{ name: 'Referer', value: 'https://x.com/home?tab=1' }],
    })

  it('names the code that made the request, also when that ran later on', () => {
    const direct = by({
      type: 'script',
      stack: { callFrames: [at('', 1), at('https://x.com/js/app.js', 41)] },
    })
    expect(direct.initiator).toBe('https://x.com/js/app.js')
    expect(initiatorLabel(direct)).toBe('app.js:42')
    expect(initiatorDetail(direct)).toBe('https://x.com/js/app.js:42')

    const later = by({
      type: 'script',
      stack: { callFrames: [null], parent: { callFrames: [at('https://x.com/', 9)] } },
    })
    expect(initiatorLabel(later)).toBe('x.com:10')
  })

  it('falls back to the page, and to how the request came about', () => {
    expect(initiatorLabel(by(undefined))).toBe('home')
    expect(initiatorLabel(entry(0, { extra: { _initiator: { type: 'preflight' } } }))).toBe('preflight')
    expect(initiatorLabel(entry(0, { extra: { _initiator: { type: 'other' } } }))).toBe('')
  })
})

describe('buildInitiatorTree', () => {
  it('nests requests under their initiator and never cycles', () => {
    const tree = buildInitiatorTree([
      entry(0, { url: 'https://x.com/', start: 0 }),
      entry(1, { url: 'https://x.com/app.js', start: 10, initiator: 'https://x.com/' }),
      entry(2, { url: 'https://x.com/api', start: 20, initiator: 'https://x.com/app.js' }),
      entry(3, { url: 'https://x.com/loop', start: 30, initiator: 'https://x.com/loop' }),
    ])
    expect(tree.map((n) => n.entry.id)).toEqual([0, 3])
    expect(tree[0]!.size).toBe(2)
    expect(tree[0]!.children[0]!.children[0]!.entry.id).toBe(2)
  })
})
describe('profilePerformance', () => {
  it('counts what the browser and the CDN had', () => {
    const header = (value: string) => [{ name: 'cf-cache-status', value }]
    const profile = profilePerformance([
      entry(0, { extra: { _fromCache: 'disk' } }),
      entry(1, { status: 304 }),
      entry(2, { responseHeaders: header('HIT') }),
      entry(3, { responseHeaders: header('MISS') }),
      entry(4, { status: 0 }),
    ])
    expect(profile).toMatchObject({ cached: 1, revalidated: 1, fresh: 2, cdnHits: 1, cdnMisses: 1 })
    expect(profile.cacheHitRatio).toBe(0.5)
  })

  it('ignores pending entries for response-specific compression and cache metrics', () => {
    const pendingEntry = {
      ...entry(0, { status: 0 }),
      pending: true,
      raw: {
        ...entry(0).raw,
        response: {
          status: 0,
          statusText: '',
          httpVersion: '',
          headers: [],
          cookies: [],
          content: { size: 0, mimeType: '' },
          redirectURL: '',
          headersSize: -1,
          bodySize: -1,
        },
      },
    }
    const completedEntry = entry(1, {
      status: 200,
      time: 40,
      responseHeaders: [{ name: 'content-encoding', value: 'gzip' }],
    })
    completedEntry.raw.response.bodySize = 100
    completedEntry.raw.response.content.size = 300
    completedEntry.timings = { ...completedEntry.timings, send: 10, wait: 20, receive: 10 }
    const profile = profilePerformance([pendingEntry, completedEntry])
    expect(profile.compressed).toBe(1)
    expect(profile.uncompressed).toBe(0)
    expect(profile.wireBytes).toBe(100)
    expect(profile.decodedBytes).toBe(300)
    expect(profile.fresh).toBe(1)
    expect(profile.avgPhases.find((p) => p.key === 'wait')?.avg).toBe(20)
  })
})
