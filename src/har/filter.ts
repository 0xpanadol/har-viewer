import { hasMark, NO_MARKS, type Mark, type Marks } from './annotations'
import { CACHE_LABELS } from './cache'
import { FACET_KINDS, FACET_VALUES, type FacetKind } from './facets'
import { operationText } from './graphql'
import { initiatorLabel } from './initiators'
import { PRIORITIES } from './priority'
import { protocolLabel } from './protocol'
import type { Entry } from './types'

export type SearchScope = 'url' | 'headers' | 'body' | 'all'
export type SortColumn =
  | 'method'
  | 'url'
  | 'status'
  | 'error'
  | 'type'
  | 'initiator'
  | 'protocol'
  | 'priority'
  | 'cache'
  | 'size'
  | 'time'
  | 'start'
export type SortDirection = 'asc' | 'desc'

export interface SortState {
  column: SortColumn | null
  direction: SortDirection
}

/** The picked values of each facet. An empty list means any. */
type PickedFacets = Record<FacetKind, string[]>

export interface FilterCriteria extends PickedFacets {
  query: string
  useRegex: boolean
  negate: boolean
  scope: SearchScope
  /** Values to leave out, by facet. Facets that hide nothing have no list. */
  hidden: Partial<PickedFacets>
  /** Shows only requests that have one of these. An empty list means any. */
  marks: Mark[]
  minTime: number | null
  maxTime: number | null
  minSize: number | null
  maxSize: number | null
  /** Start-time window as ms offsets from the capture start. */
  timeWindow: [number, number] | null
}

export const EMPTY_CRITERIA: FilterCriteria = {
  query: '',
  useRegex: false,
  negate: false,
  scope: 'url',
  pages: [],
  kinds: [],
  statuses: [],
  methods: [],
  types: [],
  domains: [],
  urls: [],
  operations: [],
  hidden: {},
  marks: [],
  minTime: null,
  maxTime: null,
  minSize: null,
  maxSize: null,
  timeWindow: null,
}

export const CRITERIA_KEYS = Object.keys(EMPTY_CRITERIA) as (keyof FilterCriteria)[]

export type Matcher = (haystack: string) => boolean

/** Case-insensitive substring or regex matcher; invalid regex falls back to substring. */
export function compileMatcher(query: string, useRegex: boolean): Matcher | null {
  if (!query) return null
  if (useRegex) {
    try {
      const re = new RegExp(query, 'i')
      return (s) => re.test(s)
    } catch {
      /* invalid pattern — treat as plain text */
    }
  }
  const needle = query.toLowerCase()
  return (s) => s.toLowerCase().includes(needle)
}

export function isValidRegex(query: string): boolean {
  try {
    new RegExp(query)
    return true
  } catch {
    return false
  }
}

const joinPairs = (pairs: { name: string; value: string }[] | undefined) =>
  (pairs ?? []).map((p) => `${p.name}: ${p.value}`).join('\n')

/** What the list says about a request, apart from its headers and bodies. */
export const summaryText = (e: Entry): string =>
  [
    e.method,
    e.url,
    ...(e.operation ? [operationText(e.operation)] : []),
    e.status,
    e.statusText,
    e.error,
    e.type,
  ].join(' ')

const haystackCache = new WeakMap<Entry, Partial<Record<SearchScope, string>>>()

/** Text searched for a scope. Cached per entry because building header/body text is costly. */
export function haystack(entry: Entry, scope: SearchScope): string {
  let cached = haystackCache.get(entry)
  if (!cached) {
    cached = {}
    haystackCache.set(entry, cached)
  }
  const hit = cached[scope]
  if (hit !== undefined) return hit

  const { request, response } = entry.raw
  const url = summaryText(entry)
  const headers = `${joinPairs(request?.headers)}\n${joinPairs(response?.headers)}`
  const body = `${request?.postData?.text ?? ''}\n${response?.content?.text ?? ''}`
  const value =
    scope === 'url'
      ? url
      : scope === 'headers'
        ? headers
        : scope === 'body'
          ? body
          : `${url}\n${headers}\n${body}`
  cached[scope] = value
  return value
}

/** All criteria except the time window — the histogram shows this set so brushing keeps context. */
export function filterEntries(
  entries: readonly Entry[],
  c: FilterCriteria,
  marks: Marks = NO_MARKS,
): Entry[] {
  const matcher = compileMatcher(c.query, c.useRegex)
  // A note belongs to what the list says about a request.
  const inNotes = c.scope === 'url' || c.scope === 'all'
  const matches = (e: Entry) =>
    matcher!(haystack(e, c.scope)) || (inNotes && e.id in marks.notes && matcher!(marks.notes[e.id]!.text))
  const facets = FACET_KINDS.map((kind) => ({
    valueOf: FACET_VALUES[kind],
    picked: new Set(c[kind]),
    hidden: new Set(c.hidden[kind]),
  })).filter(({ picked, hidden }) => picked.size + hidden.size > 0)

  return entries.filter((e) => {
    for (const { valueOf, picked, hidden } of facets) {
      const value = valueOf(e)
      if (hidden.has(value) || (picked.size && !picked.has(value))) return false
    }
    if (c.minTime !== null && e.time < c.minTime) return false
    if (c.maxTime !== null && e.time > c.maxTime) return false
    if (c.minSize !== null && e.size < c.minSize) return false
    if (c.maxSize !== null && e.size > c.maxSize) return false
    if (c.marks.length && !c.marks.some((mark) => hasMark(e, mark, marks))) return false
    if (matcher && matches(e) === c.negate) return false
    return true
  })
}

export function applyTimeWindow(
  entries: Entry[],
  window: [number, number] | null,
  captureStart: number,
): Entry[] {
  if (!window) return entries
  const [from, to] = window
  return entries.filter((e) => {
    const offset = e.startTime - captureStart
    return offset >= from && offset <= to
  })
}

const CACHES = Object.keys(CACHE_LABELS)

/** What to sort by, or null when a request has nothing there. */
const SORT_KEYS: Record<SortColumn, (e: Entry) => string | number | null> = {
  method: (e) => e.method,
  // Every GraphQL request has the same address.
  url: (e) => `${e.url} ${e.operation?.name ?? ''}`,
  status: (e) => e.status,
  error: (e) => e.error || null,
  type: (e) => e.type,
  initiator: (e) => initiatorLabel(e) || null,
  protocol: (e) => protocolLabel(e.httpVersion) || null,
  priority: (e) => (e.priority ? PRIORITIES.indexOf(e.priority) : null),
  cache: (e) => (e.cache ? CACHES.indexOf(e.cache) : null),
  size: (e) => (e.size < 0 ? null : e.size),
  time: (e) => e.time,
  start: (e) => e.startTime,
}

const { compare } = new Intl.Collator()

export function sortEntries(entries: Entry[], { column, direction }: SortState): Entry[] {
  if (!column) return entries
  const keyOf = SORT_KEYS[column]
  const dir = direction === 'asc' ? 1 : -1
  // Equal rows stay in capture order, because the sort is stable.
  return entries
    .map((entry) => ({ entry, key: keyOf(entry) }))
    .toSorted(({ key: a }, { key: b }) => {
      // Those with nothing there come last in either direction, so that a click shows the others.
      if (a === null || b === null) return Number(a === null) - Number(b === null)
      return dir * (typeof a === 'string' ? compare(a, b as string) : a - (b as number))
    })
    .map(({ entry }) => entry)
}

/** Which end of a list in this order the newest requests are at; null when they could be anywhere. */
export function newestSide({ column, direction }: SortState): 'start' | 'end' | null {
  if (column === null) return 'end'
  if (column !== 'start') return null
  return direction === 'asc' ? 'end' : 'start'
}

/** Pinned entries float to the top, keeping their relative order. */
export function pinFirst(entries: Entry[], pinned: ReadonlySet<number>): Entry[] {
  if (!pinned.size) return entries
  const top: Entry[] = []
  const rest: Entry[] = []
  for (const e of entries) (pinned.has(e.id) ? top : rest).push(e)
  return top.length ? top.concat(rest) : entries
}

export function countActiveFilters(c: FilterCriteria): number {
  return (
    (c.query ? 1 : 0) +
    FACET_KINDS.filter((kind) => c[kind].length || c.hidden[kind]?.length).length +
    (c.marks.length ? 1 : 0) +
    (c.minTime !== null || c.maxTime !== null ? 1 : 0) +
    (c.minSize !== null || c.maxSize !== null ? 1 : 0) +
    (c.timeWindow ? 1 : 0)
  )
}

/** Parses "250", "10kb", "1.5 MB" into bytes. */
export function parseByteSize(input: string): number | null {
  const match = input
    .trim()
    .toLowerCase()
    .match(/^(\d+(?:\.\d+)?)\s*(b|kb|k|mb|m|gb|g)?$/)
  if (!match) return null
  const n = Number(match[1])
  const unit = match[2] ?? 'b'
  const factor = unit.startsWith('g')
    ? 1024 ** 3
    : unit.startsWith('m')
      ? 1024 ** 2
      : unit.startsWith('k')
        ? 1024
        : 1
  return Math.round(n * factor)
}
