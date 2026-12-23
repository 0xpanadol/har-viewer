import type { CaptureRange, Entry } from '@/har/types'
import { groupBy } from '@/lib/group-by'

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
    rows: packRows(list, (e) => ({ start: e.startTime, end: e.startTime + e.time })),
    count: list.length,
    errors: list.filter((e) => !e.pending && (e.status >= 400 || e.status === 0)).length,
  }))
}
