import type { CaptureInfo } from '@/har/capture-info'
import { CRITERIA_KEYS } from '@/har/filter'
import { pick } from '@/lib/pick'
import { tryStorage } from '@/lib/web-storage'
import type { AppState } from './types'

const SESSION_KEYS = [
  'view',
  'inspectorOpen',
  'inspectorTab',
  'collapsedPages',
  'scrollTop',
  'sort',
  'selectedId',
  'checkedIds',
  'pinnedIds',
  'notes',
  ...CRITERIA_KEYS,
] as const satisfies readonly (keyof AppState)[]

/** What belongs to one capture. Every saved session keeps its own, unlike the shared preferences. */
export type SessionState = Pick<AppState, (typeof SESSION_KEYS)[number]>

export const pickSessionState = (state: AppState): SessionState => pick(state, SESSION_KEYS)

export const sameSessionState = (a: AppState, b: AppState): boolean =>
  SESSION_KEYS.every((key) => a[key] === b[key])

/*
 * Kept in localStorage next to the capture in IndexedDB (see services/session), because it is small
 * and has to be written at once: a note must survive a reload that follows right after it. It also
 * makes it possible to list the captures without loading them.
 */

const PREFIX = 'har-viewer:session:'

export interface SessionRecord {
  usedAt: number
  state: Partial<SessionState>
  /** Missing for sessions that were saved before captures were listed. */
  info?: CaptureInfo
  /** Whether the user went on from it to another capture, or closed it. */
  isLeft?: boolean
  /** Set while deleting it can still be undone. */
  deletedAt?: number
}

export function readRecord(id: string): SessionRecord {
  const stored = tryStorage(
    () => JSON.parse(localStorage.getItem(PREFIX + id) ?? 'null') as SessionRecord | null,
  )
  return stored ?? { usedAt: 0, state: {} }
}

export function writeRecord(id: string, record: SessionRecord): void {
  tryStorage(() => localStorage.setItem(PREFIX + id, JSON.stringify(record)))
}

export const changeRecord = (id: string, changes: Partial<SessionRecord>) =>
  writeRecord(id, { ...readRecord(id), ...changes })

export function removeRecord(id: string): void {
  tryStorage(() => localStorage.removeItem(PREFIX + id))
}

export function recordIds(): string[] {
  const keys = tryStorage(() => Object.keys(localStorage)) ?? []
  return keys.filter((key) => key.startsWith(PREFIX)).map((key) => key.slice(PREFIX.length))
}
