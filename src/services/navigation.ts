import { isHeading, isRequest } from '@/har/pages'
import { useAppStore, type AppState } from '@/store'
import { selectEntryMap, selectListedEntries, selectRows } from '@/store/selectors'

export type Step = number | 'first' | 'last'

/** Where to go from a selected request that isn't listed: on from the heading of its collapsed page. */
function stepFromCollapsed(state: AppState, step: number, last: number): number {
  const page = state.selectedId === null ? undefined : selectEntryMap(state).get(state.selectedId)?.page
  const rows = selectRows(state)
  const heading = rows.findIndex((row) => isHeading(row) && row.page.id === page)
  if (heading === -1) return step > 0 ? 0 : last
  const above = rows.slice(0, heading).filter(isRequest).length
  return step > 0 ? above : above - 1
}

/** Moves the selection through the listed requests (keyboard + inspector prev/next). */
export function moveSelection(step: Step): void {
  const state = useAppStore.getState()
  const listed = selectListedEntries(state)
  if (!listed.length) return
  const last = listed.length - 1
  const current = listed.findIndex((e) => e.id === state.selectedId)
  let next: number
  if (step === 'first') next = 0
  else if (step === 'last') next = last
  else if (current === -1) next = stepFromCollapsed(state, step, last)
  else next = current + step
  state.select(listed[Math.min(last, Math.max(0, next))]!.id)
}
