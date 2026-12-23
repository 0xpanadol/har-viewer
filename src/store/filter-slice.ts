import type { Mark } from '@/har/annotations'
import type { FacetKind } from '@/har/facets'
import {
  CRITERIA_KEYS,
  EMPTY_CRITERIA,
  type FilterCriteria,
  type SortColumn,
  type SortState,
} from '@/har/filter'
import type { SearchScope } from '@/har/searchable'
import { pick } from '@/lib/pick'
import { toggled } from '@/lib/toggled'
import type { SliceCreator } from './types'

export interface SavedView {
  id: string
  name: string
  criteria: Omit<FilterCriteria, 'timeWindow' | 'pages'>
}

export interface FilterSlice extends FilterCriteria {
  sort: SortState
  savedViews: SavedView[]

  setQuery: (query: string) => void
  setUseRegex: (value: boolean) => void
  setNegate: (value: boolean) => void
  setScope: (scope: SearchScope) => void
  /** Picks a value, or drops it again. Picking a hidden value shows it. */
  toggleFacet: (kind: FacetKind, value: string) => void
  /** Hides a value, or shows it again. */
  toggleHidden: (kind: FacetKind, value: string) => void
  /** Shows only these values and hides none; an empty list clears the facet. */
  setFacet: (kind: FacetKind, values: string[]) => void
  setPicked: (kind: FacetKind, values: string[]) => void
  setHidden: (kind: FacetKind, values: string[]) => void
  setMarks: (marks: Mark[]) => void
  setTimeRange: (min: number | null, max: number | null) => void
  setSizeRange: (min: number | null, max: number | null) => void
  setTimeWindow: (window: [number, number] | null) => void
  applyCriteria: (criteria: Partial<FilterCriteria>) => void
  resetFilters: () => void
  setSort: (sort: SortState) => void
  cycleSort: (column: SortColumn) => void
  saveView: (name: string) => void
  applyView: (id: string) => void
  deleteView: (id: string) => void
}

function withHidden(hidden: FilterCriteria['hidden'], kind: FacetKind, values: string[]) {
  const { [kind]: _previous, ...rest } = hidden
  return values.length ? { ...rest, [kind]: values } : rest
}

export const createFilterSlice: SliceCreator<FilterSlice> = (set, get) => ({
  ...EMPTY_CRITERIA,
  sort: { column: null, direction: 'asc' },
  savedViews: [],

  setQuery: (query) => set({ query }),
  setUseRegex: (useRegex) => set({ useRegex }),
  setNegate: (negate) => set({ negate }),
  setScope: (scope) => set({ scope }),

  toggleFacet: (kind, value) => {
    const { [kind]: picked, hidden } = get()
    const shown = (hidden[kind] ?? []).filter((v) => v !== value)
    set({ [kind]: toggled(picked, value), hidden: withHidden(hidden, kind, shown) })
  },
  toggleHidden: (kind, value) => {
    const { [kind]: picked, hidden } = get()
    set({
      [kind]: picked.filter((v) => v !== value),
      hidden: withHidden(hidden, kind, toggled(hidden[kind] ?? [], value)),
    })
  },
  setFacet: (kind, values) => set({ [kind]: values, hidden: withHidden(get().hidden, kind, []) }),
  setPicked: (kind, values) => set({ [kind]: values }),
  setHidden: (kind, values) => set({ hidden: withHidden(get().hidden, kind, values) }),

  setMarks: (marks) => set({ marks }),
  setTimeRange: (minTime, maxTime) => set({ minTime, maxTime }),
  setSizeRange: (minSize, maxSize) => set({ minSize, maxSize }),
  setTimeWindow: (timeWindow) => set({ timeWindow }),

  applyCriteria: (criteria) => set(criteria),
  resetFilters: () => set({ ...EMPTY_CRITERIA }),

  setSort: (sort) => set({ sort }),
  // asc → desc → unsorted (capture order)
  cycleSort: (column) => {
    const { sort } = get()
    if (sort.column !== column) set({ sort: { column, direction: 'asc' } })
    else if (sort.direction === 'asc') set({ sort: { column, direction: 'desc' } })
    else set({ sort: { column: null, direction: 'asc' } })
  },

  saveView: (name) => {
    // A time window and pages only fit this capture.
    const { timeWindow: _window, pages: _pages, ...criteria } = pick(get(), CRITERIA_KEYS)
    const hidden = withHidden(criteria.hidden, 'pages', [])
    const view: SavedView = { id: crypto.randomUUID(), name, criteria: { ...criteria, hidden } }
    set({ savedViews: [...get().savedViews, view] })
  },

  applyView: (id) => {
    const view = get().savedViews.find((v) => v.id === id)
    if (view) set({ ...EMPTY_CRITERIA, ...view.criteria })
  },

  deleteView: (id) => set({ savedViews: get().savedViews.filter((v) => v.id !== id) }),
})
