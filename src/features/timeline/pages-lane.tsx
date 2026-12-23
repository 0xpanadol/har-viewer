import { LoadMarkers } from '@/components/load-markers'
import { placePages, type Page } from '@/har/pages'
import type { CaptureRange } from '@/har/types'
import { formatDuration, pluralize } from '@/lib/format'
import { clip, fractionOf, type TimeScale } from '@/lib/time-scale'
import { showOnly } from '../filters/filter-actions'
import { packRows } from './pack-lanes'

const ROW = 26
const GAP = 2

const describe = (page: Page, range: CaptureRange) =>
  [
    page.url || page.title,
    `Opened after ${formatDuration(page.startTime - range.start)}, done ${formatDuration(page.finish)} later`,
    `${pluralize(page.requests, 'request')}. Click to show only these`,
  ].join('\n')

/** When each page was opened and how long it kept requesting. Clicking one shows it alone. */
export function PagesLane({ pages, scale }: { pages: readonly Page[]; scale: TimeScale }) {
  const { whole } = scale
  const rows = packRows(pages, (page) => page.range)

  return (
    <div className="sticky top-8 z-10 flex border-b bg-panel">
      <div className="flex w-(--label) shrink-0 flex-col justify-center gap-0.5 border-r px-3 py-2">
        <span className="text-xs">Pages</span>
        <span className="text-2xs text-subtle-foreground tabular">{pluralize(pages.length, 'page')}</span>
      </div>
      <div className="relative mx-3 flex-1" style={{ height: rows.length * (ROW + GAP) - GAP + 16 }}>
        {rows.flatMap((row, r) =>
          placePages(row, whole).map(({ page, room }) => {
            const start = page.startTime
            const span = clip(scale, { start, end: start + room * (whole.end - whole.start) })
            if (!span) return null
            const left = fractionOf(scale, span.start)
            const width = fractionOf(scale, span.end) - left
            const active = clip(scale, { start, end: start + page.range.end - page.range.start })
            return (
              <button
                key={page.id}
                type="button"
                onClick={() => showOnly('pages', page.id)}
                title={describe(page, whole)}
                className="group absolute flex min-w-2 cursor-default flex-col justify-between rounded-[3px] text-left text-2xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{
                  top: 8 + r * (ROW + GAP),
                  height: ROW,
                  left: `${left * 100}%`,
                  width: `${width * 100}%`,
                }}
              >
                <span className="w-full truncate pr-1 leading-4 group-hover:underline">
                  <span className="mr-1 font-mono text-muted-foreground tabular">{page.number}</span>
                  {page.title}
                </span>
                {active && (
                  <span
                    className="relative h-2 min-w-1 rounded-r-[3px] bg-chart-neutral"
                    style={{ width: `${((fractionOf(scale, active.end) - left) / (width || 1)) * 100}%` }}
                  >
                    <LoadMarkers page={page} range={active} />
                  </span>
                )}
              </button>
            )
          }),
        )}
      </div>
    </div>
  )
}
