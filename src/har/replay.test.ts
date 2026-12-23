import { describe, expect, it } from 'vitest'
import { compareCalls, diffDetails, hasChanged } from './compare'
import { toDraft, toRequest } from './draft'
import { comparableOriginal, replayedEntry, type ReplayResult } from './replay'
import { entry } from './test-utils'

const original = entry(4, {
  method: 'POST',
  url: 'https://api.test/a',
  requestBody: '{"a":1}',
  responseBody: '{"ok":true}',
  requestHeaders: [
    { name: 'Host', value: 'api.test' },
    { name: 'Content-Type', value: 'application/json' },
    { name: 'Cookie', value: 'a=1' },
  ],
  responseHeaders: [
    { name: 'Server', value: 'nginx' },
    { name: 'Expires', value: '0' },
  ],
})
original.raw.serverIPAddress = '1.2.3.4'

const request = toRequest(toDraft(original.raw.request), original.raw.request)

function replayed(overrides: Partial<ReplayResult> = {}) {
  const result: ReplayResult = {
    status: 200,
    statusText: '',
    headers: [['Content-Type', 'application/json']],
    body: '{"ok":true}',
    durationMs: 30,
    waitMs: 20,
    ...overrides,
  }
  return { result, entry: replayedEntry(original, request, result, Date.UTC(2026, 0, 2)) }
}

const differences = (result: ReplayResult) => {
  const after = replayedEntry(original, request, result, 0)
  return diffDetails([comparableOriginal(original, after, result), after])
    .flatMap((group) => group.fields)
    .filter(hasChanged)
    .map((field) => field.name)
}

describe('replays', () => {
  it('become entries like any other', () => {
    const { entry: after } = replayed()
    expect(after).toMatchObject({ id: 4, method: 'POST', status: 200, size: 11, time: 30, type: 'json' })
    expect(after.timings).toMatchObject({ send: 0, wait: 20, receive: 10 })
    expect(after.raw.startedDateTime).toBe('2026-01-02T00:00:00.000Z')
  })

  it('count the bytes of a body, not its base64', () => {
    const { entry: after } = replayed({ body: 'AAEC', bodyEncoding: 'base64' })
    expect(after.size).toBe(3)
  })

  it('leave no trace of headers that this page couldn’t send', () => {
    const names = (e: { raw: { request: { headers: Array<{ name: string }> } } }) =>
      e.raw.request.headers.map((h) => h.name)
    expect(names(replayed().entry)).toEqual(['Cookie', 'Content-Type'])
    expect(names(replayed({ fromPage: true }).entry)).toEqual(['Content-Type'])
  })

  it('only differ from the original in what is known about both', () => {
    expect(differences(replayed().result)).toEqual(['expires', 'server'])
    // A page would be told about Expires, but not about Server.
    expect(differences(replayed({ fromPage: true, headersHidden: true }).result)).toEqual(['expires'])
    const { entry: after, result } = replayed()
    expect(compareCalls([comparableOriginal(original, after, result), after]).kinds).toEqual(['time', 'size'])
  })
})
