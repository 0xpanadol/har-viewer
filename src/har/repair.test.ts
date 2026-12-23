import { describe, expect, it } from 'vitest'
import { captureStats, diffCaptures, diffHeaders } from './compare'
import { responseBytes, responseText } from './decode'
import { buildHarDocument, sanitizeEntries } from './export/har'
import { toPostmanCollection } from './export/postman'
import { SNIPPET_FORMATS } from './export/snippets'
import { toCookieHeader, toCookieJson, toCsv, toNetscapeCookies } from './export/tabular'
import { computeFacets } from './facets'
import { responseFileName } from './file-name'
import { EMPTY_CRITERIA, filterEntries, sortEntries, type SortColumn } from './filter'
import { buildInitiatorTree } from './initiators'
import { detectIssues } from './issues'
import { mergeLog } from './merge'
import { groupEntries, profilePerformance, summarize } from './metrics'
import { listByPage, pagesOf } from './pages'
import { normalizeLog, toEntries } from './parse'
import { repairEntry } from './repair'
import { createSampleLog } from './sample'
import { matchLocations } from './search'
import { harEntry } from './test-utils'
import { phaseSegments } from './timings'
import type { HarLog } from './types'
import { validateHar } from './validate'

/** An entry straight out of `JSON.parse`, where any field can be anything. */
const loose = (entry: unknown) => JSON.parse(JSON.stringify(entry)) as Record<string, never>

describe('repairEntry', () => {
  it('returns valid entries untouched', () => {
    for (const entry of createSampleLog().entries) expect(repairEntry(entry)).toBe(entry)
  })

  it('converts close values and leaves out the rest, without changing the original', () => {
    const entry = loose({
      ...harEntry(),
      time: '12.5',
      connection: 443,
      request: { method: 'GET', url: 'https://x.com/', headers: null, cookies: [null, { name: 'a' }] },
      response: {
        status: '200',
        headers: [{ value: 'nameless' }, { name: 'x-count', value: 3 }, 'text', { name: 'ok', value: 'yes' }],
        content: { size: 9, mimeType: 'application/json', text: { a: [1] } },
      },
    })
    const before = structuredClone(entry)
    const repaired = repairEntry(entry)
    expect(repaired).toMatchObject({ time: 12.5, connection: '443' })
    expect(repaired.request.headers).toBeUndefined()
    expect(repaired.request.cookies).toEqual([{ name: 'a', value: '' }])
    expect(repaired.response.status).toBe(200)
    expect(repaired.response.headers).toEqual([
      { name: 'x-count', value: '3' },
      { name: 'ok', value: 'yes' },
    ])
    expect(repaired.response.content.text).toBe('{"a":[1]}')
    expect(entry).toEqual(before)
  })

  it('takes an initiator that is only a URL, and drops a call stack that is none', () => {
    const initiator = (value: unknown) => repairEntry(loose({ ...harEntry(), _initiator: value }))._initiator
    expect(initiator('https://x.com/app.js')).toEqual({ url: 'https://x.com/app.js' })
    expect(initiator({ type: 'script', stack: { callFrames: 'none', parent: 3 } })).toEqual({
      type: 'script',
      stack: {},
    })
  })
})

const SORT_COLUMNS: readonly SortColumn[] = [
  'method',
  'url',
  'status',
  'error',
  'type',
  'initiator',
  'protocol',
  'priority',
  'cache',
  'size',
  'time',
  'start',
]

/** Runs an entry list through everything the app derives from it. */
function useEverywhere(log: HarLog) {
  const entries = toEntries(log)
  const raw = entries.map((e) => e.raw)
  for (const scope of ['url', 'headers', 'body', 'all'] as const)
    filterEntries(entries, { ...EMPTY_CRITERIA, query: 'a', scope })
  for (const column of SORT_COLUMNS) sortEntries(entries, { column, direction: 'asc' })
  for (const by of ['domain', 'type', 'status'] as const) groupEntries(entries, by)
  for (const e of entries) {
    matchLocations(e, 'ab', false)
    phaseSegments(e)
    responseText(e.raw.response?.content)
    responseBytes(e.raw.response?.content ?? {})
    responseFileName(e)
    diffHeaders(e.raw.request?.headers, e.raw.response?.headers)
    for (const format of SNIPPET_FORMATS) format.build(e.raw)
  }
  computeFacets(entries)
  detectIssues(entries)
  listByPage(entries, pagesOf(log.pages, entries), new Set([0]), [])
  mergeLog(log, entries, log)
  buildInitiatorTree(entries)
  profilePerformance(entries)
  summarize(entries)
  captureStats(entries)
  diffCaptures(entries, entries)
  validateHar(log, entries)
  sanitizeEntries(raw)
  buildHarDocument(raw, log)
  toCsv(entries, pagesOf(log.pages, entries))
  toPostmanCollection(raw, 'x')
  toCsv(entries)
  toCookieHeader(raw)
  toCookieJson(raw)
  toNetscapeCookies(raw)
  return entries
}

describe('malformed captures', () => {
  it('opens a file with a broken entry and points at it', () => {
    const log = normalizeLog(loose({ log: { entries: [harEntry(), null, harEntry()] } }))
    const entries = useEverywhere(log)
    expect(entries).toHaveLength(3)
    expect(validateHar(log, entries)).toContainEqual({
      entryId: 1,
      level: 'error',
      message: 'Missing request URL',
    })
  })

  // Every field of a full entry, replaced by every kind of wrong value.
  const paths = (value: unknown, path: string[] = []): string[][] =>
    typeof value === 'object' && value !== null
      ? Object.entries(value).flatMap(([key, child]) => [[...path, key], ...paths(child, [...path, key])])
      : []
  const pair = { name: 'a', value: 'b' }
  const full = {
    ...harEntry({
      requestBody: '{"a":1}',
      responseBody: '{"a":1}',
      redirectURL: '/b',
      initiator: 'https://x.com',
    }),
    serverIPAddress: '1.1.1.1',
    connection: '1',
    pageref: 'page_1',
    _webSocketMessages: [{ type: 'send', time: 1, opcode: 1, data: 'x' }],
  }
  const log = {
    version: '1.2',
    creator: { name: 'test', version: '1' },
    pages: [{ id: 'page_1', title: 't', startedDateTime: '', pageTimings: { onContentLoad: 1, onLoad: 2 } }],
    entries: [
      {
        ...full,
        request: {
          ...full.request,
          headers: [pair],
          queryString: [pair],
          cookies: [pair],
          postData: { mimeType: 'text/plain', text: 'x', params: [pair] },
        },
        response: { ...full.response, cookies: [{ ...pair, expires: '2026-01-01', domain: 'x.com' }] },
      },
    ],
  }

  it.each(
    paths(log)
      .filter((path) => path.join() !== 'entries')
      .map((path) => [path.join('.'), path] as const),
  )('survives a wrong value in %s', (_name, path) => {
    for (const wrong of [null, 0, -5, 1.5, '', 'x', true, [], [null], [[]], {}, { name: null }]) {
      const copy = loose(log) as Record<string, unknown>
      const parent = path.slice(0, -1).reduce((node, key) => node[key] as Record<string, unknown>, copy)
      parent[path.at(-1)!] = wrong
      expect(() => useEverywhere(normalizeLog(copy)), JSON.stringify(wrong)).not.toThrow()
    }
  })
})
