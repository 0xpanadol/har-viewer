import { EMPTY_CRITERIA, type FilterCriteria } from '@/har/filter'
import { pick } from '@/lib/pick'
import { tryStorage } from '@/lib/web-storage'
import type { AppState } from './types'

const SESSION_KEYS = [
  'view',
  'inspectorOpen',
  'inspectorTab',
  'scrollTop',
  'sort',
  'selectedId',
  'checkedIds',
  'pinnedIds',
  'notes',
  ...(Object.keys(EMPTY_CRITERIA) as (keyof FilterCriteria)[]),
] as const satisfies readonly (keyof AppState)[]

/** What belongs to one capture. Every saved session keeps its own, unlike the shared preferences. */
export type SessionState = Pick<AppState, (typeof SESSION_KEYS)[number]>

export const pickSessionState = (state: AppState): SessionState => pick(state, SESSION_KEYS)

export const sameSessionState = (a: AppState, b: AppState): boolean =>
  SESSION_KEYS.every((key) => a[key] === b[key])

/*
 * Kept in localStorage next to the capture in IndexedDB (see services/session), because it is small
 * and has to be written at once: a note must survive a reload that follows right after it.
 */

const PREFIX = 'har-viewer:session:'

interface StoredState {
  usedAt: number
  state: Partial<SessionState>
}

export function readSessionState(id: string): StoredState {
  const stored = tryStorage(
    () => JSON.parse(localStorage.getItem(PREFIX + id) ?? 'null') as StoredState | null,
  )
  return stored ?? { usedAt: 0, state: {} }
}

export function writeSessionState(id: string, state: Partial<SessionState>): void {
  const stored: StoredState = { usedAt: Date.now(), state }
  tryStorage(() => localStorage.setItem(PREFIX + id, JSON.stringify(stored)))
}

export function deleteSessionState(id: string): void {
  tryStorage(() => localStorage.removeItem(PREFIX + id))
}

export function sessionStateIds(): string[] {
  const keys = tryStorage(() => Object.keys(localStorage)) ?? []
  return keys.filter((key) => key.startsWith(PREFIX)).map((key) => key.slice(PREFIX.length))
}
