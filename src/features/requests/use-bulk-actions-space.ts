import { useAppStore } from '@/store'

/** How much the bar with bulk actions covers at the end of a list, in px: what to leave free there. */
export const useBulkActionsSpace = (): number => useAppStore((s) => (s.checkedIds.length ? 64 : 0))
