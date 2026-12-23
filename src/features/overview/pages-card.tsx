import { Card } from '@/components/charts'
import { LoadMarkers } from '@/components/load-markers'
import { summarize } from '@/har/metrics'
import { groupByPage, type Page } from '@/har/pages'
import type { Entry } from '@/har/types'
import { cn } from '@/lib/cn'
import { formatBytes, formatDuration, formatNumber } from '@/lib/format'

/** How long a page took: up to its last request, with lines at its load events. */
function LoadBar({ page, longest }: { page: Page; longest: number }) {
  return (
    <div className="relative h-3 w-64 rounded-r-[4px] bg-chart-grid">
      <div
        className="h-full rounded-r-[4px] bg-chart-series/40"
        style={{ width: `${(page.finish / longest) * 100}%` }}
      />
      <LoadMarkers page={page} range={{ start: page.startTime, end: page.startTime + longest }} />
    </div>
  )
}

const number = 'px-2 py-1.5 text-right whitespace-nowrap tabular'

/** The pages next to each other. Clicking one picks it. */
export function PagesCard({
  pages,
  entries,
  onPick,
}: {
  pages: readonly Page[]
  entries: readonly Entry[]
  onPick: (id: string) => void
}) {
  // What belongs to no page is just spread over the capture, so its time says nothing.
  const longest = Math.max(
    1,
    ...pages
      .filter((page) => page.number > 0)
      .map(({ finish, load, domContentLoaded }) => Math.max(finish, load ?? 0, domContentLoaded ?? 0)),
  )
  const byPage = groupByPage(entries)

  return (
    <Card title="Pages" description="Click a row to see the overview of that page">
      <div className="max-h-96 overflow-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 z-10 bg-panel text-left text-muted-foreground">
            <tr className="border-b">
              <th className="px-4 py-2 font-medium">Page</th>
              <th className="hidden px-2 py-2 font-medium @4xl:table-cell">Time taken</th>
              <th className={cn(number, 'font-medium')}>
                <abbr title="DOMContentLoaded" className="no-underline">
                  DCL
                </abbr>
              </th>
              <th className={cn(number, 'font-medium')}>Load</th>
              <th className={cn(number, 'hidden font-medium @2xl:table-cell')}>Finish</th>
              <th className={cn(number, 'hidden font-medium @2xl:table-cell')}>Requests</th>
              <th className={cn(number, 'hidden font-medium @4xl:table-cell')}>Transferred</th>
              <th className={cn(number, 'pr-4 font-medium')}>Failed</th>
            </tr>
          </thead>
          <tbody>
            {pages.map((page) => {
              const { transferredBytes, errors } = summarize(byPage.get(page.id) ?? [])
              return (
                <tr
                  key={page.id}
                  onClick={() => onPick(page.id)}
                  className="cursor-default border-b border-border/60 last:border-0 hover:bg-muted/60"
                >
                  <td className="w-full max-w-0 px-4 py-1.5">
                    {/* Its click reaches the row. */}
                    <button
                      type="button"
                      title={page.url || page.title}
                      className="block max-w-full truncate rounded outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                    >
                      {page.number > 0 && (
                        <span className="mr-2 font-mono text-subtle-foreground tabular">{page.number}</span>
                      )}
                      {page.title}
                    </button>
                  </td>
                  <td className="hidden px-2 py-1.5 @4xl:table-cell">
                    {page.number > 0 && <LoadBar page={page} longest={longest} />}
                  </td>
                  <td className={cn(number, 'text-muted-foreground')}>
                    {formatDuration(page.domContentLoaded)}
                  </td>
                  <td className={number}>{formatDuration(page.load)}</td>
                  <td className={cn(number, 'hidden text-muted-foreground @2xl:table-cell')}>
                    {formatDuration(page.number ? page.finish : null)}
                  </td>
                  <td className={cn(number, 'hidden @2xl:table-cell')}>{formatNumber(page.requests)}</td>
                  <td className={cn(number, 'hidden text-muted-foreground @4xl:table-cell')}>
                    {formatBytes(transferredBytes)}
                  </td>
                  <td className={cn(number, 'pr-4')}>
                    {errors ? (
                      <span className="text-danger">{formatNumber(errors)}</span>
                    ) : (
                      <span className="text-subtle-foreground">—</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
