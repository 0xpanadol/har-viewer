import { KIND_LABELS } from './kind'
import { entryStatusGroup } from './parse'
import type { Entry, StatusGroup } from './types'

/** The value each request has for a facet, which is what picking or hiding one compares. */
export const FACET_VALUES = {
  pages: (e: Entry): string => e.page,
  kinds: (e: Entry): string => e.kind,
  statuses: (e: Entry): string => entryStatusGroup(e),
  methods: (e: Entry): string => e.method,
  types: (e: Entry): string => e.type,
  domains: (e: Entry): string => e.host,
  /** Without the query, so one value covers every call to an endpoint. */
  urls: (e: Entry): string => e.host + e.path.split(/[?#]/, 1)[0],
  /** Empty for most requests, which aren't GraphQL. */
  operations: (e: Entry): string => e.operation?.name ?? '',
} as const

export type FacetKind = keyof typeof FACET_VALUES
export const FACET_KINDS = Object.keys(FACET_VALUES) as FacetKind[]

export const FACET_LABELS: Record<FacetKind, string> = {
  pages: 'Page',
  kinds: 'Kind',
  statuses: 'Status',
  methods: 'Method',
  types: 'Content type',
  domains: 'Domain',
  urls: 'URL',
  operations: 'GraphQL operation',
}

export interface FacetOption {
  value: string
  count: number
}

export const STATUS_LABELS: Record<StatusGroup, string> = {
  pending: 'Pending',
  '1xx': 'Informational',
  '2xx': 'Success',
  '3xx': 'Redirect',
  '4xx': 'Client error',
  '5xx': 'Server error',
  failed: 'Failed',
}

const STATUS_ORDER: StatusGroup[] = ['pending', '1xx', '2xx', '3xx', '4xx', '5xx', 'failed']
const METHOD_ORDER = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']
const TYPE_ORDER = [
  'html',
  'js',
  'css',
  'json',
  'img',
  'font',
  'xml',
  'text',
  'form',
  'video',
  'audio',
  'bin',
]

function rankBy(order: readonly string[]) {
  return (a: FacetOption, b: FacetOption) => {
    const ia = order.indexOf(a.value)
    const ib = order.indexOf(b.value)
    if (ia !== -1 && ib !== -1) return ia - ib
    if (ia !== -1) return -1
    if (ib !== -1) return 1
    return b.count - a.count
  }
}

function tally(entries: readonly Entry[], key: (e: Entry) => string): FacetOption[] {
  const counts = new Map<string, number>()
  for (const e of entries) {
    const k = key(e)
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  return [...counts].map(([value, count]) => ({ value, count }))
}

/** How often each of these values occurs, which can be never. */
export function countValues(
  entries: readonly Entry[],
  kind: FacetKind,
  values: readonly string[],
): FacetOption[] {
  if (!values.length) return []
  const counts = new Map(tally(entries, FACET_VALUES[kind]).map((o) => [o.value, o.count]))
  return values.map((value) => ({ value, count: counts.get(value) ?? 0 }))
}

const byCount = (a: FacetOption, b: FacetOption) => b.count - a.count || a.value.localeCompare(b.value)

/**
 * The values to choose from. URLs are picked from a request instead: there can be thousands. Pages
 * have more to them than a value and a count (see ./pages).
 */
export type FacetCounts = Record<Exclude<FacetKind, 'urls' | 'pages'>, FacetOption[]>

export function computeFacets(entries: readonly Entry[]): FacetCounts {
  return {
    kinds: tally(entries, FACET_VALUES.kinds).sort(rankBy(Object.keys(KIND_LABELS))),
    statuses: tally(entries, FACET_VALUES.statuses).sort(rankBy(STATUS_ORDER)),
    methods: tally(entries, FACET_VALUES.methods).sort(rankBy(METHOD_ORDER)),
    types: tally(entries, FACET_VALUES.types).sort(rankBy(TYPE_ORDER)),
    domains: tally(entries, FACET_VALUES.domains).sort(byCount),
    operations: tally(
      entries.filter((e) => e.operation),
      FACET_VALUES.operations,
    ).sort(byCount),
  }
}
