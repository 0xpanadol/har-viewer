import { LoadMarkers } from '@/components/load-markers'
import { placePages, type Page } from '@/har/pages'
import type { CaptureRange } from '@/har/types'
import { formatDuration, pluralize } from '@/lib/format'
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
export function PagesLane({ pages, range }: { pages: readonly Page[]; range: CaptureRange }) {
  const duration = Math.max(1, range.end - range.start)
  const rows = packRows(pages, (page) => page.range)

  return (
    <div className="sticky top-8 z-10 flex border-b bg-panel">
      <div className="flex w-(--label) shrink-0 flex-col justify-center gap-0.5 border-r px-3 py-2">
        <span className="text-xs">Pages</span>
        <span className="text-2xs text-subtle-foreground tabular">{pluralize(pages.length, 'page')}</span>
      </div>
      <div className="relative mx-3 flex-1" style={{ height: rows.length * (ROW + GAP) - GAP + 16 }}>
        {rows.flatMap((row, r) =>
          placePages(row, range).map(({ page, at, room }) => {
            const taken = (page.range.end - page.range.start) / duration
            return (
              <button
                key={page.id}
                type="button"
                onClick={() => showOnly('pages', page.id)}
                title={describe(page, range)}
                className="group absolute flex min-w-2 cursor-default flex-col justify-between rounded-[3px] text-left text-2xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{
                  top: 8 + r * (ROW + GAP),
                  height: ROW,
                  left: `${at * 100}%`,
                  width: `${room * 100}%`,
                }}
              >
                <span className="w-full truncate pr-1 leading-4 group-hover:underline">
                  <span className="mr-1 font-mono text-muted-foreground tabular">{page.number}</span>
                  {page.title}
                </span>
                <span
                  className="relative h-2 min-w-1 rounded-r-[3px] bg-chart-neutral"
                  style={{ width: `${(taken / room) * 100}%` }}
                >
                  <LoadMarkers page={page} range={page.range} />
                </span>
              </button>
            )
          }),
        )}
      </div>
    </div>
  )
}
