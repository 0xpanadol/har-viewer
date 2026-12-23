import type { EntryPair } from '@/har/compare'
import type { InspectorTab } from '@/har/search'
import { isLast, type Span } from '@/lib/time-scale'
import { toggled } from '@/lib/toggled'
import type { SavedCapture } from './library-slice'
import { unfollowed } from './live-slice'
import type { SliceCreator } from './types'

export type ThemePreference = 'system' | 'light' | 'dark'

export type ViewId = 'requests' | 'waterfall' | 'timeline' | 'overview' | 'issues' | 'initiators' | 'compare'

/** Two texts next to each other, or changes below one another. */
export type DiffLayout = 'split' | 'stacked'

export type ColumnId =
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
  | 'waterfall'

/** In px, of the columns that were made wider or narrower. */
export type ColumnWidths = Partial<Record<ColumnId, number>>

export const DEFAULT_COLUMNS: Record<ColumnId, boolean> = {
  method: true,
  url: true,
  status: true,
  error: false,
  type: true,
  initiator: false,
  protocol: false,
  priority: false,
  cache: false,
  size: true,
  time: true,
  waterfall: true,
}

/** Modal surfaces are mutually exclusive, so one discriminated union models them all. */
export type DialogState = { type: 'none' } | OpenDialog

export type OpenDialog =
  | { type: 'palette' }
  | { type: 'shortcuts' }
  | { type: 'note'; entryId: number }
  | {
      type: 'diff'
      /** What to step through, starting at `index`. */
      pairs: readonly EntryPair[]
      index: number
      /** File names, when the two sides come from different captures. */
      captures?: readonly [before: string, after: string]
      /** What to call the two sides, when their numbers don't tell them apart. */
      titles?: readonly [before: string, after: string]
      /** The dialog to return to. */
      back?: OpenDialog
    }
  | { type: 'replay'; entryId: number }
  | { type: 'captures' }
  | { type: 'rename'; capture: Pick<SavedCapture, 'id' | 'fileName' | 'isOpen'>; back?: OpenDialog }
  | { type: 'discard'; title: string; confirmLabel: string; alternative?: string; onConfirm: () => void }

export interface UiSlice {
  theme: ThemePreference
  view: ViewId
  inspectorOpen: boolean
  inspectorTab: InspectorTab
  sidebarOpen: boolean
  /** The filters on a narrow screen, where they cover the list. They never start out open there. */
  filterSheetOpen: boolean
  columns: Record<ColumnId, boolean>
  columnWidths: ColumnWidths
  urlPreviews: boolean
  /** Lists requests under the page they belong to, when a capture has more than one. */
  groupByPage: boolean
  /** Whether what is exported takes its notes and pins along. */
  exportAnnotations: boolean
  /** Ids of the pages whose requests are folded away. */
  collapsedPages: string[]
  diffLayout: DiffLayout
  /** Whether long lines of code go on below instead of to the side. */
  wrapLines: boolean
  lineNumbers: boolean
  scrollTop: number
  /** The part that is shown of the time scales that aren't shown in full, by what they are for. */
  zooms: Readonly<Record<string, Span>>
  dialog: DialogState

  setTheme: (theme: ThemePreference) => void
  setView: (view: ViewId) => void
  setInspectorOpen: (open: boolean) => void
  setInspectorTab: (tab: InspectorTab) => void
  setSidebarOpen: (open: boolean) => void
  setFilterSheetOpen: (open: boolean) => void
  toggleColumn: (column: ColumnId) => void
  /** Replaces all of them; an empty object gives every column its usual width. */
  setColumnWidths: (widths: ColumnWidths) => void
  setUrlPreviews: (enabled: boolean) => void
  setGroupByPage: (enabled: boolean) => void
  setExportAnnotations: (enabled: boolean) => void
  togglePage: (id: string) => void
  setCollapsedPages: (ids: string[]) => void
  setDiffLayout: (layout: DiffLayout) => void
  setWrapLines: (enabled: boolean) => void
  setLineNumbers: (enabled: boolean) => void
  setScrollTop: (top: number) => void
  /** Without a span the whole time scale is shown. */
  setZoom: (scale: string, span: Span | null) => void
  openDialog: (dialog: OpenDialog) => void
  closeDialog: () => void
}

export const createUiSlice: SliceCreator<UiSlice> = (set, get) => ({
  theme: 'system',
  view: 'requests',
  inspectorOpen: false,
  inspectorTab: 'headers',
  sidebarOpen: true,
  filterSheetOpen: false,
  columns: DEFAULT_COLUMNS,
  columnWidths: {},
  urlPreviews: true,
  groupByPage: true,
  exportAnnotations: true,
  collapsedPages: [],
  diffLayout: 'split',
  wrapLines: true,
  lineNumbers: true,
  scrollTop: 0,
  zooms: {},
  dialog: { type: 'none' },

  setTheme: (theme) => set({ theme }),
  setView: (view) => set({ view }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen: inspectorOpen && get().selectedId !== null }),
  setInspectorTab: (inspectorTab) => set({ inspectorTab }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setFilterSheetOpen: (filterSheetOpen) => set({ filterSheetOpen }),
  toggleColumn: (column) => set({ columns: { ...get().columns, [column]: !get().columns[column] } }),
  setColumnWidths: (columnWidths) => set({ columnWidths }),
  setUrlPreviews: (urlPreviews) => set({ urlPreviews }),
  setGroupByPage: (groupByPage) => set({ groupByPage }),
  setExportAnnotations: (exportAnnotations) => set({ exportAnnotations }),
  togglePage: (id) => set({ collapsedPages: toggled(get().collapsedPages, id) }),
  setCollapsedPages: (collapsedPages) => set({ collapsedPages }),
  setDiffLayout: (diffLayout) => set({ diffLayout }),
  setWrapLines: (wrapLines) => set({ wrapLines }),
  setLineNumbers: (lineNumbers) => set({ lineNumbers }),
  setScrollTop: (scrollTop) => set({ scrollTop }),
  setZoom: (scale, span) => {
    const { [scale]: previous, ...others } = get().zooms
    if (span) {
      const away = !isLast(span, get().range.end) && unfollowed(get())
      set({ zooms: { ...others, [scale]: span }, ...away })
    } else if (previous) set({ zooms: others })
  },
  openDialog: (dialog) => set({ dialog }),
  closeDialog: () => set({ dialog: { type: 'none' } }),
})
