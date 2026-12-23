import { FACET_LABELS, FACET_VALUES, STATUS_LABELS, type FacetKind } from '@/har/facets'
import { KIND_LABELS, type RequestKind } from '@/har/kind'
import type { Entry, StatusGroup } from '@/har/types'
import { useAppStore, type AppState } from '@/store'
import { selectPageMap } from '@/store/selectors'
import { viewById } from '../shell/views'

/** Applies a filter, going to the list first from a view that doesn't show what filters do. */
export function filterRequests(apply: (state: AppState) => void): void {
  const state = useAppStore.getState()
  apply(state)
  if (!viewById(state.view).filtered) state.setView('requests')
}

export const showOnly = (kind: FacetKind, value: string) => filterRequests((s) => s.setFacet(kind, [value]))

export const hide = (kind: FacetKind, value: string) =>
  filterRequests((s) => {
    if (!s.hidden[kind]?.includes(value)) s.toggleHidden(kind, value)
  })

/** A facet value in words, e.g. "Fetch/XHR" for `fetch` and "4xx Client error" for `4xx`. */
export function facetText(state: AppState, kind: FacetKind, value: string): string {
  if (kind === 'pages') return selectPageMap(state).get(value)?.title || value
  if (kind === 'kinds') return KIND_LABELS[value as RequestKind]
  if (kind === 'statuses') return `${value} ${STATUS_LABELS[value as StatusGroup]}`
  return value || '(none)'
}

/** From the narrowest to the widest, with the page apart. */
const REQUEST_FACETS: readonly FacetKind[] = [
  'operations',
  'urls',
  'domains',
  'kinds',
  'types',
  'statuses',
  'methods',
  'pages',
]

/** What a request can be filtered by: the value it has for each facet. */
export function facetsOf(state: AppState, entry: Entry) {
  const applies: Partial<Record<FacetKind, boolean>> = {
    operations: entry.operation !== null,
    pages: selectPageMap(state).size > 1,
  }
  return REQUEST_FACETS.filter((kind) => applies[kind] ?? true).map((kind) => {
    const value = FACET_VALUES[kind](entry)
    return { kind, value, label: FACET_LABELS[kind], text: facetText(state, kind, value) }
  })
}
