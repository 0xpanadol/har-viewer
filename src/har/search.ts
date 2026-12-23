import { compileMatcher } from './filter'
import { PARTS_IN_SCOPE, searchText, type SearchPart, type SearchScope } from './searchable'
import type { Entry } from './types'

/** Which parts of a request have what a search is for. */
export type MatchLocations = Readonly<Record<SearchPart, boolean>>

export type InspectorTab = 'headers' | 'payload' | 'response' | 'cookies' | 'timing' | 'raw' | 'websocket'

/** Where a query matches inside one entry — drives the row match badges and tab auto-selection. */
export function matchLocations(entry: Entry, query: string, useRegex: boolean): MatchLocations | null {
  const test = query.length >= 2 ? compileMatcher(query, useRegex) : null
  if (!test) return null
  const has = (part: SearchPart) => test(searchText(entry, part))
  return {
    summary: has('summary'),
    headers: has('headers'),
    cookies: has('cookies'),
    requestBody: has('requestBody'),
    responseBody: has('responseBody'),
    messages: has('messages'),
  }
}

/** Where to look for a match, the most telling first. */
const TABS: ReadonlyArray<readonly [part: SearchPart, tab: InspectorTab]> = [
  ['responseBody', 'response'],
  ['requestBody', 'payload'],
  ['messages', 'websocket'],
  ['headers', 'headers'],
  ['cookies', 'cookies'],
]

/**
 * The tab to open to show what a search found, or null to stay where the user is: when the list
 * already shows it, or the open tab does.
 */
export function tabForMatch(
  locations: MatchLocations | null,
  scope: SearchScope,
  open: InspectorTab,
): InspectorTab | null {
  const searched = PARTS_IN_SCOPE[scope]
  if (!locations || open === 'raw' || (searched.includes('summary') && locations.summary)) return null
  const found = TABS.filter(([part]) => searched.includes(part) && locations[part]).map(([, tab]) => tab)
  return found.includes(open) ? null : (found[0] ?? null)
}

let cacheKey = ''
let cache = new WeakMap<Entry, MatchLocations | null>()

/** Memoized per query so virtualized rows get a stable object across re-renders. */
export function cachedMatchLocations(entry: Entry, query: string, useRegex: boolean): MatchLocations | null {
  if (query.length < 2) return null
  const key = `${useRegex ? 'rx' : 'tx'}:${query}`
  if (key !== cacheKey) {
    cacheKey = key
    cache = new WeakMap()
  }
  if (!cache.has(entry)) cache.set(entry, matchLocations(entry, query, useRegex))
  return cache.get(entry) ?? null
}
