import { describe, expect, it } from 'vitest'
import { bytesToBase64 } from './decode'
import { EMPTY_CRITERIA, filterEntries, type FilterCriteria } from './filter'
import { cachedMatchLocations, matchLocations, tabForMatch, type InspectorTab } from './search'
import type { SearchPart, SearchScope } from './searchable'
import { entry } from './test-utils'
import type { Entry, HarEntry } from './types'

/** An entry with parts of its request and response replaced. */
function withRaw(id: number, change: (raw: HarEntry) => void): Entry {
  const e = entry(id)
  change(e.raw)
  return e
}
const base64 = (text: string) => bytesToBase64(new TextEncoder().encode(text))

const encoded = withRaw(0, ({ response }) => {
  response.content = {
    size: 9,
    mimeType: 'application/json',
    encoding: 'base64',
    text: base64('{"a":"Zoë"}'),
  }
})
const picture = withRaw(1, ({ response }) => {
  const png = `${base64('\x89PNG\r\n\x1a\nZoë')}`
  response.content = { size: 9, mimeType: 'image/png', encoding: 'base64', text: png }
})
const form = withRaw(2, ({ request }) => {
  const params = [
    { name: 'city', value: 'Zoë' },
    { name: 'photo', value: '', fileName: 'beach.jpg' },
  ]
  request.postData = { mimeType: 'multipart/form-data', params }
})
const encodedForm = withRaw(3, ({ request }) => {
  request.postData = { mimeType: 'application/x-www-form-urlencoded', text: 'name=Ann+Smith&n=Zo%C3%AB' }
})
const cookie = withRaw(4, ({ request }) => {
  request.cookies = [{ name: 'visitor', value: 'Zoë' }]
})
const socket = withRaw(5, (raw) => {
  raw._webSocketMessages = [{ type: 'receive', time: 0, opcode: 1, data: '{"from":"Zoë"}' }]
})
const all = [encoded, picture, form, encodedForm, cookie, socket]

const find = (entries: Entry[], criteria: Partial<FilterCriteria>) =>
  filterEntries(entries, { ...EMPTY_CRITERIA, ...criteria }).map((e) => e.id)

describe('searching', () => {
  it('looks at everything that a request has', () => {
    expect(find(all, { query: 'zoë', scope: 'all' })).toEqual([0, 2, 3, 4, 5])
    expect(find(all, { query: 'zoë', scope: 'body' })).toEqual([0, 2, 3, 5])
    expect(find(all, { query: 'zoë', scope: 'headers' })).toEqual([4])
    expect(find(all, { query: 'zoë' })).toEqual([])
    expect(find(all, { query: 'beach.jpg', scope: 'body' })).toEqual([2])
  })

  it('finds text that was encoded for sending, as it was sent and as it reads', () => {
    expect(find(all, { query: 'Ann Smith', scope: 'body' })).toEqual([3])
    expect(find(all, { query: 'Ann+Smith', scope: 'body' })).toEqual([3])
    const search = entry(0, { url: 'https://x.com/s?q=red%20shoes%26hats&bad=100%' })
    expect(find([search], { query: 'red shoes&hats' })).toEqual([0])
    expect(find([search], { query: 'red%20shoes' })).toEqual([0])
    expect(find([search], { query: 'GET .*red shoes.* 200', useRegex: true })).toEqual([0])
    expect(find([search], { query: '^GET .*%20.* 200 json$', useRegex: true })).toEqual([0])
  })

  it('takes every header for a line of its own', () => {
    const headers = [{ name: 'x-id', value: '7' }]
    const entries = [entry(0, { responseHeaders: headers }), entry(1)]
    expect(find(entries, { query: '^x-id: 7$', useRegex: true, scope: 'headers' })).toEqual([0])
  })
})

describe('matchLocations', () => {
  const found = (e: Entry) =>
    Object.entries(matchLocations(e, 'zoë', false) ?? {}).flatMap(([part, isMatch]) => (isMatch ? part : []))

  it('tells which parts have a match', () => {
    expect(all.map(found)).toEqual([
      ['responseBody'],
      [],
      ['requestBody'],
      ['requestBody'],
      ['cookies'],
      ['messages'],
    ])
  })

  it('needs two characters, and gives the same answer again for the same search', () => {
    expect(matchLocations(encoded, 'z', false)).toBeNull()
    expect(cachedMatchLocations(encoded, 'zoë', false)).toBe(cachedMatchLocations(encoded, 'zoë', false))
  })
})

describe('tabForMatch', () => {
  const nowhere = {
    summary: false,
    headers: false,
    cookies: false,
    requestBody: false,
    responseBody: false,
    messages: false,
  }
  const tab = (scope: SearchScope, open: InspectorTab, ...parts: SearchPart[]) =>
    tabForMatch({ ...nowhere, ...Object.fromEntries(parts.map((part) => [part, true])) }, scope, open)

  it('opens the tab that has what was searched for', () => {
    expect(tab('all', 'timing', 'responseBody', 'headers')).toBe('response')
    expect(tab('body', 'headers', 'messages')).toBe('websocket')
    expect(tab('headers', 'response', 'responseBody', 'headers')).toBe('headers')
  })

  it('stays on the open tab when that has it as well, or when the list already shows it', () => {
    expect(tab('all', 'headers', 'responseBody', 'headers')).toBeNull()
    expect(tab('all', 'raw', 'responseBody')).toBeNull()
    expect(tab('all', 'headers', 'summary', 'responseBody')).toBeNull()
  })

  it('stays when the match is where nobody searched', () => {
    expect(tab('url', 'headers', 'summary', 'responseBody')).toBeNull()
    expect(tab('headers', 'timing', 'responseBody')).toBeNull()
    expect(tabForMatch(null, 'all', 'headers')).toBeNull()
  })
})
