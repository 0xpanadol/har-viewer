import { SearchX } from 'lucide-react'
import { PhaseLegend } from '@/components/charts'
import { LoadMarkerLegend } from '@/components/load-markers'
import { EmptyState } from '@/components/ui/empty-state'
import { useAppStore } from '@/store'
import { selectRows, selectVisiblePages } from '@/store/selectors'
import { FilterToolbar } from '../filters/filter-toolbar'
import { GroupByPageButton } from '../pages/group-by-page-button'
import { WaterfallChart } from './waterfall-chart'

export function WaterfallView() {
  const rows = useAppStore(selectRows)
  const pages = useAppStore(selectVisiblePages)
  return (
    <div className="flex h-full min-h-0 flex-col">
      <FilterToolbar actions={<GroupByPageButton />} />
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b px-3 py-2">
        <PhaseLegend />
        <span className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
          <LoadMarkerLegend pages={pages} />
        </span>
      </div>
      {rows.length ? (
        <WaterfallChart rows={rows} />
      ) : (
        <EmptyState
          icon={<SearchX />}
          title="No requests match"
          description="Adjust the filters to see the waterfall."
          className="flex-1"
        />
      )}
    </div>
  )
}
