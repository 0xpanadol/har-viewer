import { SearchX } from 'lucide-react'
import { useRef, useState } from 'react'
import { PhaseLegend } from '@/components/charts'
import { MethodLabel } from '@/components/http-labels'
import { LoadMarkerLegend, LoadMarkers, LoadTimes } from '@/components/load-markers'
import { STATUS_DOT } from '@/components/status-colors'
import { TimeAxisLabels, TimeGridLines } from '@/components/time-axis'
import { EmptyState } from '@/components/ui/empty-state'
import { isHeading, type ListRow, type Page, type PageHeading } from '@/har/pages'
import { entryStatusGroup } from '@/har/parse'
import { phaseSegments } from '@/har/timings'
import type { CaptureRange, Entry } from '@/har/types'
import { useElementWidth } from '@/hooks/use-element-size'
import { cn } from '@/lib/cn'
import { formatDuration } from '@/lib/format'
import { niceTicks, tickCountFor } from '@/lib/ticks'
import { useAppStore } from '@/store'
import {
  selectIsGrouped,
  selectPageMap,
  selectRows,
  selectTimeScale,
  selectVisiblePages,
} from '@/store/selectors'
import { FilterToolbar } from '../filters/filter-toolbar'
import { GroupByPageButton } from '../pages/group-by-page-button'
import { PageToggle } from '../pages/page-toggle'
import { useVirtualRows, type Placement } from '../requests/use-virtual-rows'
import { PhaseTooltip } from './phase-tooltip'

const ROW = 28

/** The column with the names. The rest of the width is for the chart. */
const label = 'flex h-full w-(--label) shrink-0 items-center border-r px-3 text-xs'
const chart = 'relative mx-3 h-full flex-1'

const durationOf = (range: CaptureRange) => Math.max(1, range.end - range.start)

function Axis({ range, tickCount }: { range: CaptureRange; tickCount: number }) {
  const duration = durationOf(range)
  return (
    <div className={cn(chart, 'text-xs text-muted-foreground')}>
      <TimeAxisLabels ticks={niceTicks(duration, tickCount)} duration={duration} />
    </div>
  )
}

/** Time lines and load events behind a stretch of rows that share a time scale. */
function Grid({
  range,
  tickCount,
  pages,
  top,
  height,
}: {
  range: CaptureRange
  tickCount: number
  pages: readonly Page[]
  top: number
  height: number
}) {
  const duration = durationOf(range)
  return (
    <div
      className="pointer-events-none absolute right-3 left-[calc(var(--label)+0.75rem)]"
      style={{ top, height }}
    >
      <TimeGridLines ticks={niceTicks(duration, tickCount)} duration={duration} />
      {pages.map((page) => (
        <LoadMarkers key={page.id} page={page} range={range} />
      ))}
    </div>
  )
}

/** Names a page and is the time axis for its requests. */
function PageRow({
  heading,
  tickCount,
  onToggle,
  style,
  className,
}: Placement & { heading: PageHeading; tickCount: number; onToggle: () => void }) {
  return (
    <div style={style} className={cn('flex items-center border-b bg-muted', className)}>
      <div className={cn(label, 'px-0')}>
        <PageToggle heading={heading} onToggle={onToggle} className="w-full px-2" />
      </div>
      {heading.collapsed ? (
        <div className={cn(chart, 'flex items-center gap-4 text-xs text-muted-foreground')}>
          <LoadTimes page={heading.page} />
        </div>
      ) : (
        <Axis range={heading.page.range} tickCount={tickCount} />
      )}
    </div>
  )
}

interface EntryRowProps extends Placement {
  entry: Entry
  range: CaptureRange
  selected: boolean
  onHover: (hover: Hover) => void
}

function EntryRow({ entry, range, selected, onHover, style, className }: EntryRowProps) {
  const duration = durationOf(range)
  const segments = phaseSegments(entry)
  const total = segments.reduce((sum, s) => sum + s.duration, 0) || 1
  const left = ((entry.startTime - range.start) / duration) * 100
  const width = (entry.time / duration) * 100
  const name =
    entry.operation?.name || entry.path.split('?')[0]!.split('/').filter(Boolean).pop() || entry.host
  return (
    <div
      role="button"
      tabIndex={-1}
      onClick={() => useAppStore.getState().inspect(entry.id, 'timing')}
      onMouseMove={(e) => onHover({ entry, from: range.start, x: e.clientX, y: e.clientY })}
      style={style}
      className={cn(
        'flex cursor-default items-center border-b border-border/40 hover:bg-muted/50',
        selected && 'bg-selection-strong',
        className,
      )}
    >
      <div className={cn(label, 'gap-2')}>
        <span className={cn('size-1.5 shrink-0 rounded-full', STATUS_DOT[entryStatusGroup(entry)])} />
        <MethodLabel method={entry.method} className="hidden w-12 shrink-0 text-2xs sm:inline" />
        <span className="truncate font-mono" title={entry.url}>
          {name}
        </span>
      </div>
      <div className={chart}>
        <div
          className="absolute top-1/2 flex h-3 -translate-y-1/2 items-center gap-px"
          style={{ left: `${left}%`, width: `max(2px, ${width}%)` }}
        >
          {segments.map((s) => (
            <span
              key={s.key}
              className={cn('h-full min-w-px first:rounded-l-[2px] last:rounded-r-[4px]', s.swatch)}
              style={{ flexGrow: s.duration / total }}
            />
          ))}
          <span
            className={cn(
              'absolute font-mono text-2xs whitespace-nowrap text-muted-foreground tabular',
              left + width < 90
                ? 'left-full pl-1.5'
                : left > 10
                  ? 'right-full pr-1.5'
                  : 'right-1 rounded-[2px] bg-background px-1',
            )}
          >
            {formatDuration(entry.time)}
          </span>
        </div>
      </div>
    </div>
  )
}

/** Where the requests of each page are, in rows. */
function pageStretches(rows: readonly ListRow[]) {
  const headings = rows.flatMap((row, index) => (isHeading(row) ? { index, page: row.page } : []))
  return headings.map(({ index, page }, i) => ({
    page,
    from: index + 1,
    to: headings[i + 1]?.index ?? rows.length,
  }))
}

interface Hover {
  entry: Entry
  from: number
  x: number
  y: number
}

function WaterfallChart({ rows }: { rows: ListRow[] }) {
  const grouped = useAppStore(selectIsGrouped)
  const pages = useAppStore(selectPageMap)
  const visiblePages = useAppStore(selectVisiblePages)
  const timeScale = useAppStore(selectTimeScale)
  const selectedId = useAppStore((s) => s.selectedId)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<Hover | null>(null)
  const { items, height, place, beforeFold } = useVirtualRows(rows, ROW, scrollRef)
  const axisRef = useRef<HTMLDivElement>(null)
  const tickCount = tickCountFor(useElementWidth(axisRef))

  const stretches = pageStretches(rows).filter(({ from, to }) =>
    items.some(({ index }) => index >= from && index < to),
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col [--label:9rem] sm:[--label:18.75rem]">
      {!grouped && (
        <div className="flex h-8 shrink-0 border-b bg-panel">
          <div className={cn(label, 'font-medium text-muted-foreground')}>Request</div>
          <Axis range={timeScale} tickCount={tickCount} />
        </div>
      )}

      <div
        ref={scrollRef}
        className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
        onMouseLeave={() => setHover(null)}
      >
        <div className="relative" style={{ height }}>
          <div ref={axisRef} className="absolute right-3 left-[calc(var(--label)+0.75rem)]" />
          {grouped ? (
            stretches.map(({ page, from, to }) => (
              <Grid
                key={page.id}
                range={page.range}
                tickCount={tickCount}
                pages={[page]}
                top={from * ROW}
                height={(to - from) * ROW}
              />
            ))
          ) : (
            <Grid range={timeScale} tickCount={tickCount} pages={visiblePages} top={0} height={height} />
          )}
          {items.map((item) => {
            const row = rows[item.index]
            if (!row) return null
            if (isHeading(row)) {
              return (
                <PageRow
                  key={item.key}
                  heading={row}
                  tickCount={tickCount}
                  onToggle={() => beforeFold(item)}
                  {...place(item)}
                />
              )
            }
            return (
              <EntryRow
                key={item.key}
                entry={row}
                range={(grouped && pages.get(row.page)?.range) || timeScale}
                selected={row.id === selectedId}
                onHover={setHover}
                {...place(item)}
              />
            )
          })}
        </div>
      </div>
      {hover && <PhaseTooltip {...hover} />}
    </div>
  )
}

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
