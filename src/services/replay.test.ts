import { afterEach, describe, expect, it, vi } from 'vitest'
import { entry } from '@/har/test-utils'
import { isReadOnly, replayBody, replayRequest } from './replay'

vi.mock('./stream', () => ({ hostHooks: vi.fn(), isStreamConnected: vi.fn(), streamReplay: vi.fn() }))

describe('replay', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([
    ['GET', true],
    ['head', true],
    ['OPTIONS', true],
    ['POST', false],
    ['delete', false],
    ['QUERY', false],
  ])('knows whether %s only reads', (method, readOnly) => {
    expect(isReadOnly(entry(0, { method }))).toBe(readOnly)
  })

  it('has no body for the methods that cannot send one', () => {
    expect(replayBody(entry(0, { method: 'GET', requestBody: 'x' }))).toBeUndefined()
    expect(replayBody(entry(0, { method: 'POST', requestBody: 'x' }))).toBe('x')
  })

  it('sends the captured request without the headers a page may not set', async () => {
    const fetch = vi.fn(async () => new Response('ok', { status: 201 }))
    vi.stubGlobal('fetch', fetch)
    const requestHeaders = [
      { name: ':method', value: 'POST' },
      { name: 'Cookie', value: 'a=1' },
      { name: 'X-Test', value: '1' },
    ]
    const captured = entry(0, { method: 'POST', url: 'https://x.com/a', requestBody: '{}', requestHeaders })
    expect(await replayRequest(captured)).toMatchObject({ status: 201, body: 'ok' })
    const [url, init] = fetch.mock.lastCall as unknown as [string, RequestInit]
    expect(url).toBe('https://x.com/a')
    expect(init).toMatchObject({ method: 'POST', body: '{}', credentials: 'omit' })
    expect([...(init.headers as Headers)]).toEqual([['x-test', '1']])
  })
})
