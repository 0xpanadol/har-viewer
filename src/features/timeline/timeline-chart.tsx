import { useRef, useState } from 'react'
import { spanOf } from '@/har/timings'
import type { Entry } from '@/har/types'
import { useElementWidth } from '@/hooks/use-element-size'
import { clip, isZoomed } from '@/lib/time-scale'
import { useAppStore } from '@/store'
import { selectPages, selectTimeScale, selectVisiblePages, useSelectedEntry } from '@/store/selectors'
import { useBulkActionsSpace } from '../requests/use-bulk-actions-space'
import { PhaseTooltip } from '../waterfall/phase-tooltip'
import { useZoomGestures } from '../zoom/use-zoom-gestures'
import { useZoomKeys, zoomBy } from '../zoom/use-zoom-keys'
import { ZoomAxis } from '../zoom/zoom-axis'
import { ZoomButtons } from '../zoom/zoom-buttons'
import { useZoomSettled } from '../zoom/use-zoom-settled'
import { useZoomTargets } from '../zoom/zoom-target'
import { LaneRow, type Hover } from './lane-row'
import { packLanes } from './pack-lanes'
import { PagesLane } from './pages-lane'

/** A lane per domain below a time axis that they share. */
export function TimelineChart({ entries }: { entries: Entry[] }) {
  const timeScale = useAppStore(selectTimeScale)
  const pages = useAppStore(selectVisiblePages).filter((page) => page.number > 0)
  const hasSeveral = useAppStore((s) => selectPages(s).length > 1)
  const selected = useSelectedEntry()
  const [hover, setHover] = useState<Hover | null>(null)
  const endSpace = useBulkActionsSpace()

  const target = useZoomTargets()(timeScale)
  const { scale } = target
  const lanes = packLanes(entries)

  const chartRef = useRef<HTMLDivElement>(null)
  const plotRef = useRef<HTMLDivElement>(null)
  const width = useElementWidth(plotRef)
  const { band, handlers } = useZoomGestures({ chartRef, plotRef, targetAt: () => target })

  const isListed = selected !== undefined && entries.includes(selected)
  const zoom = (direction: 'in' | 'out') =>
    zoomBy(target, direction, isListed ? [selected, ...entries] : entries)
  useZoomKeys({
    chartRef,
    current: () => target,
    onZoom: (_target, direction) => zoom(direction),
    targetOf: () => (isListed ? target : null),
  })

  // What is zoomed to can be in lanes further down or up.
  useZoomSettled(() => {
    const chart = chartRef.current?.getBoundingClientRect()
    if (!chart || !isZoomed(scale)) return
    const busy = [...chartRef.current!.querySelectorAll('[data-lane]')].filter((_, i) =>
      lanes[i]?.rows.some((row) => row.some((entry) => clip(scale, spanOf(entry)))),
    )
    /** How far out of view a lane is; 0 for one that is in view. */
    const distance = (lane: Element) => {
      const { top, bottom } = lane.getBoundingClientRect()
      return Math.max(0, chart.top - bottom, top - chart.bottom)
    }
    const nearest = busy.toSorted((a, b) => distance(a) - distance(b))[0]
    if (nearest && distance(nearest) > 0) nearest.scrollIntoView({ block: 'center' })
  })

  return (
    <>
      <div
        ref={chartRef}
        {...handlers}
        style={{ paddingBottom: endSpace }}
        className="relative min-h-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto [--label:9rem] sm:[--label:15rem]"
      >
        <div className="sticky top-0 z-10 flex h-8 border-b bg-panel text-xs text-muted-foreground">
          <div className="flex w-(--label) shrink-0 items-center border-r pr-1 pl-3 font-medium">
            Domain
            <ZoomButtons target={target} onZoom={zoom} />
          </div>
          <div ref={plotRef} className="mx-3 flex-1">
            <ZoomAxis target={target} width={width} band={band} />
          </div>
        </div>
        {hasSeveral && pages.length > 0 && <PagesLane pages={pages} scale={scale} />}
        {lanes.map((lane) => (
          <LaneRow
            key={lane.host}
            lane={lane}
            pages={pages}
            scale={scale}
            width={width}
            band={band}
            selectedId={selected?.id ?? null}
            onHover={setHover}
          />
        ))}
      </div>
      {hover && !band && <PhaseTooltip {...hover} from={scale.whole.start} />}
    </>
  )
}
