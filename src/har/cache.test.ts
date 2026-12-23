import { describe, expect, it } from 'vitest'
import { cacheHeader, cacheResult } from './cache'
import { harEntry } from './test-utils'

const withHeaders = (headers: Record<string, string>, status = 200) =>
  harEntry({ status, responseHeaders: Object.entries(headers).map(([name, value]) => ({ name, value })) })

describe('cacheResult', () => {
  it('reads what browsers record', () => {
    expect(cacheResult({ ...harEntry(), _fromCache: 'memory' })).toBe('memory')
    expect(cacheResult({ ...harEntry(), _fromCache: 'disk' })).toBe('disk')
    expect(cacheResult({ ...harEntry(), _fetchType: 'Disk Cache' })).toBe('disk')
    expect(cacheResult({ ...harEntry(), _fetchType: 'Network Load' })).toBe('')
    expect(cacheResult(harEntry({ status: 304 }))).toBe('revalidated')
    expect(cacheResult(harEntry())).toBe('')
  })

  it('tells whether a service worker answered or only passed the request on', () => {
    const { response, ...rest } = harEntry()
    const via = (source: string) =>
      cacheResult({
        ...rest,
        response: { ...response, _fetchedViaServiceWorker: true, _serviceWorkerResponseSource: source },
      })
    expect(via('cache-storage')).toBe('worker')
    expect(via('network')).toBe('')
  })

  it.each([
    ['cf-cache-status', 'HIT', 'cdn-hit'],
    ['cf-cache-status', 'REVALIDATED', 'cdn-hit'],
    ['cf-cache-status', 'DYNAMIC', 'cdn-miss'],
    ['X-Cache', 'Hit from cloudfront', 'cdn-hit'],
    ['X-Cache', 'RefreshHit from cloudfront', 'cdn-hit'],
    ['X-Cache', 'Miss from cloudfront', 'cdn-miss'],
    ['X-Cache', 'MISS, HIT', 'cdn-hit'],
    ['X-Cache', 'TCP_MISS from a23-44-1-2.deploy.akamaitechnologies.com', 'cdn-miss'],
    ['x-vercel-cache', 'PRERENDER', 'cdn-hit'],
    ['Cache-Status', '"Netlify Edge"; fwd=stale, "Netlify Durable"; hit; ttl=60', 'cdn-hit'],
    ['Cache-Status', 'ExampleCache; fwd=uri-miss; stored', 'cdn-miss'],
    ['Cache-Status', 'ExampleCache; fwd=stale; fwd-status=200', 'cdn-miss'],
    ['Age', '120', 'cdn-hit'],
    ['Age', '0', ''],
  ])('reads %s: %s', (name, value, expected) => {
    expect(cacheResult(withHeaders({ [name]: value }))).toBe(expected)
  })

  it('names the header it goes by', () => {
    const { response } = withHeaders({ age: '9', 'x-cache': 'MISS', 'cf-cache-status': 'HIT' })
    expect(cacheHeader(response.headers)?.name).toBe('cf-cache-status')
    expect(cacheHeader(withHeaders({ age: '9', 'x-cache': 'MISS' }).response.headers)?.name).toBe('x-cache')
  })

  it('goes by the browser rather than by headers that were cached along', () => {
    expect(cacheResult({ ...withHeaders({ 'x-cache': 'MISS' }), _fromCache: 'disk' })).toBe('disk')
    expect(cacheResult(withHeaders({ 'x-cache': 'HIT' }, 304))).toBe('revalidated')
  })
})
