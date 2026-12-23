import type { SliceCreator } from './types'

/** What the browser says about the app itself. */
export interface AppSlice {
  /** Whether it can be installed from here. */
  canInstall: boolean
  /** Whether a newer version is there, and only needs a reload. */
  updateReady: boolean

  setCanInstall: (canInstall: boolean) => void
  setUpdateReady: (updateReady: boolean) => void
}

export const createAppSlice: SliceCreator<AppSlice> = (set) => ({
  canInstall: false,
  updateReady: false,

  setCanInstall: (canInstall) => set({ canInstall }),
  setUpdateReady: (updateReady) => set({ updateReady }),
})
