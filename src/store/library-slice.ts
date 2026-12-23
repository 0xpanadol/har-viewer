import type { CaptureInfo } from '@/har/capture-info'
import type { SliceCreator } from './types'

/** A capture that is kept in this browser. */
export interface SavedCapture extends CaptureInfo {
  id: string
  /** When something was last done with it. */
  usedAt: number
  /** Whether it is the one that this tab shows. */
  isOpen: boolean
  isOpenElsewhere: boolean
}

export interface LibrarySlice {
  /** Used last first. Null until they have been looked up. */
  savedCaptures: SavedCapture[] | null
  setSavedCaptures: (captures: SavedCapture[]) => void
}

export const createLibrarySlice: SliceCreator<LibrarySlice> = (set) => ({
  savedCaptures: null,
  setSavedCaptures: (savedCaptures) => set({ savedCaptures }),
})
