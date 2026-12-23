import { describe, expect, it } from 'vitest'
import { pagesOf } from '../pages'
import { entry, harEntry } from '../test-utils'
import type { Entry, HarEntry } from '../types'
import { buildHarDocument, sanitizeEntries } from './har'
import { toPostmanCollection } from './postman'
import {
  powerShellQuote,
  shellQuote,
  SNIPPET_FORMATS,
  toAxios,
  toCurl,
  toFetch,
  toPowerShell,
  toPython,
  toPythonLiteral,
} from './snippets'
import { toCookieHeader, toCsv, toNetscapeCookies } from './tabular'

describe('snippets', () => {
  it('quotes text for a shell so that nothing in it is lost or run', () => {
    expect(shellQuote(`it's`)).toBe(`'it'\\''s'`)
    expect(shellQuote('a\n$b !!')).toBe(`'a\n$b !!'`)
    expect(shellQuote(`a\r\n\t'\\ $b!\x01é`)).toBe(String.raw`$'a\r\n\t\'\\ $b\041\001é'`)
  })

  it('quotes text for PowerShell, where typographic quotes are quotes too', () => {
    expect(powerShellQuote(`it's ‘so’ $x`)).toBe(`'it''s ‘‘so’’ $x'`)
    expect(powerShellQuote('a\r\n`$b "“\x01')).toBe('"a`r`n```$b `"`“$([char]1)"')
  })

  it('builds a curl command with method, headers and body', () => {
    const raw = harEntry({
      method: 'POST',
      url: "https://api.x.com/q?name=o'neil",
      requestHeaders: [
        { name: 'content-type', value: 'application/json' },
        { name: 'content-length', value: '10' },
        { name: ':authority', value: 'api.x.com' },
      ],
      requestBody: '{"a":1}',
    })
    const curl = toCurl(raw)
    expect(curl).toContain(`curl 'https://api.x.com/q?name=o'\\''neil'`)
    expect(curl).toContain('-X POST')
    expect(curl).toContain(`-H 'content-type: application/json'`)
    expect(curl).not.toContain('content-length')
    expect(curl).not.toContain(':authority')
    expect(curl).toContain(`--data-raw '{"a":1}'`)
  })

  it('emits real Python literals without corrupting string values', () => {
    expect(toPythonLiteral({ a: true, b: null, c: ['true'] })).toBe(
      '{\n    "a": True,\n    "b": None,\n    "c": [\n        "true",\n    ],\n}',
    )
    const code = toPython(harEntry({ url: 'https://x.com/?debug=true' }))
    expect(code).toContain('"https://x.com/?debug=true"')
  })

  it('writes a JSON body as code only when that sends the same data', () => {
    const body = (requestBody: string) => harEntry({ method: 'POST', requestBody })
    expect(toPython(body('{"id":1}'))).toContain('json={\n        "id": 1,')
    expect(toAxios(body('{"id":1}'))).toContain('data: {\n    "id": 1')

    const longId = body('{"id":12345678901234567890}')
    expect(toPython(longId)).toContain(String.raw`data="{\"id\":12345678901234567890}"`)
    expect(toAxios(longId)).toContain(String.raw`data: "{\"id\":12345678901234567890}"`)
  })

  it('encodes text bodies that are not ASCII for Python', () => {
    const python = (requestBody: string) => toPython(harEntry({ method: 'POST', requestBody }))
    expect(python('name=Zoë')).toContain('data="name=Zoë".encode()')
    expect(python('name=Zoe')).toContain('data="name=Zoe",')
  })
})

describe('snippets of requests that are hard to repeat', () => {
  const header = (name: string, value = '1') => ({ name, value })
  const form = harEntry({
    method: 'POST',
    postData: { mimeType: 'application/x-www-form-urlencoded', params: [header('a', 'x & y')] },
  })

  it.each(SNIPPET_FORMATS)('sends a form that was captured without its text: $label', ({ build }) => {
    expect(build(form)).toContain('a=x%20%26%20y')
    expect(build(form)).toMatch(/content-type["']?\s?[:=]\s?["']?application\/x-www-form-urlencoded/i)
  })

  it.each(SNIPPET_FORMATS)('leaves it to $label which compressed responses it can read', ({ build }) => {
    const requestHeaders = [header('Accept-Encoding', 'gzip, zstd'), header('Transfer-Encoding', 'chunked')]
    expect(build(harEntry({ requestHeaders }))).not.toMatch(/zstd|chunked/)
  })

  it('writes cURL options that such a request needs', () => {
    expect(toCurl(harEntry({ method: 'HEAD' }))).toMatch(/--head$/)
    expect(toCurl(harEntry({ requestHeaders: [header('accept-encoding', 'br')] }))).toMatch(/--compressed$/)
    expect(toCurl(harEntry({ url: 'https://x.com/?ids[]=1' }))).toMatch(/--globoff$/)
    expect(toCurl(harEntry({ postData: { mimeType: '', text: 'a' } }))).toContain(
      `-X GET \\\n  -H 'Content-Type:' \\\n  --data-raw 'a'`,
    )
    expect(toCurl(harEntry({ requestHeaders: [header('X-Empty', '')] }))).toContain(`-H 'X-Empty;'`)
  })

  it('joins headers with the same name where only one can be given', () => {
    const requestHeaders = [header('X-A'), header('x-a', '2')]
    expect(toFetch(harEntry({ requestHeaders }))).toContain('"X-A": "1, 2"')
  })

  it('puts cookies in a PowerShell session, and in a header when a session refuses them', () => {
    const script = (cookie: string) => toPowerShell(harEntry({ requestHeaders: [header('cookie', cookie)] }))
    expect(script('a=1; b=x=y')).toContain(`New-Object System.Net.Cookie 'b', 'x=y'`)
    expect(script('a=1; b=x=y')).not.toContain('$headers')
    expect(script('a={"b":1,"c":2}')).toContain(`'cookie' = 'a={"b":1,"c":2}'`)
    expect(script('a={"b":1,"c":2}')).not.toContain('$session')
    expect(script(`a=${'x'.repeat(5000)}`)).toContain('MaxCookieSize = 5002')
  })
})

describe('sanitizeEntries', () => {
  it('redacts credentials without mutating the original', () => {
    const original = harEntry({
      url: 'https://x.com/cb?code=secret&page=2',
      requestHeaders: [
        { name: 'Authorization', value: 'Bearer abc' },
        { name: 'Accept', value: '*/*' },
      ],
      requestBody: '{"password":"hunter2"}',
    })
    const [clean] = sanitizeEntries([original])
    expect(clean!.request.headers.find((h) => h.name === 'Authorization')!.value).toBe('[REDACTED]')
    expect(clean!.request.headers.find((h) => h.name === 'Accept')!.value).toBe('*/*')
    expect(clean!.request.url).toContain('code=%5BREDACTED%5D')
    expect(clean!.request.url).toContain('page=2')
    expect(clean!.request.postData!.text).toMatch(/REDACTED/)
    expect(original.request.headers[0]!.value).toBe('Bearer abc')
  })
})

describe('buildHarDocument', () => {
  const pages = [{ id: 'a' }, { id: 'b' }]
  const exported = (...entries: HarEntry[]) => buildHarDocument(entries, { entries, pages }).log.pages

  it('includes only the pages of the exported requests', () => {
    expect(exported(harEntry({ page: 'b' }))).toEqual([{ id: 'b' }])
    expect(exported(harEntry({ page: 'b' }), harEntry())).toEqual([{ id: 'b' }])
  })

  it('includes all pages when the requests do not say which they belong to', () => {
    expect(exported(harEntry())).toEqual(pages)
    expect(exported(harEntry({ page: 'elsewhere' }))).toEqual(pages)
    expect(buildHarDocument([], null).log.pages).toEqual([])
  })
})

describe('toPostmanCollection', () => {
  it('names GraphQL requests after what they ask for', () => {
    const entries = [harEntry({ requestBody: '{"query":"mutation Add { a }"}' }), harEntry()]
    const { item } = JSON.parse(toPostmanCollection(entries, 'x')) as { item: Array<{ name: string }> }
    expect(item.map(({ name }) => name)).toEqual(['mutation Add', 'GET /'])
  })

  it('has the body of a form that was captured without its text', () => {
    const postData = { mimeType: 'multipart/form-data', params: [{ name: 'a', value: '1' }] }
    const { item } = JSON.parse(toPostmanCollection([harEntry({ postData })], 'x')) as {
      item: Array<{ request: object }>
    }
    expect(item[0]!.request).toMatchObject({
      header: [{ key: 'Content-Type', value: 'multipart/form-data; boundary=----FormBoundary' }],
      body: { mode: 'raw', raw: expect.stringContaining('name="a"\r\n\r\n1\r\n') as string },
    })
  })

  it('describes a request with its note', () => {
    const entries = [harEntry({ extra: { comment: 'slow' } }), harEntry()]
    const { item } = JSON.parse(toPostmanCollection(entries, 'x')) as { item: Array<{ request: object }> }
    expect(item[0]!.request).toMatchObject({ description: 'slow' })
    expect(item[1]!.request).not.toHaveProperty('description')
  })
})

describe('tabular exports', () => {
  it('escapes CSV cells', () => {
    const csv = toCsv([entry(0, { url: 'https://x.com/a,"b"' })])
    expect(csv.split('\n')[1]).toContain('"https://x.com/a,""b"""')
  })

  it('has a column for GraphQL operations when there are any', () => {
    const ask = entry(1, { requestBody: '{"query":"mutation Add { a }"}' })
    const cells = (entries: Entry[]) =>
      toCsv(entries)
        .split('\n')
        .map((line) => line.split(',')[3])
    expect(cells([entry(0), ask])).toEqual(['GraphQL', '', 'mutation Add'])
    expect(cells([entry(0)])).toEqual(['Domain', 'example.com'])
  })

  it('says which page a request belongs to when there are several', () => {
    const entries = [entry(0, { page: 'a' }), entry(1, { page: 'b' }), entry(2)]
    const pages = pagesOf([{ id: 'a', title: 'Home' }, { id: 'b' }], entries)
    const lastCells = (csv: string) => csv.split('\n').map((line) => line.split(',').at(-1))
    expect(lastCells(toCsv(entries, pages))).toEqual(['Page', 'Home', 'Page 2', 'No page'])
    expect(lastCells(toCsv(entries, pages.slice(0, 1)))[0]).toBe('Initiator')
  })

  it('has columns for notes and pins when there are any', () => {
    const noted = entry(0, { extra: { comment: 'slow, since\nMonday' } })
    const pinned = entry(1, { extra: { _pinned: true } })
    const lastCells = (...entries: Entry[]) =>
      toCsv(entries)
        .split('\n')
        .map((line) => line.split(',').slice(-2).join())
    expect(lastCells(pinned, entry(2))).toEqual(['Initiator,Pinned', ',yes', ','])
    const csv = toCsv([noted, pinned])
    expect(csv).toContain('Initiator,Pinned,Note\n')
    expect(csv).toContain(',"slow, since\nMonday"\n')
  })

  it('keeps spreadsheets from taking text for a formula', () => {
    const csv = (comment: string) => toCsv([entry(0, { extra: { comment } })])
    expect(csv('=1+1')).toMatch(/,'=1\+1$/)
    expect(csv('- slow, too')).toMatch(/,"'- slow, too"$/)
    expect(csv('a = b')).toMatch(/,a = b$/)
  })

  it('de-duplicates cookies by domain and name', () => {
    const a = harEntry({ url: 'https://x.com/' })
    a.request.cookies = [
      { name: 'sid', value: '1' },
      { name: 'sid', value: '2' },
    ]
    const txt = toNetscapeCookies([a])
    expect(txt.match(/\tsid\t/g)).toHaveLength(1)
    expect(toCookieHeader([a])).toBe('sid=1')
  })
})
