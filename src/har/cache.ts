import type { Entry, HarEntry, HarNameValue } from './types'

/** Where a response came from, as far as a cache had to do with it. */
export type CacheResult = 'memory' | 'disk' | 'worker' | 'revalidated' | 'cdn-hit' | 'cdn-miss'

/** The closest to the page first. */
export const CACHE_LABELS: Record<CacheResult, string> = {
  memory: 'Memory',
  disk: 'Disk',
  worker: 'Worker',
  revalidated: 'Not modified',
  'cdn-hit': 'CDN hit',
  'cdn-miss': 'CDN miss',
}

const DETAILS: Record<CacheResult, string> = {
  memory: 'Memory cache of the browser',
  disk: 'Disk cache of the browser',
  worker: 'Service worker of the page',
  revalidated: 'Cache of the browser, after the server said that nothing had changed (304)',
  'cdn-hit': 'Cache of the CDN or proxy',
  'cdn-miss': 'Origin server, because the cache of the CDN or proxy didn’t have it',
}

/** Whether the browser had it already, so that the body wasn't sent again. */
export const isFromBrowser = (cache: CacheResult | '') =>
  cache === 'memory' || cache === 'disk' || cache === 'worker' || cache === 'revalidated'

/** Safari's `_fetchType`. */
const BY_FETCH_TYPE: Record<string, CacheResult> = {
  'memory cache': 'memory',
  'disk cache': 'disk',
  'service worker': 'worker',
}

/** In which CDNs, reverse proxies and hosts say whether they had it. */
const CACHE_HEADERS = new Set([
  'cache-status',
  'cdn-cache',
  'cf-cache-status',
  'x-cache',
  'x-cache-status',
  'x-nextjs-cache',
  'x-proxy-cache',
  'x-vercel-cache',
])

// Not when it was forwarded, because what a cache had was stale.
const HIT = /hit|(?<!fwd=)stale|updating|revalidated|prerender/i
const MISS = /miss|expired|bypass|dynamic|pass|fwd/i

/**
 * The header that tells whether a cache on the way to the server had the response. There may be
 * several caches, each with a header or a part of one, of which it is enough that one had it.
 */
export function cacheHeader(headers: readonly HarNameValue[] = []): HarNameValue | undefined {
  let miss: HarNameValue | undefined
  let age: HarNameValue | undefined
  for (const header of headers) {
    const name = header.name.toLowerCase()
    if (name === 'age') age = header
    if (!CACHE_HEADERS.has(name)) continue
    if (HIT.test(header.value)) return header
    if (MISS.test(header.value)) miss ??= header
  }
  // Only what was kept somewhere has an age.
  return miss ?? (Number(age?.value) > 0 ? age : undefined)
}

/** Where a response came from in full, with the header that says so. Empty when no cache is known of. */
export function cacheDetail({ cache, raw }: Entry): string {
  if (!cache) return ''
  const header = isFromBrowser(cache) ? undefined : cacheHeader(raw.response?.headers)
  return DETAILS[cache] + (header ? ` (${header.name}: ${header.value})` : '')
}

export function cacheResult(e: HarEntry): CacheResult | '' {
  const { _fromCache, _fetchType, response } = e
  if (_fromCache === 'memory' || _fromCache === 'disk') return _fromCache
  const fetched = BY_FETCH_TYPE[_fetchType?.toLowerCase() ?? '']
  if (fetched) return fetched
  // A service worker may also have done no more than pass the request on.
  if (response?._fetchedViaServiceWorker && response._serviceWorkerResponseSource !== 'network')
    return 'worker'
  if (response?.status === 304) return 'revalidated'
  const header = cacheHeader(response?.headers)
  if (!header) return ''
  return header.name.toLowerCase() === 'age' || HIT.test(header.value) ? 'cdn-hit' : 'cdn-miss'
}
