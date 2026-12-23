import { cn } from '@/lib/cn'
import { formatTick } from '@/lib/format'
import { tickCountFor, ticksBetween, tickStep } from '@/lib/ticks'
import { fractionOf, type TimeScale } from '@/lib/time-scale'

/** About half a label. Closer than this to an edge, one doesn't fit centered below its tick. */
const EDGE_PX = 28

interface TimeAxisProps {
  scale: TimeScale
  /** Of the chart, in pixels. */
  width: number
}

/** Ticks count from the start of the whole scale, whatever part of it is shown. */
function ticksOf(scale: TimeScale, width: number) {
  const { whole, shown } = scale
  const step = tickStep(shown.end - shown.start, tickCountFor(width))
  return ticksBetween(shown.start - whole.start, shown.end - whole.start, step).map((at) => ({
    at,
    step,
    fraction: fractionOf(scale, whole.start + at),
  }))
}

/** Tick labels for a horizontal time scale. */
export function TimeAxisLabels({ scale, width }: TimeAxisProps) {
  return ticksOf(scale, width).map(({ at, step, fraction }) => (
    <span
      key={at}
      className={cn(
        'absolute top-1/2 -translate-y-1/2 font-mono text-2xs whitespace-nowrap tabular',
        fraction * width < EDGE_PX
          ? ''
          : (1 - fraction) * width < EDGE_PX
            ? '-translate-x-full'
            : '-translate-x-1/2',
      )}
      style={{ left: `${fraction * 100}%` }}
    >
      {formatTick(at, step)}
    </span>
  ))
}

/** Hairline gridlines matching the labels (dataviz spec: 1px, solid, recessive). */
export function TimeGridLines({ scale, width }: TimeAxisProps) {
  return ticksOf(scale, width).map(({ at, fraction }) => (
    <div key={at} className="absolute inset-y-0 w-px bg-chart-grid" style={{ left: `${fraction * 100}%` }} />
  ))
}
