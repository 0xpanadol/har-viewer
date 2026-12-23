import { ChevronLeft, ChevronRight } from 'lucide-react'
import { MethodLabel } from '@/components/http-labels'
import { LoadTimes } from '@/components/load-markers'
import { STATUS_DOT } from '@/components/status-colors'
import type { PageHeading } from '@/har/pages'
import { entryStatusGroup } from '@/har/parse'
import { phaseSegments, spanOf } from '@/har/timings'
import type { Entry } from '@/har/types'
import { cn } from '@/lib/cn'
import { formatDuration } from '@/lib/format'
import { clip, closeUp, fractionOf, type TimeScale } from '@/lib/time-scale'
import { useAppStore } from '@/store'
import { PageToggle } from '../pages/page-toggle'
import type { Placement } from '../requests/use-virtual-rows'
import type { Band } from '../zoom/use-zoom-gestures'
import { ZoomAxis } from '../zoom/zoom-axis'
import { ZoomButtons } from '../zoom/zoom-buttons'
import { showSpan, type ZoomTarget } from '../zoom/zoom-target'

/** The column with the names. The rest of the width is for the chart. */
export const labelCell = 'flex h-full w-(--label) shrink-0 items-center border-r px-3 text-xs'
export const chartCell = 'relative mx-3 h-full flex-1'

interface PageRowProps extends Placement {
  heading: PageHeading
  target: ZoomTarget
  /** Of the chart, in pixels. */
  width: number
  band: Band | null
  onZoom: (direction: 'in' | 'out') => void
  onToggle: () => void
}

/** Names a page and is the time axis for its requests. */
export function PageRow({ heading, target, width, band, onZoom, onToggle, style, className }: PageRowProps) {
  const { page, collapsed } = heading
  return (
    <div style={style} className={cn('flex items-center border-b bg-muted', className)}>
      <div className={cn(labelCell, 'px-0')}>
        <PageToggle heading={heading} onToggle={onToggle} className="flex-1 px-2" />
        {!collapsed && (
          <ZoomButtons target={target} onZoom={onZoom} of={page.title} className="hidden pr-1 sm:flex" />
        )}
      </div>
      {collapsed ? (
        <div className={cn(chartCell, 'flex items-center gap-4 text-xs text-muted-foreground')}>
          <LoadTimes page={page} />
        </div>
      ) : (
        <ZoomAxis target={target} width={width} band={band} className={chartCell} />
      )}
    </div>
  )
}

/** The phases of a request, as far as they are on the chart. */
function phasesOn(scale: TimeScale, entry: Entry) {
  const segments = phaseSegments(entry)
  const total = segments.reduce((sum, s) => sum + s.duration, 0) || 1
  // Together they may miss the time that was recorded for the request, which is what counts.
  const stretch = entry.time / total
  return segments.flatMap((segment) => {
    const start = entry.startTime + segment.offset * stretch
    const span = clip(scale, { start, end: start + segment.duration * stretch })
    return span ? { ...segment, shown: span.end - span.start } : []
  })
}

function Bar({ entry, scale }: { entry: Entry; scale: TimeScale }) {
  const span = spanOf(entry)
  const shown = clip(scale, span)
  if (!shown) {
    const isBefore = span.end <= scale.shown.start
    const Icon = isBefore ? ChevronLeft : ChevronRight
    return (
      <Icon
        className={cn(
          'absolute top-1/2 size-3 -translate-y-1/2 text-subtle-foreground',
          isBefore ? '-left-1' : '-right-1',
        )}
        aria-label={isBefore ? 'Earlier' : 'Later'}
      />
    )
  }

  const from = fractionOf(scale, shown.start) * 100
  const to = fractionOf(scale, shown.end) * 100
  return (
    <div
      className="absolute top-1/2 h-3 -translate-y-1/2"
      style={{ left: `${from}%`, width: `max(2px, ${to - from}%)` }}
    >
      <div
        className={cn(
          'flex h-full items-center gap-px overflow-hidden',
          shown.start === span.start && 'rounded-l-[2px]',
          shown.end === span.end && 'rounded-r-[4px]',
        )}
      >
        {phasesOn(scale, entry).map((s) => (
          <span key={s.key} className={cn('h-full min-w-px', s.swatch)} style={{ flexGrow: s.shown }} />
        ))}
      </div>
      <span
        className={cn(
          'absolute top-0 font-mono text-2xs whitespace-nowrap text-muted-foreground tabular',
          to < 90
            ? 'left-full pl-1.5'
            : from > 10
              ? 'right-full pr-1.5'
              : 'right-1 rounded-[2px] bg-background px-1',
        )}
      >
        {formatDuration(entry.time)}
      </span>
    </div>
  )
}

export interface Hover {
  entry: Entry
  /** What the start of the request is counted from. */
  from: number
  x: number
  y: number
}

interface EntryRowProps extends Placement {
  entry: Entry
  target: ZoomTarget
  selected: boolean
  onHover: (hover: Hover | null) => void
}

export function EntryRow({ entry, target, selected, onHover, style, className }: EntryRowProps) {
  const { scale } = target
  const name =
    entry.operation?.name || entry.path.split('?')[0]!.split('/').filter(Boolean).pop() || entry.host
  return (
    <div
      role="button"
      tabIndex={-1}
      onClick={() => useAppStore.getState().inspect(entry.id, 'timing')}
      onDoubleClick={() => showSpan(target, closeUp(scale, spanOf(entry)))}
      onMouseMove={(e) => onHover({ entry, from: scale.whole.start, x: e.clientX, y: e.clientY })}
      onMouseLeave={() => onHover(null)}
      style={style}
      className={cn(
        'flex cursor-default items-center border-b border-border/40 outline-none select-none',
        selected ? 'bg-selection-strong' : 'hover:bg-muted/50',
        className,
      )}
    >
      <div className={cn(labelCell, 'gap-2')}>
        <span className={cn('size-1.5 shrink-0 rounded-full', STATUS_DOT[entryStatusGroup(entry)])} />
        <MethodLabel method={entry.method} className="hidden w-12 shrink-0 text-2xs sm:inline" />
        <span className="truncate font-mono" title={entry.url}>
          {name}
        </span>
      </div>
      <div className={chartCell}>
        <Bar entry={entry} scale={scale} />
      </div>
    </div>
  )
}
