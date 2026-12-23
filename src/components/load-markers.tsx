import type { Page } from '@/har/pages'
import type { CaptureRange } from '@/har/types'
import { cn } from '@/lib/cn'
import { formatDuration } from '@/lib/format'

const EVENTS = [
  { key: 'domContentLoaded', label: 'DOMContentLoaded', short: 'DCL', line: 'bg-info' },
  { key: 'load', label: 'Load', short: 'Load', line: 'bg-danger' },
] as const

/** Vertical lines where a page fired its load events, on a time scale that covers `range`. */
export function LoadMarkers({
  page,
  range,
  className,
}: {
  page: Page
  range: CaptureRange
  className?: string
}) {
  const duration = range.end - range.start
  return EVENTS.map(({ key, label, line }) => {
    const after = page[key]
    const at = page.startTime + (after ?? 0) - range.start
    if (after === null || at < 0 || at > duration) return null
    return (
      <span
        key={key}
        className={cn('pointer-events-none absolute inset-y-0 w-px', line, className)}
        style={{ left: `${(at / duration) * 100}%` }}
        title={`${label} ${formatDuration(after)}`}
      />
    )
  })
}

interface LoadTimesProps {
  page: Page
  /** Writes out what is known as DCL. */
  full?: boolean
  className?: string
}

/** When a page fired its load events, each beside a line in the color of its marker. */
export function LoadTimes({ page, full, className }: LoadTimesProps) {
  return EVENTS.map(({ key, label, short, line }) =>
    page[key] === null ? null : (
      <span
        key={key}
        title={label}
        className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', className)}
      >
        <span className={cn('h-3 w-px', line)} aria-hidden />
        {full ? label : short} <span className="text-foreground tabular">{formatDuration(page[key])}</span>
      </span>
    ),
  )
}

/** What the lines mean, as far as any of these pages has them. */
export function LoadMarkerLegend({ pages }: { pages: readonly Page[] }) {
  return EVENTS.filter(({ key }) => pages.some((page) => page[key] !== null)).map(({ key, label, line }) => (
    <span key={key} className="inline-flex items-center gap-1.5">
      <span className={cn('h-3 w-px', line)} /> {label}
    </span>
  ))
}
