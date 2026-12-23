import { useRef } from 'react'
import { LoadMarkers } from '@/components/load-markers'
import { PageStarts } from '@/components/page-starts'
import { TimeGridLines } from '@/components/time-axis'
import type { Page } from '@/har/pages'
import type { Entry } from '@/har/types'
import { useIsNear } from '@/hooks/use-is-near'
import { cn } from '@/lib/cn'
import { pluralize } from '@/lib/format'
import type { TimeScale } from '@/lib/time-scale'
import { useAppStore } from '@/store'
import type { Band } from '../zoom/use-zoom-gestures'
import { ZoomBand } from '../zoom/zoom-axis'
import { placeBars, type BarTone, type Lane } from './pack-lanes'

const BAR = 8
const GAP = 2
const PADDING = 8

const TONES: Record<BarTone, string> = {
  ok: 'bg-chart-series',
  warning: 'bg-chart-warning',
  critical: 'bg-chart-critical',
}

export interface Hover {
  entry: Entry
  x: number
  y: number
}

interface LaneRowProps {
  lane: Lane
  pages: readonly Page[]
  scale: TimeScale
  /** Of the chart, in pixels. */
  width: number
  band: Band | null
  selectedId: number | null
  onHover: (hover: Hover | null) => void
}

/** The requests to one domain. */
export function LaneRow({ lane, pages, scale, width, band, selectedId, onHover }: LaneRowProps) {
  const ref = useRef<HTMLDivElement>(null)
  const isNear = useIsNear(ref)
  return (
    <div ref={ref} data-lane className="flex border-b border-border/60">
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
        className="relative mx-3 flex-1"
        style={{ minHeight: lane.rows.length * (BAR + GAP) + 2 * PADDING }}
      >
        {isNear && (
          <>
            <TimeGridLines scale={scale} width={width} />
            {pages.length === 1 ? (
              <LoadMarkers page={pages[0]!} range={scale.shown} />
            ) : (
              <PageStarts pages={pages} range={scale.shown} />
            )}
            {lane.rows.flatMap((row, r) =>
              placeBars(row, scale, width, selectedId).map((bar) => (
                <button
                  key={bar.entry.id}
                  type="button"
                  aria-label={`${bar.entry.method} ${bar.entry.url}`}
                  onClick={() => useAppStore.getState().inspect(bar.entry.id, 'timing')}
                  onMouseMove={(e) => onHover({ entry: bar.entry, x: e.clientX, y: e.clientY })}
                  onMouseLeave={() => onHover(null)}
                  className={cn(
                    'absolute rounded-l-[1px] rounded-r-[3px] outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring',
                    TONES[bar.tone],
                    bar.entry.id === selectedId && 'z-1 ring-2 ring-foreground',
                  )}
                  style={{ top: PADDING + r * (BAR + GAP), height: BAR, left: bar.left, width: bar.width }}
                />
              )),
            )}
            {band && <ZoomBand band={band} scale={scale} className="pointer-events-none" />}
          </>
        )}
      </div>
    </div>
  )
}
