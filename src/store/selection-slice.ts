import type { Annotations } from '@/har/annotations'
import type { InspectorTab } from '@/har/search'
import { toggled } from '@/lib/toggled'
import { unfollowed } from './live-slice'
import type { AppState, SliceCreator } from './types'

export interface SelectionSlice extends Annotations {
  /** The request shown in the inspector. */
  selectedId: number | null
  /** Rows ticked for bulk actions. */
  checkedIds: number[]

  /** Moves the selection without changing whether the inspector is open. */
  select: (id: number) => void
  inspect: (id: number, tab?: InspectorTab) => void
  clearSelection: () => void
  toggleChecked: (id: number) => void
  setChecked: (ids: readonly number[], checked: boolean) => void
  clearChecked: () => void
  togglePinned: (id: number) => void
  setNote: (id: number, text: string) => void
  removeNote: (id: number) => void
}

/** The rows from one to another, both included, in either direction; empty when one isn't listed. */
export function idsBetween(rows: readonly { id: number }[], a: number, b: number): number[] {
  const from = rows.findIndex((row) => row.id === a)
  const to = rows.findIndex((row) => row.id === b)
  if (from === -1 || to === -1) return []
  return rows.slice(Math.min(from, to), Math.max(from, to) + 1).map((row) => row.id)
}

/** Unfolds the page of a request that gets selected, which would be out of sight otherwise. */
function unfolded({ entries, collapsedPages }: AppState, id: number): Pick<AppState, 'collapsedPages'> {
  const page = collapsedPages.length ? entries.find((e) => e.id === id)?.page : undefined
  if (page === undefined || !collapsedPages.includes(page)) return { collapsedPages }
  return { collapsedPages: collapsedPages.filter((other) => other !== page) }
}

export const createSelectionSlice: SliceCreator<SelectionSlice> = (set, get) => ({
  selectedId: null,
  checkedIds: [],
  pinnedIds: [],
  notes: {},

  select: (id) => set({ selectedId: id, ...unfolded(get(), id), ...unfollowed(get()) }),
  inspect: (id, tab) =>
    set({
      selectedId: id,
      inspectorOpen: true,
      ...(tab ? { inspectorTab: tab } : {}),
      ...unfolded(get(), id),
      ...unfollowed(get()),
    }),
  clearSelection: () => set({ selectedId: null, inspectorOpen: false }),

  toggleChecked: (id) => set({ checkedIds: toggled(get().checkedIds, id) }),

  setChecked: (ids, checked) => {
    const next = new Set(get().checkedIds)
    for (const id of ids) {
      if (checked) next.add(id)
      else next.delete(id)
    }
    set({ checkedIds: [...next] })
  },

  clearChecked: () => set({ checkedIds: [] }),

  togglePinned: (id) => set({ pinnedIds: toggled(get().pinnedIds, id) }),

  setNote: (id, text) => set({ notes: { ...get().notes, [id]: { text } } }),

  removeNote: (id) => {
    const { [id]: _removed, ...rest } = get().notes
    set({ notes: rest })
  },
})
