import { describe, expect, it } from 'vitest'
import { requestKind } from './kind'
import { harEntry } from './test-utils'

type Overrides = Parameters<typeof harEntry>[0]
const header = (name: string, value: string) => ({ requestHeaders: [{ name, value }] })
/** No content type at all, as for a request that was blocked or failed. */
const unanswered = (o: Overrides) => {
  const e = harEntry(o)
  return { ...e, response: { ...e.response, status: 0, headers: [], content: { size: 0, mimeType: '' } } }
}

describe('requestKind', () => {
  it.each([
    ['xhr', 'text/html', 'fetch'],
    ['fetch', 'image/png', 'fetch'],
    ['eventsource', 'text/event-stream', 'fetch'],
    ['document', 'application/json', 'doc'],
    ['Script', 'text/html', 'js'],
    ['websocket', '', 'socket'],
    ['preflight', 'text/plain', 'other'],
    ['ping', 'text/html', 'other'],
  ])('trusts a recorded %s, whatever came back', (recorded, mime, kind) => {
    expect(requestKind({ ...harEntry({ mime }), _resourceType: recorded })).toBe(kind)
  })

  it.each([
    ['application/wasm', 'wasm'],
    ['application/manifest+json; charset=utf-8', 'manifest'],
  ])('lets %s overrule how it was requested', (mime, kind) => {
    expect(requestKind({ ...harEntry({ mime }), _resourceType: 'fetch' })).toBe(kind)
  })

  it('looks further when all that is recorded is "other" or a type it does not know', () => {
    expect(requestKind({ ...harEntry({ mime: 'image/x-icon' }), _resourceType: 'other' })).toBe('img')
    expect(requestKind({ ...harEntry({ mime: 'text/css' }), _resourceType: 'something-new' })).toBe('css')
  })

  it.each([
    ['empty', 'text/html', 'fetch'],
    ['iframe', 'text/html', 'doc'],
    ['worker', 'text/javascript', 'js'],
    ['video', 'application/octet-stream', 'media'],
    ['image', 'text/html', 'img'],
  ])('goes by Sec-Fetch-Dest: %s when nothing is recorded, as in Firefox', (destination, mime, kind) => {
    expect(requestKind(harEntry({ mime, ...header('Sec-Fetch-Dest', destination) }))).toBe(kind)
  })

  it('recognises XMLHttpRequest, WebSockets and preflights by themselves', () => {
    expect(
      requestKind(harEntry({ mime: 'text/html', ...header('X-Requested-With', 'XMLHttpRequest') })),
    ).toBe('fetch')
    expect(requestKind(harEntry({ url: 'wss://x.com/live', mime: '' }))).toBe('socket')
    expect(requestKind(harEntry({ status: 101, mime: '' }))).toBe('socket')
    expect(
      requestKind(harEntry({ method: 'OPTIONS', ...header('Access-Control-Request-Method', 'PUT') })),
    ).toBe('other')
  })

  it.each([
    ['text/html; charset=utf-8', 'doc'],
    ['text/css', 'css'],
    ['application/x-javascript', 'js'],
    ['font/woff2', 'font'],
    ['application/font-woff', 'font'],
    ['image/svg+xml', 'img'],
    ['audio/mpeg', 'media'],
    ['application/vnd.apple.mpegurl', 'media'],
    ['application/problem+json', 'fetch'],
    ['text/xml', 'fetch'],
    ['application/octet-stream', 'other'],
  ])('falls back to the content type %s', (mime, kind) => {
    expect(requestKind(harEntry({ mime }))).toBe(kind)
  })

  it.each([
    ['https://ads.example.com/track.js?v=1', 'GET', 'js'],
    ['http://localhost:5173/src/main.tsx', 'GET', 'js'],
    ['https://x.com/logo.PNG', 'GET', 'img'],
    ['https://x.com/api/orders', 'POST', 'fetch'],
    ['https://x.com/unknown', 'GET', 'other'],
  ])('falls back to the URL and method for %s without a response', (url, method, kind) => {
    expect(requestKind(unanswered({ url, method }))).toBe(kind)
  })

  it('copes with an entry that has nothing in it', () => {
    expect(requestKind({} as never)).toBe('other')
  })
})
