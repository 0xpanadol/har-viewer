import { Ellipsis } from 'lucide-react'
import { LoadTimes } from '@/components/load-markers'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { summarize } from '@/har/metrics'
import type { PageHeading } from '@/har/pages'
import { cn } from '@/lib/cn'
import { formatBytes, formatDuration, pluralize } from '@/lib/format'
import { useAppStore } from '@/store'
import { PageDropdownMenuContent } from '../pages/page-menus'
import { PageToggle } from '../pages/page-toggle'
import type { Placement } from './use-virtual-rows'

interface PageRowProps extends Placement {
  heading: PageHeading
  index: number
  checked: ReadonlySet<number>
  /** Runs before the page is folded or unfolded. */
  onToggle: () => void
}

/** The heading above the requests of a page. What it says is about those that match the filters. */
export function PageRow({ heading, index, checked, onToggle, style, className }: PageRowProps) {
  const { page, entries } = heading
  const ticked = entries.filter((e) => checked.has(e.id)).length
  const all = ticked === entries.length
  const { transferredBytes, contentBytes } = summarize(entries)

  return (
    <div
      role="row"
      aria-rowindex={index + 2}
      data-page-id={page.id}
      style={style}
      className={cn('flex items-center border-b bg-muted text-xs text-muted-foreground', className)}
    >
      <div role="gridcell" className="flex w-9 shrink-0 justify-center">
        <Checkbox
          checked={all || (ticked > 0 && 'indeterminate')}
          onCheckedChange={() =>
            useAppStore.getState().setChecked(
              entries.map((e) => e.id),
              !all,
            )
          }
          aria-label={`Select the requests of ${page.title}`}
        />
      </div>
      <div role="gridcell" className="h-full min-w-0 flex-1">
        <PageToggle heading={heading} onToggle={onToggle} className="w-full px-1.5 text-foreground" />
      </div>
      <div role="gridcell" className="flex shrink-0 items-center gap-3 pr-1 pl-3 whitespace-nowrap tabular">
        <LoadTimes page={page} className="hidden @xl:inline-flex" />
        {page.number > 0 && (
          <span className="hidden @3xl:inline" title="When its last request was done">
            Finish <span className="text-foreground">{formatDuration(page.finish)}</span>
          </span>
        )}
        <span
          className="hidden w-16 text-right @2xl:inline"
          title={transferredBytes < 0 ? 'Size of the responses' : 'Transferred'}
        >
          {formatBytes(transferredBytes < 0 ? contentBytes : transferredBytes)}
        </span>
        <span className="min-w-20 text-right">{pluralize(entries.length, 'request')}</span>
      </div>
      <div role="gridcell" className="flex w-9 shrink-0 justify-center">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-xs" aria-label={`Actions for ${page.title}`}>
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <PageDropdownMenuContent heading={heading} />
        </DropdownMenu>
      </div>
    </div>
  )
}
