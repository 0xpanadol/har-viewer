import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toDraft, toRequest } from '@/har/draft'
import { entry } from '@/har/test-utils'
import { likelyCause, replay, sendFromPage, senderOf } from './replay'
import { hostHooks, isStreamConnected, streamAcceptsEdits, streamReplay } from './stream'

vi.mock('./stream', () => ({
  hostHooks: vi.fn(),
  isStreamConnected: vi.fn(),
  streamAcceptsEdits: vi.fn(),
  streamReplay: vi.fn(),
}))

const captured = entry(3, {
  method: 'POST',
  url: 'https://x.com/a',
  requestBody: '{}',
  requestHeaders: [
    { name: ':method', value: 'POST' },
    { name: 'Cookie', value: 'a=1' },
    { name: 'X-Test', value: '1' },
    { name: 'X-Test', value: '2' },
    { name: 'X-Bad', value: 'a✓' },
  ],
})
const request = toRequest(toDraft(captured.raw.request), captured.raw.request)

function answer(response: Response) {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => response)
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

describe('sending from this page', () => {
  it('sends what is in the request, without the headers a page can’t set', async () => {
    const fetch = answer(new Response('ok', { status: 201, statusText: 'Created' }))
    expect(await sendFromPage(request)).toMatchObject({
      status: 201,
      statusText: 'Created',
      body: 'ok',
      bodyTruncated: false,
      fromPage: true,
    })
    const [url, init] = fetch.mock.lastCall!
    expect(url).toBe('https://x.com/a')
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', cache: 'no-store' })
    expect([...(init.headers as Headers)]).toEqual([
      ['content-type', 'application/json'],
      ['x-test', '1, 2'],
    ])
    expect(new TextDecoder().decode(init.body as Uint8Array)).toBe('{}')
  })

  it('leaves the body out where browsers refuse one, and sends cookies when asked to', async () => {
    const fetch = answer(new Response())
    await sendFromPage({ ...request, method: 'GET' }, { withCookies: true })
    expect(fetch.mock.lastCall![1]).toMatchObject({ body: undefined, credentials: 'include' })
  })

  it.each([
    ['text', new TextEncoder().encode('é ✓'), 'text/plain', { body: 'é ✓' }],
    ['another charset', new Uint8Array([0xe9]), 'text/plain; charset="iso-8859-1"', { body: 'é' }],
    ['an unknown charset', new TextEncoder().encode('é'), 'text/plain;charset=nope', { body: 'é' }],
    ['a picture', new Uint8Array([0x89, 0x50, 0xff]), 'image/png', { body: 'iVD/', bodyEncoding: 'base64' }],
    ['zero bytes', new Uint8Array([0, 1, 2]), '', { body: 'AAEC', bodyEncoding: 'base64' }],
  ])('reads %s', async (_, bytes, type, expected) => {
    answer(new Response(bytes, { headers: { 'content-type': type } }))
    const { body, bodyEncoding } = await sendFromPage(request)
    expect({ body, ...(bodyEncoding && { bodyEncoding }) }).toEqual(expected)
  })

  it('keeps what arrived of a response that breaks off, even in the middle of a character', async () => {
    const parts = [new TextEncoder().encode('data: 1\n'), new Uint8Array([0xc3])]
    const stream = new ReadableStream({
      pull(controller) {
        const part = parts.shift()
        if (part) controller.enqueue(part)
        else controller.error(new DOMException('Aborted', 'AbortError'))
      },
    })
    answer(new Response(stream))
    expect(await sendFromPage(request)).toMatchObject({ body: 'data: 1\n', bodyTruncated: true })
  })
})

describe('who sends a replay', () => {
  const onReplay = vi.fn()
  const unedited = { entry: captured, request, edited: false }
  const edited = { entry: captured, request: { ...request, method: 'PUT' }, edited: true }

  beforeEach(() => {
    vi.mocked(isStreamConnected).mockReturnValue(true)
  })

  it('prefers the host, then the stream, then this page', () => {
    vi.mocked(hostHooks).mockReturnValue({ onReplay })
    expect(senderOf(false)).toBe('host')
    vi.mocked(hostHooks).mockReturnValue({})
    expect(senderOf(false)).toBe('stream')
    vi.mocked(isStreamConnected).mockReturnValue(false)
    expect(senderOf(false)).toBe('page')
  })

  it('never gives an edited request to something that would send the captured one', () => {
    vi.mocked(hostHooks).mockReturnValue({ onReplay })
    expect(senderOf(true)).toBe('page')
    vi.mocked(streamAcceptsEdits).mockReturnValue(true)
    expect(senderOf(true)).toBe('stream')
    vi.mocked(hostHooks).mockReturnValue({ onReplay, acceptsEdits: true })
    expect(senderOf(true)).toBe('host')
  })

  it('hands the host the captured entry, or one with the edits in it', async () => {
    vi.mocked(hostHooks).mockReturnValue({ onReplay, acceptsEdits: true })
    await replay(unedited)
    expect(onReplay.mock.lastCall![0]).toBe(captured)
    await replay(edited)
    expect(onReplay.mock.lastCall![0]).toMatchObject({
      id: 3,
      method: 'PUT',
      raw: { request: edited.request },
    })
  })

  it('only sends the stream a request when it was edited', async () => {
    vi.mocked(streamAcceptsEdits).mockReturnValue(true)
    await replay(unedited)
    expect(streamReplay).toHaveBeenLastCalledWith(3, { edited: undefined, signal: undefined })
    await replay(edited)
    expect(streamReplay).toHaveBeenLastCalledWith(3, { edited: edited.request, signal: undefined })
  })
})

describe('why a request from this page fails', () => {
  it.each([
    ['https:', 'TRACE', 'https://x.com', /TRACE/],
    ['https:', 'GET', 'http://x.com', /plain http/],
    ['https:', 'GET', 'http://localhost:3000', /CORS/],
    ['http:', 'GET', 'http://x.com', /CORS/],
  ])('on %s with %s %s', (protocol, method, url, cause) => {
    vi.stubGlobal('location', { protocol })
    expect(likelyCause({ ...request, method, url })).toMatch(cause)
  })

  it('looks no further when there is no network, except on this computer', () => {
    vi.stubGlobal('location', { protocol: 'https:' })
    vi.stubGlobal('navigator', { onLine: false })
    expect(likelyCause({ ...request, url: 'https://x.com/a' })).toMatch(/offline/)
    expect(likelyCause({ ...request, url: 'http://localhost:3000/a' })).toMatch(/CORS/)
  })
})
