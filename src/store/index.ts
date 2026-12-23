import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import { pick } from '@/lib/pick'
import { createAppSlice } from './app-slice'
import { createCaptureSlice } from './capture-slice'
import { createFilterSlice } from './filter-slice'
import { createLibrarySlice } from './library-slice'
import { createLiveSlice } from './live-slice'
import { createSelectionSlice } from './selection-slice'
import { pickSessionState, writeRecord } from './session-state'
import type { AppState } from './types'
import { createUiSlice, DEFAULT_COLUMNS } from './ui-slice'

export const STORAGE_KEY = 'har-viewer:state'

/** The id of the only session there was before every tab kept its own. */
const FIRST_SESSION = 'current'

/** Shared by every tab. What belongs to a capture is kept with it instead (see ./session-state). */
const PREFERENCE_KEYS = [
  'theme',
  'sidebarOpen',
  'columns',
  'columnWidths',
  'urlPreviews',
  'groupByPage',
  'exportAnnotations',
  'diffLayout',
  'wrapLines',
  'lineNumbers',
  'savedViews',
] as const
type Preferences = Pick<AppState, (typeof PREFERENCE_KEYS)[number]>

/** Skips writes that change nothing, so a busy tab can't undo what another tab has just set. */
function changesOnly(): StateStorage {
  // Some web views leave it out instead of throwing. Without storage everything stays in memory.
  const storage = localStorage as Storage | undefined
  if (!storage) throw new Error('localStorage is not available')
  let known: string | null = null
  return {
    getItem: (key) => (known = storage.getItem(key)),
    setItem: (key, value) => {
      if (value === known) return
      storage.setItem(key, value)
      known = value
    },
    removeItem: (key) => storage.removeItem(key),
  }
}

let loaded = false

export const useAppStore = create<AppState>()(
  persist(
    (...a) => ({
      ...createAppSlice(...a),
      ...createCaptureSlice(...a),
      ...createFilterSlice(...a),
      ...createLibrarySlice(...a),
      ...createLiveSlice(...a),
      ...createSelectionSlice(...a),
      ...createUiSlice(...a),
    }),
    {
      name: STORAGE_KEY,
      version: 3,
      storage: createJSONStorage(changesOnly),
      partialize: (state): Preferences => pick(state, PREFERENCE_KEYS),
      migrate: (stored, version) => {
        const previous = stored as AppState
        if (version === 2)
          writeRecord(FIRST_SESSION, { usedAt: Date.now(), state: pickSessionState(previous) })
        return pick(previous, PREFERENCE_KEYS)
      },
      merge: (stored, current) => {
        const next = { ...current, ...(stored as Partial<Preferences> | undefined) }
        // Read again when another tab changes a preference; its sidebar shouldn't move this one's.
        const sidebarOpen = loaded ? current.sidebarOpen : next.sidebarOpen
        loaded = true
        return { ...next, sidebarOpen, columns: { ...DEFAULT_COLUMNS, ...next.columns } }
      },
    },
  ),
)

// Stores the defaults on a first visit; otherwise the first change of anything would count as a new
// preference in every open tab.
useAppStore.setState({})

export type { AppState } from './types'
