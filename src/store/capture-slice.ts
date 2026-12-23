import { annotationsIn, type Annotations } from '@/har/annotations'
import type { SourceFile } from '@/har/capture-info'
import { EMPTY_CRITERIA } from '@/har/filter'
import { mergeLog } from '@/har/merge'
import { captureRange, growRange, toEntries, toEntry } from '@/har/parse'
import type { CaptureRange, Entry, HarEntry, HarLog, WebSocketMessage } from '@/har/types'
import { endingAt } from '@/lib/time-scale'
import { isFollowing } from './live-slice'
import type { SessionState } from './session-state'
import type { SliceCreator } from './types'

const UNDO_LIMIT = 20

export interface LoadingState {
  label: string
  detail?: string
  /** 0–1, or null for indeterminate. */
  progress: number | null
}

export interface Comparison {
  fileName: string
  entries: Entry[]
}

export interface OpenCaptureInput {
  log: HarLog
  fileName: string
  files?: SourceFile[]
  /** Stable ids from a persisted session. */
  ids?: number[]
  /** The filters, notes and so on of a restored session. A capture without one starts clean. */
  state?: Partial<SessionState>
}

export type CaptureSource = 'file' | 'live'
export type LiveStatus = 'connecting' | 'open' | 'closed'
export interface LiveInfo {
  status: LiveStatus
  label: string
}
export interface LiveEntry {
  id: number
  entry: HarEntry
}

export interface CaptureSlice {
  fileName: string
  /** What the capture was read from, as far as that is known. */
  files: SourceFile[]
  log: HarLog | null
  entries: Entry[]
  range: CaptureRange
  /** The entries the saved session holds; null without one (no capture, live, or first save pending). */
  savedEntries: Entry[] | null
  undoStack: Entry[][]
  comparison: Comparison | null
  loading: LoadingState | null

  source: CaptureSource
  live: LiveInfo | null
  setLoading: (loading: LoadingState | null) => void
  openCapture: (input: OpenCaptureInput) => void
  /** Adds a log to the open capture, which keeps its notes, pins, filters and selection. */
  mergeCapture: (input: { log: HarLog; fileName: string; files?: SourceFile[] }) => void
  renameCapture: (fileName: string) => void
  closeCapture: () => void
  removeEntries: (ids: readonly number[], nextSelectedId: number | null) => void
  undoRemove: () => boolean
  /** Records which entries were written to the saved session, or null while the first save is pending. */
  markSaved: (entries: Entry[] | null) => void
  setComparison: (comparison: Comparison | null) => void
  setLive: (live: LiveInfo | null) => void
  openLive: (input: { label: string; creator?: { name: string; version: string } }) => void
  snapshotLive: (entries: readonly LiveEntry[]) => void
  upsertLiveEntries: (entries: readonly LiveEntry[]) => void
  appendLiveWsMessages: (id: number, messages: readonly WebSocketMessage[]) => void
  removeLiveEntries: (ids: readonly number[]) => void
}

const RESET_PER_FILE = {
  selectedId: null,
  checkedIds: [],
  pinnedIds: [],
  notes: {},
  collapsedPages: [],
  scrollTop: 0,
  zooms: {},
  seenEntries: null,
  inspectorOpen: false,
}

/** What there is with the notes and pins that added requests came with. */
function annotatedWith(
  { notes, pinnedIds }: Annotations,
  added: readonly Entry[],
  before?: ReadonlyMap<number, Entry>,
): Annotations {
  const found = annotationsIn(added, before)
  return {
    notes: Object.keys(found.notes).length ? { ...notes, ...found.notes } : notes,
    pinnedIds: found.pinnedIds.length ? [...new Set([...pinnedIds, ...found.pinnedIds])] : pinnedIds,
  }
}

export const createCaptureSlice: SliceCreator<CaptureSlice> = (set, get) => ({
  fileName: '',
  files: [],
  log: null,
  entries: [],
  range: { start: 0, end: 0 },
  savedEntries: null,
  undoStack: [],
  comparison: null,
  loading: null,

  source: 'file',
  live: null,
  setLoading: (loading) => set({ loading }),

  openCapture: ({ log, fileName, files = [], ids, state }) => {
    const entries = toEntries(log, ids)
    set({
      source: 'file',
      live: null,
      log,
      fileName,
      files,
      entries,
      range: captureRange(entries),
      savedEntries: state ? entries : null,
      undoStack: [],
      comparison: null,
      loading: null,
      ...RESET_PER_FILE,
      ...annotationsIn(entries),
      ...EMPTY_CRITERIA,
      view: 'requests',
      ...state,
    })
  },

  mergeCapture: ({ log: added, fileName, files = [] }) => {
    const s = get()
    if (!s.log) return
    const { log, entries } = mergeLog(s.log, s.entries, added)
    const range = captureRange(entries)
    // The window is relative to the start of the capture, which the added requests may move.
    const shift = s.range.start - range.start
    // Deletions can't be undone past a merge, and what was noted on them must not end up on the
    // added requests, which may get the same ids.
    const present = new Set(s.entries.map((e) => e.id))
    const kept = {
      notes: Object.fromEntries(Object.entries(s.notes).filter(([id]) => present.has(Number(id)))),
      pinnedIds: s.pinnedIds.filter((id) => present.has(id)),
    }
    set({
      source: 'file',
      live: null,
      log,
      fileName,
      files: [...s.files, ...files],
      entries,
      range,
      undoStack: [],
      loading: null,
      ...annotatedWith(
        kept,
        entries.filter((e) => !present.has(e.id)),
      ),
      timeWindow: s.timeWindow && [s.timeWindow[0] + shift, s.timeWindow[1] + shift],
    })
  },

  renameCapture: (fileName) => set({ fileName }),

  closeCapture: () =>
    set({
      source: 'file',
      live: null,
      log: null,
      fileName: '',
      files: [],
      entries: [],
      range: { start: 0, end: 0 },
      savedEntries: null,
      undoStack: [],
      comparison: null,
      ...RESET_PER_FILE,
      ...EMPTY_CRITERIA,
    }),

  removeEntries: (ids, nextSelectedId) => {
    const doomed = new Set(ids)
    const { entries, undoStack, selectedId, checkedIds } = get()
    set({
      entries: entries.filter((e) => !doomed.has(e.id)),
      undoStack: [...undoStack.slice(-(UNDO_LIMIT - 1)), entries],
      checkedIds: checkedIds.filter((id) => !doomed.has(id)),
      ...(selectedId !== null && doomed.has(selectedId)
        ? { selectedId: nextSelectedId, inspectorOpen: nextSelectedId !== null && get().inspectorOpen }
        : {}),
    })
  },

  undoRemove: () => {
    const { undoStack } = get()
    const previous = undoStack.at(-1)
    if (!previous) return false
    set({ entries: previous, undoStack: undoStack.slice(0, -1) })
    return true
  },

  markSaved: (savedEntries) => set({ savedEntries }),

  setComparison: (comparison) => set({ comparison }),

  setLive: (live) => set({ live }),

  openLive: ({ label, creator }) => {
    const wasLive = get().source === 'live'
    if (wasLive) {
      set({ live: { status: 'open', label }, fileName: label })
      return
    }
    set({
      source: 'live',
      live: { status: 'open', label },
      fileName: label,
      files: [],
      log: { version: '1.2', creator, pages: [], entries: [] },
      entries: [],
      range: { start: 0, end: 0 },
      savedEntries: null,
      undoStack: [],
      comparison: null,
      loading: null,
      ...RESET_PER_FILE,
      ...EMPTY_CRITERIA,
      view: 'requests' as const,
    })
  },

  snapshotLive: (incoming) => {
    if (get().source !== 'live') return
    const entries = incoming.map(({ id, entry }) => toEntry(entry, id))
    const present = new Set(entries.map((e) => e.id))
    const { entries: previous, selectedId, checkedIds, inspectorOpen } = get()
    const before = new Map(previous.map((e) => [e.id, e]))
    const nextSelected = selectedId !== null && present.has(selectedId) ? selectedId : null
    set({
      entries,
      range: captureRange(entries),
      selectedId: nextSelected,
      inspectorOpen: nextSelected !== null && inspectorOpen,
      checkedIds: checkedIds.filter((id) => present.has(id)),
      ...annotatedWith(get(), entries, before),
    })
  },

  upsertLiveEntries: (incoming) => {
    if (get().source !== 'live' || incoming.length === 0) return
    const { entries, range } = get()
    const existingById = new Map(entries.map((e) => [e.id, e]))
    const byId = new Map<number, Entry>()
    for (const { id, entry } of incoming) {
      const next = toEntry(entry, id)
      const messages = (byId.get(id) ?? existingById.get(id))?.raw._webSocketMessages
      if (messages && !next.raw._webSocketMessages) next.raw = { ...next.raw, _webSocketMessages: messages }
      byId.set(id, next)
    }
    const replaced = new Set<number>()
    const nextEntries = entries.map((e) => {
      const updated = byId.get(e.id)
      if (!updated) return e
      replaced.add(e.id)
      return updated
    })
    for (const [id, e] of byId) {
      if (!replaced.has(id)) nextEntries.push(e)
    }
    let nextRange = range
    for (const e of byId.values()) nextRange = growRange(nextRange, e)
    set({
      entries: nextEntries,
      range: nextRange,
      // A closer look at the last seconds stays one.
      ...(isFollowing(get()) && { zooms: endingAt(get().zooms, nextRange.end) }),
      ...annotatedWith(get(), [...byId.values()], existingById),
    })
  },

  appendLiveWsMessages: (id, messages) => {
    if (get().source !== 'live' || messages.length === 0) return
    const { entries } = get()
    const idx = entries.findIndex((e) => e.id === id)
    if (idx === -1) return
    const current = entries[idx]!
    const updated: Entry = {
      ...current,
      raw: {
        ...current.raw,
        _webSocketMessages: [...(current.raw._webSocketMessages ?? []), ...messages],
      },
    }
    const nextEntries = entries.slice()
    nextEntries[idx] = updated
    set({ entries: nextEntries })
  },

  removeLiveEntries: (ids) => {
    if (get().source !== 'live' || ids.length === 0) return
    const doomed = new Set(ids)
    const { entries, selectedId, checkedIds } = get()
    const dropSelected = selectedId !== null && doomed.has(selectedId)
    set({
      entries: entries.filter((e) => !doomed.has(e.id)),
      checkedIds: checkedIds.filter((id) => !doomed.has(id)),
      ...(dropSelected ? { selectedId: null, inspectorOpen: false } : {}),
    })
  },
})
