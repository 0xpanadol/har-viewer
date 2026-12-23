import { useRef, useState } from 'react'
import { LoadMarkers } from '@/components/load-markers'
import { TimeGridLines } from '@/components/time-axis'
import { isHeading, isRequest, type ListRow, type Page } from '@/har/pages'
import { spanOf } from '@/har/timings'
import { useElementWidth } from '@/hooks/use-element-size'
import { cn } from '@/lib/cn'
import { clip, isZoomed, type TimeScale } from '@/lib/time-scale'
import { useAppStore } from '@/store'
import {
  selectFollowedSide,
  selectIsGrouped,
  selectPageMap,
  selectTimeScale,
  selectVisiblePages,
} from '@/store/selectors'
import { NewRequests } from '../live/new-requests'
import { useVirtualRows } from '../requests/use-virtual-rows'
import { useZoomGestures, type Band } from '../zoom/use-zoom-gestures'
import { useZoomKeys, zoomBy } from '../zoom/use-zoom-keys'
import { useZoomSettled } from '../zoom/use-zoom-settled'
import { ZoomAxis, ZoomBand } from '../zoom/zoom-axis'
import { ZoomButtons } from '../zoom/zoom-buttons'
import { useZoomTargets, type ZoomTarget } from '../zoom/zoom-target'
import { PhaseTooltip } from './phase-tooltip'
import { chartCell, EntryRow, labelCell, PageRow, type Hover } from './waterfall-rows'

const ROW = 28

interface GridProps {
  scale: TimeScale
  /** Of the chart, in pixels. */
  width: number
  pages: readonly Page[]
  band: Band | null
  top: number
  height: number
}

/** Time lines and load events behind a stretch of rows that share a time scale. */
function Grid({ scale, width, pages, band, top, height }: GridProps) {
  return (
    <div
      className="pointer-events-none absolute right-3 left-[calc(var(--label)+0.75rem)]"
      style={{ top, height }}
    >
      <TimeGridLines scale={scale} width={width} />
      {pages.map((page) => (
        <LoadMarkers key={page.id} page={page} range={scale.shown} />
      ))}
      {band && <ZoomBand band={band} scale={scale} />}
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

export function WaterfallChart({ rows }: { rows: ListRow[] }) {
  const grouped = useAppStore(selectIsGrouped)
  const pages = useAppStore(selectPageMap)
  const visiblePages = useAppStore(selectVisiblePages)
  const timeScale = useAppStore(selectTimeScale)
  const selectedId = useAppStore((s) => s.selectedId)
  const following = useAppStore(selectFollowedSide) !== null
  const [hover, setHover] = useState<Hover | null>(null)

  const chartRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const plotRef = useRef<HTMLDivElement>(null)
  const width = useElementWidth(plotRef)
  const { items, height, inView, newRequests, place, beforeFold, rowAt, scrollTo } = useVirtualRows(
    rows,
    ROW,
    scrollRef,
  )

  const zoomTarget = useZoomTargets()
  const shared = zoomTarget(timeScale)
  const targetOfPage = (page: Page | undefined) => (page ? zoomTarget(page.range, page.id) : shared)
  const targetOf = (row: ListRow) =>
    !grouped ? shared : targetOfPage(isHeading(row) ? row.page : pages.get(row.page))

  const targetAt = (clientY: number) => {
    const row = grouped ? (rowAt(clientY) ?? rows.at(-1)) : undefined
    if (!row) return grouped ? null : shared
    return isHeading(row) && row.collapsed ? null : targetOf(row)
  }
  const { band, handlers } = useZoomGestures({ chartRef, plotRef, targetAt })

  const requests = inView.filter(isRequest)
  const selected = requests.filter((entry) => entry.id === selectedId)
  const zoom = (target: ZoomTarget, direction: 'in' | 'out') =>
    zoomBy(
      target,
      direction,
      [...selected, ...requests].filter((entry) => targetOf(entry).id === target.id),
    )
  useZoomKeys({
    chartRef,
    current: () => {
      const row = selected[0] ?? requests[0]
      return row ? targetOf(row) : null
    },
    onZoom: zoom,
    targetOf: (entry) => (rows.includes(entry) ? targetOf(entry) : null),
  })

  // A closer look at one second is of no use while the rows in view are about another.
  useZoomSettled(() => {
    if (following) return
    const isOnChart = (row: ListRow) => isRequest(row) && clip(targetOf(row).scale, spanOf(row)) !== null
    const scales = new Map(inView.map((row) => [targetOf(row).id, targetOf(row).scale]))
    if (![...scales.values()].some(isZoomed) || inView.some(isOnChart)) return

    const middle = rows.indexOf(inView[Math.floor(inView.length / 2)]!)
    const candidates = [...rows.entries()]
      .filter(([, row]) => scales.has(targetOf(row).id) && isOnChart(row))
      .toSorted(([a], [b]) => Math.abs(a - middle) - Math.abs(b - middle))
    // Rather one that starts there than the end of one from long before.
    const starts = ([, row]: [number, ListRow]) =>
      isRequest(row) && row.startTime >= targetOf(row).scale.shown.start
    const nearest = candidates.find(starts) ?? candidates[0]
    if (nearest) scrollTo(nearest[0])
  })

  const stretches = pageStretches(rows).filter(({ from, to }) =>
    items.some(({ index }) => index >= from && index < to),
  )

  return (
    <div
      ref={chartRef}
      {...handlers}
      className="relative flex min-h-0 flex-1 touch-pan-y flex-col [--label:9rem] sm:[--label:18.75rem]"
    >
      {!grouped && (
        // Leaves the same room for a scrollbar as the rows do.
        <div className="flex h-8 shrink-0 [scrollbar-gutter:stable] overflow-hidden border-b bg-panel">
          <div className={cn(labelCell, 'pr-1 font-medium text-muted-foreground')}>
            Request
            <ZoomButtons target={shared} onZoom={(direction) => zoom(shared, direction)} />
          </div>
          <ZoomAxis target={shared} width={width} band={band} className={chartCell} />
        </div>
      )}

      <div
        ref={scrollRef}
        className="relative min-h-0 flex-1 [scrollbar-gutter:stable] overflow-x-hidden overflow-y-auto"
      >
        <div className="relative" style={{ height }}>
          <div ref={plotRef} className="absolute right-3 left-[calc(var(--label)+0.75rem)]" />
          {grouped ? (
            stretches.map(({ page, from, to }) => {
              const { id, scale } = targetOfPage(page)
              return (
                <Grid
                  key={page.id}
                  scale={scale}
                  width={width}
                  pages={[page]}
                  band={band?.id === id ? band : null}
                  top={from * ROW}
                  height={(to - from) * ROW}
                />
              )
            })
          ) : (
            <Grid
              scale={shared.scale}
              width={width}
              pages={visiblePages}
              band={band}
              top={0}
              height={height}
            />
          )}
          {items.map((item) => {
            const row = rows[item.index]
            if (!row) return null
            const target = targetOf(row)
            if (isHeading(row)) {
              return (
                <PageRow
                  key={item.key}
                  heading={row}
                  target={target}
                  width={width}
                  band={band}
                  onZoom={(direction) => zoom(target, direction)}
                  onToggle={() => beforeFold(item)}
                  {...place(item)}
                />
              )
            }
            return (
              <EntryRow
                key={item.key}
                entry={row}
                target={target}
                selected={row.id === selectedId}
                onHover={setHover}
                {...place(item)}
              />
            )
          })}
        </div>
      </div>
      <NewRequests count={newRequests} />
      {hover && !band && <PhaseTooltip {...hover} />}
    </div>
  )
}
