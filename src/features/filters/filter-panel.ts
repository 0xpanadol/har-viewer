import { isDesktop, useIsDesktop } from '@/hooks/use-media-query'
import { useAppStore, type AppState } from '@/store'

const isShown = (state: AppState, desktop: boolean) => (desktop ? state.sidebarOpen : state.filterSheetOpen)

/** Whether the filters are open: next to the list, or over it where there is no room. */
export function useFiltersShown(): boolean {
  const desktop = useIsDesktop()
  return useAppStore((s) => isShown(s, desktop))
}

export const areFiltersShown = (state: AppState): boolean => isShown(state, isDesktop())

export function toggleFilters(): void {
  const state = useAppStore.getState()
  const open = !areFiltersShown(state)
  if (isDesktop()) state.setSidebarOpen(open)
  else state.setFilterSheetOpen(open)
}
