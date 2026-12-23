import { SearchX } from 'lucide-react'
import { useRef, useState } from 'react'
import { Legend } from '@/components/charts'
import { LoadMarkerLegend, LoadMarkers } from '@/components/load-markers'
import { PageStarts } from '@/components/page-starts'
import { TimeAxisLabels, TimeGridLines } from '@/components/time-axis'
import { EmptyState } from '@/components/ui/empty-state'
import type { Entry } from '@/har/types'
import { useElementWidth } from '@/hooks/use-element-size'
import { cn } from '@/lib/cn'
import { pluralize } from '@/lib/format'
import { niceTicks, tickCountFor } from '@/lib/ticks'
import { useAppStore } from '@/store'
import { selectPages, selectTimeScale, selectVisiblePages, useVisibleEntries } from '@/store/selectors'
import { FilterToolbar } from '../filters/filter-toolbar'
import { PhaseTooltip } from '../waterfall/phase-tooltip'
import { packLanes } from './pack-lanes'
import { PagesLane } from './pages-lane'

const BAR = 8
const GAP = 2

const barTone = (e: Entry) =>
  e.status === 0 || e.status >= 500
    ? 'bg-chart-critical'
    : e.status >= 400
      ? 'bg-chart-warning'
      : 'bg-chart-series'

const LEGEND = [
  { label: 'Success / redirect', swatch: 'bg-chart-series' },
  { label: '4xx', swatch: 'bg-chart-warning' },
  { label: '5xx / failed', swatch: 'bg-chart-critical' },
]

export function TimelineView() {
  const entries = useVisibleEntries()
  const range = useAppStore(selectTimeScale)
  const pages = useAppStore(selectVisiblePages).filter((page) => page.number > 0)
  const hasSeveral = useAppStore((s) => selectPages(s).length > 1)
  const selectedId = useAppStore((s) => s.selectedId)
  const [hover, setHover] = useState<{ entry: Entry; x: number; y: number } | null>(null)

  const lanes = packLanes(entries)
  const duration = Math.max(1, range.end - range.start)
  const axisRef = useRef<HTMLDivElement>(null)
  const ticks = niceTicks(duration, tickCountFor(useElementWidth(axisRef)))

  return (
    <div className="flex h-full min-h-0 flex-col">
      <FilterToolbar />
      <div className="flex shrink-0 items-center gap-4 border-b px-3 py-2">
        <p className="text-xs text-muted-foreground">
          Each lane is a domain; stacked bars are requests in flight at the same time.
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <Legend items={LEGEND} />
          <LoadMarkerLegend pages={pages} />
        </div>
      </div>
      {!entries.length ? (
        <EmptyState
          icon={<SearchX />}
          title="No requests match"
          description="Adjust the filters to see the timeline."
          className="flex-1"
        />
      ) : (
        <div
          className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto [--label:7.5rem] sm:[--label:15rem]"
          onMouseLeave={() => setHover(null)}
        >
          <div className="sticky top-0 z-10 flex h-8 border-b bg-panel text-xs text-muted-foreground">
            <div className="flex w-(--label) shrink-0 items-center border-r px-3 font-medium">Domain</div>
            <div ref={axisRef} className="relative mx-3 flex-1">
              <TimeAxisLabels ticks={ticks} duration={duration} />
            </div>
          </div>
          {hasSeveral && pages.length > 0 && <PagesLane pages={pages} range={range} />}
          {lanes.map((lane) => (
            <div key={lane.host} className="flex border-b border-border/60">
              <div className="flex w-(--label) shrink-0 flex-col justify-center gap-0.5 border-r px-3 py-2">
                <span className="truncate font-mono text-xs" title={lane.host}>
                  {lane.host || '(no host)'}
                </span>
                <span className="text-2xs text-subtle-foreground tabular">
                  {pluralize(lane.count, 'request')}
                  {lane.errors > 0 && <span className="text-danger"> · {lane.errors} failed</span>}
                </span>
              </div>
              <div
                className="relative mx-3 flex-1 py-2"
                style={{ height: lane.rows.length * (BAR + GAP) + 16 }}
              >
                <TimeGridLines ticks={ticks} duration={duration} />
                {pages.length === 1 ? (
                  <LoadMarkers page={pages[0]!} range={range} />
                ) : (
                  <PageStarts pages={pages} range={range} />
                )}
                {lane.rows.map((row, r) =>
                  row.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      aria-label={`${entry.method} ${entry.url}`}
                      onClick={() => useAppStore.getState().inspect(entry.id, 'timing')}
                      onMouseMove={(e) => setHover({ entry, x: e.clientX, y: e.clientY })}
                      className={cn(
                        'absolute rounded-l-[1px] rounded-r-[3px] outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring',
                        barTone(entry),
                        entry.id === selectedId && 'ring-2 ring-foreground',
                      )}
                      style={{
                        top: 8 + r * (BAR + GAP),
                        height: BAR,
                        left: `${((entry.startTime - range.start) / duration) * 100}%`,
                        width: `max(3px, ${(entry.time / duration) * 100}%)`,
                      }}
                    />
                  )),
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {hover && <PhaseTooltip entry={hover.entry} x={hover.x} y={hover.y} from={range.start} />}
    </div>
  )
}
