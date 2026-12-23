import type { StateCreator } from 'zustand'
import type { AppSlice } from './app-slice'
import type { CaptureSlice } from './capture-slice'
import type { FilterSlice } from './filter-slice'
import type { LibrarySlice } from './library-slice'
import type { LiveSlice } from './live-slice'
import type { SelectionSlice } from './selection-slice'
import type { UiSlice } from './ui-slice'

export type AppState = AppSlice &
  CaptureSlice &
  FilterSlice &
  LibrarySlice &
  LiveSlice &
  SelectionSlice &
  UiSlice

export type SliceCreator<T> = StateCreator<AppState, [['zustand/persist', unknown]], [], T>
