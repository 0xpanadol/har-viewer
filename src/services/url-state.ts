import { MARKS } from '@/har/annotations'
import { FACET_KINDS, type FacetKind } from '@/har/facets'
import { EMPTY_CRITERIA, type FilterCriteria } from '@/har/filter'
import type { SearchScope } from '@/har/searchable'
import { useAppStore } from '@/store'

const SCOPES: SearchScope[] = ['url', 'headers', 'body', 'all']
const num = (value: string | null) =>
  value !== null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null

const FACET_PARAMS: Record<FacetKind, string> = {
  pages: 'p',
  kinds: 'k',
  methods: 'm',
  statuses: 's',
  types: 't',
  domains: 'd',
  urls: 'u',
  operations: 'o',
}

/** Values that can have commas in them, or be empty: the requests that belong to no page. */
const isFreeText = (kind: FacetKind) => kind === 'urls' || kind === 'pages' || kind === 'operations'

/** One parameter with commas between the values, or one per value for free text. */
function setList(p: URLSearchParams, kind: FacetKind, key: string, values: readonly string[] = []) {
  if (isFreeText(kind)) for (const value of values) p.append(key, value)
  else if (values.length) p.set(key, values.join(','))
}

function getList(p: URLSearchParams, kind: FacetKind, key: string): string[] {
  const values = p.getAll(key)
  return isFreeText(kind) ? values : values.flatMap((value) => value.split(',')).filter(Boolean)
}

/**
 * `#q=api&m=GET,POST&s=4xx&-d=ads.com&scope=all` — readable, so shared links can be hand-edited.
 * A minus in front hides the values instead.
 */
export function encodeCriteria(c: FilterCriteria): string {
  const p = new URLSearchParams()
  if (c.query) p.set('q', c.query)
  if (c.useRegex) p.set('rx', '1')
  if (c.negate) p.set('neg', '1')
  if (c.scope !== 'url') p.set('scope', c.scope)
  for (const kind of FACET_KINDS) {
    setList(p, kind, FACET_PARAMS[kind], c[kind])
    setList(p, kind, `-${FACET_PARAMS[kind]}`, c.hidden[kind])
  }
  if (c.marks.length) p.set('mark', c.marks.join(','))
  if (c.minTime !== null) p.set('tmin', String(c.minTime))
  if (c.maxTime !== null) p.set('tmax', String(c.maxTime))
  if (c.minSize !== null) p.set('smin', String(c.minSize))
  if (c.maxSize !== null) p.set('smax', String(c.maxSize))
  return p.toString()
}

function decodeLegacy(raw: string): Partial<FilterCriteria> | null {
  // v1 links stored URI-encoded JSON: #%7B"q":"api","m":["GET"]%7D
  try {
    const v1 = JSON.parse(decodeURIComponent(raw)) as Record<string, unknown>
    const strings = (v: unknown) =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
    return {
      query: typeof v1.q === 'string' ? v1.q : '',
      methods: strings(v1.m),
      statuses: strings(v1.s),
      types: strings(v1.t),
      domains: strings(v1.d),
      useRegex: v1.rx === true,
      negate: v1.neg === true,
    }
  } catch {
    return null
  }
}

export function decodeCriteria(hash: string): Partial<FilterCriteria> | null {
  const raw = hash.replace(/^#/, '')
  if (!raw) return null
  if (raw.startsWith('%7B') || raw.startsWith('{')) return decodeLegacy(raw)
  const p = new URLSearchParams(raw)
  const scope = p.get('scope') as SearchScope | null
  const picked = {} as Record<FacetKind, string[]>
  const hidden: FilterCriteria['hidden'] = {}
  for (const kind of FACET_KINDS) {
    picked[kind] = getList(p, kind, FACET_PARAMS[kind])
    const values = getList(p, kind, `-${FACET_PARAMS[kind]}`)
    if (values.length) hidden[kind] = values
  }
  return {
    query: p.get('q') ?? '',
    useRegex: p.get('rx') === '1',
    negate: p.get('neg') === '1',
    scope: scope && SCOPES.includes(scope) ? scope : 'url',
    ...picked,
    hidden,
    marks: MARKS.filter((mark) => p.get('mark')?.split(',').includes(mark)),
    minTime: num(p.get('tmin')),
    maxTime: num(p.get('tmax')),
    minSize: num(p.get('smin')),
    maxSize: num(p.get('smax')),
  }
}

const CAPTURE_PARAM = 'capture'

/** A link that opens a saved capture in a tab of its own. It only works in the same browser. */
export const captureLink = (id: string) => `#${CAPTURE_PARAM}=${id}`

/** The saved capture that this page was opened for, which it only is once. */
export function takeCaptureFromHash(): string | null {
  const id = new URLSearchParams(window.location.hash.slice(1)).get(CAPTURE_PARAM)
  if (id) clearHash()
  return id
}

export function writeCriteriaToHash(criteria: FilterCriteria): void {
  const { pathname, search } = window.location
  const encoded = encodeCriteria(criteria)
  window.history.replaceState(null, '', `${pathname}${search}${encoded ? `#${encoded}` : ''}`)
}

/** Once a capture is closed its filters are no shared link, so the next one must not pick them up. */
export const clearHash = () => writeCriteriaToHash(EMPTY_CRITERIA)

/** Filters from a shared link win over persisted ones. */
export function applyCriteriaFromHash(): void {
  const criteria = decodeCriteria(window.location.hash)
  if (criteria) useAppStore.getState().applyCriteria(criteria)
}
