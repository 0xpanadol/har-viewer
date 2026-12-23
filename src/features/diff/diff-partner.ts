import { endpointKey } from '@/har/compare'
import type { Entry } from '@/har/types'
import { useAppStore, type AppState } from '@/store'
import { selectEntryMap } from '@/store/selectors'

/** Compares two requests of the capture, the earlier one first. */
export function openDiff(a: Entry, b: Entry): void {
  const pair = a.startTime <= b.startTime ? ([a, b] as const) : ([b, a] as const)
  useAppStore.getState().openDialog({ type: 'diff', pairs: [pair], index: 0 })
}

/** The two ticked requests, if exactly two are ticked. */
export function tickedPair(state: AppState): [Entry, Entry] | null {
  if (state.checkedIds.length !== 2) return null
  const [a, b] = state.checkedIds.map((id) => selectEntryMap(state).get(id))
  return a && b ? [a, b] : null
}

export interface DiffPartner {
  entry: Entry
  label: string
}

/**
 * What to compare a request with: the inspected one, or a single other ticked one. Failing that the
 * call to the same endpoint before it or, for the first one, after it.
 */
export function diffPartner(state: AppState, entry: Entry): DiffPartner | null {
  const others = state.checkedIds.filter((id) => id !== entry.id)
  const picked =
    state.selectedId !== null && state.selectedId !== entry.id
      ? state.selectedId
      : others.length === 1
        ? others[0]!
        : null
  const chosen = picked === null ? undefined : selectEntryMap(state).get(picked)
  if (chosen) return { entry: chosen, label: `#${chosen.id + 1}` }

  const key = endpointKey(entry)
  const calls = state.entries.filter((e) => endpointKey(e) === key)
  const at = calls.indexOf(entry)
  const previous = calls[at - 1]
  if (previous) return { entry: previous, label: `previous call, #${previous.id + 1}` }
  const next = calls[at + 1]
  return next ? { entry: next, label: `next call, #${next.id + 1}` } : null
}
