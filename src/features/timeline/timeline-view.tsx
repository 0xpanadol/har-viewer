import { SearchX } from 'lucide-react'
import { Legend } from '@/components/charts'
import { LoadMarkerLegend } from '@/components/load-markers'
import { EmptyState } from '@/components/ui/empty-state'
import { useAppStore } from '@/store'
import { selectVisiblePages, useVisibleEntries } from '@/store/selectors'
import { FilterToolbar } from '../filters/filter-toolbar'
import { TimelineChart } from './timeline-chart'

const LEGEND = [
  { label: 'Success / redirect', swatch: 'bg-chart-series' },
  { label: '4xx', swatch: 'bg-chart-warning' },
  { label: '5xx / failed', swatch: 'bg-chart-critical' },
]

export function TimelineView() {
  const entries = useVisibleEntries()
  const pages = useAppStore(selectVisiblePages)
  return (
    <div className="flex h-full min-h-0 flex-col">
      <FilterToolbar />
      <div className="flex shrink-0 items-center gap-4 border-b px-3 py-2">
        <p className="text-xs text-muted-foreground">
          Each lane is a domain; stacked bars are requests in flight at the same time.
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <Legend items={LEGEND} />
          <LoadMarkerLegend pages={pages.filter((page) => page.number > 0)} />
        </div>
      </div>
      {entries.length ? (
        <TimelineChart entries={entries} />
      ) : (
        <EmptyState
          icon={<SearchX />}
          title="No requests match"
          description="Adjust the filters to see the timeline."
          className="flex-1"
        />
      )}
    </div>
  )
}
