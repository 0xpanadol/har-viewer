import { spanOf } from '@/har/timings'
import type { CaptureRange, Entry } from '@/har/types'
import { groupBy } from '@/lib/group-by'
import { clip, fractionOf, type TimeScale } from '@/lib/time-scale'

export interface Lane {
  host: string
  rows: Entry[][]
  count: number
  errors: number
}

const MAX_ROWS = 10

/**
 * Spreads what overlaps in time over rows. Takes the items in the order they start; once there are
 * ten rows, the rest go where there is room first.
 */
export function packRows<T>(items: readonly T[], spanOf: (item: T) => CaptureRange): T[][] {
  const rows: T[][] = []
  const rowEnds: number[] = []
  for (const item of items) {
    const { start, end } = spanOf(item)
    let row = rowEnds.findIndex((rowEnd) => rowEnd <= start)
    if (row === -1) row = rows.length < MAX_ROWS ? rows.length : rowEnds.indexOf(Math.min(...rowEnds))
    const placed = rows[row]
    if (placed) placed.push(item)
    else rows[row] = [item]
    rowEnds[row] = Math.max(rowEnds[row] ?? 0, end)
  }
  return rows
}

/** A lane per domain, with the requests that overlap on rows of their own. */
export function packLanes(entries: readonly Entry[]): Lane[] {
  const byStart = entries.toSorted((a, b) => a.startTime - b.startTime)
  return [...groupBy(byStart, (e) => e.host)].map(([host, list]) => ({
    host,
    rows: packRows(list, spanOf),
    count: list.length,
    errors: list.filter((e) => !e.pending && (e.status >= 400 || e.status === 0)).length,
  }))
}

export type BarTone = 'ok' | 'warning' | 'critical'

const toneOf = ({ status }: Entry): BarTone =>
  status === 0 || status >= 500 ? 'critical' : status >= 400 ? 'warning' : 'ok'

/** The bar of a request, in pixels. */
export interface Bar {
  entry: Entry
  tone: BarTone
  left: number
  width: number
}

const MIN_BAR = 3

/**
 * Where the requests of a row go on a chart of this width. Of those that would look like one and the
 * same bar only the first is there, unless it is the selected one: thousands can share a few pixels.
 */
export function placeBars(
  row: readonly Entry[],
  scale: TimeScale,
  chartWidth: number,
  selectedId: number | null,
): Bar[] {
  const bars: Bar[] = []
  let last: Bar | undefined
  for (const entry of row) {
    const span = clip(scale, spanOf(entry))
    if (!span) continue
    const left = fractionOf(scale, span.start) * chartWidth
    const width = Math.max(MIN_BAR, fractionOf(scale, span.end) * chartWidth - left)
    const bar = { entry, tone: toneOf(entry), left, width }
    const isSame =
      last?.tone === bar.tone && left < last.left + 1 && left + width < last.left + last.width + 1
    if (isSame && entry.id !== selectedId) continue
    bars.push(bar)
    last = bar
  }
  return bars
}
