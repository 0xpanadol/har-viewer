import { useRef, type PointerEvent } from 'react'
import { TimeAxisLabels } from '@/components/time-axis'
import { cn } from '@/lib/cn'
import { formatDuration } from '@/lib/format'
import { clip, fractionOf, isZoomed, type Span, type TimeScale } from '@/lib/time-scale'
import { OWN_DRAG, type Band } from './use-zoom-gestures'
import { showAll, showSpan, type ZoomTarget } from './zoom-target'

const percent = (fraction: number) => `${fraction * 100}%`

/** Shades the stretch of time that is being dragged across. */
export function ZoomBand({ band, scale, className }: { band: Span; scale: TimeScale; className?: string }) {
  const span = clip(scale, band)
  if (!span) return null
  const left = fractionOf(scale, span.start)
  return (
    <div
      className={cn('absolute inset-y-0 border-x border-primary bg-primary/10', className)}
      style={{ left: percent(left), width: percent(fractionOf(scale, span.end) - left) }}
    />
  )
}

/** A scrollbar for time. The keyboard and the buttons next to the axis do the same. */
function ZoomScrollbar({ target }: { target: ZoomTarget }) {
  const { whole, shown } = target.scale
  const trackRef = useRef<HTMLDivElement>(null)
  const grip = useRef<{ x: number; start: number } | null>(null)
  const length = shown.end - shown.start
  /** How far the shown part can move. */
  const room = whole.end - whole.start - length
  const place = (shown.start - whole.start) / room

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    grip.current = { x: e.clientX, start: shown.start }
  }
  const onPointerMove = (e: PointerEvent) => {
    if (!grip.current) return
    const free = (trackRef.current?.offsetWidth ?? 0) - (e.currentTarget as HTMLElement).offsetWidth
    if (free <= 0) return
    const moved = grip.current.start + ((e.clientX - grip.current.x) / free) * room
    const start = Math.min(whole.end - length, Math.max(whole.start, moved))
    showSpan(target, { start, end: start + length })
  }
  const letGo = () => (grip.current = null)

  return (
    <div ref={trackRef} className="absolute inset-x-0 bottom-0 h-1" aria-hidden>
      <div
        {...OWN_DRAG}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        className="group absolute -top-1 -bottom-0.5 min-w-6 touch-none pt-1 pb-0.5"
        style={{
          width: percent(length / (whole.end - whole.start)),
          left: percent(place),
          transform: `translateX(${percent(-place)})`,
        }}
      >
        <div className="h-full rounded-full bg-foreground/25 group-hover:bg-foreground/45 group-active:bg-primary" />
      </div>
    </div>
  )
}

interface ZoomAxisProps {
  target: ZoomTarget
  width: number
  band: Band | null
  className?: string
}

/** The time axis of a chart that can be zoomed. */
export function ZoomAxis({ target, width, band, className }: ZoomAxisProps) {
  const { id, scale } = target
  const dragged = band?.id === id ? band : null
  return (
    <div
      onDoubleClick={() => showAll(target)}
      className={cn('relative h-full cursor-crosshair text-xs text-muted-foreground select-none', className)}
    >
      <TimeAxisLabels scale={scale} width={width} />
      {isZoomed(scale) && <ZoomScrollbar target={target} />}
      {dragged && (
        <>
          <ZoomBand band={dragged} scale={scale} />
          <span
            className="absolute top-1/2 -translate-1/2 rounded-[3px] bg-primary px-1 text-2xs whitespace-nowrap text-primary-foreground tabular"
            style={{
              left: `clamp(1.5rem, ${percent(fractionOf(scale, (dragged.start + dragged.end) / 2))}, calc(100% - 1.5rem))`,
            }}
          >
            {formatDuration(dragged.end - dragged.start)}
          </span>
        </>
      )}
    </div>
  )
}
