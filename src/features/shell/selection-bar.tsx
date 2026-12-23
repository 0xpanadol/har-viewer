import { ChevronDown, Cookie, Download, GitCompareArrows, Link, ShieldCheck, Trash, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip } from '@/components/ui/tooltip'
import { formatNumber } from '@/lib/format'
import { copyUrls, deleteSelection } from '@/services/entry-actions'
import { exportEntries, exportTarget } from '@/services/export'
import { useAppStore } from '@/store'
import { selectVisibleCheckedIds } from '@/store/selectors'
import { openDiff, tickedPair } from '../diff/diff-partner'
import { ExportAnnotationsItem } from './export-annotations-item'
import { viewById } from './views'

/** Floating bulk-action bar (Linear/Gmail pattern) shown while rows are ticked, in the views that list them. */
export function SelectionBar() {
  const checkedIds = useAppStore((s) => s.checkedIds)
  const visible = useAppStore((s) => selectVisibleCheckedIds(s).length)
  const clearChecked = useAppStore((s) => s.clearChecked)
  const listed = useAppStore((s) => viewById(s.view).filtered)
  if (!checkedIds.length || !listed) return null
  const hidden = checkedIds.length - visible

  const exportAs = (format: Parameters<typeof exportEntries>[0]) =>
    exportEntries(format, exportTarget().entries, 'selected')

  return (
    <section
      aria-label="Selected requests"
      className="pointer-events-none fixed inset-x-0 bottom-10 z-40 flex justify-center px-4"
    >
      <div
        role="toolbar"
        aria-label="Bulk actions"
        className="pointer-events-auto flex animate-in items-center gap-1 rounded-xl bg-popover p-1.5 shadow-overlay fade-in-0 slide-in-from-bottom-2"
      >
        <span className="px-2 text-xs font-medium whitespace-nowrap tabular">
          {formatNumber(checkedIds.length)} selected
          {hidden > 0 && (
            <span className="font-normal text-muted-foreground"> · {formatNumber(hidden)} hidden</span>
          )}
        </span>
        <span className="h-5 w-px bg-border" />
        <Button variant="ghost" size="sm" onClick={() => exportAs('har')}>
          <Download /> HAR
        </Button>
        <Button variant="ghost" size="sm" onClick={() => exportAs('har-sanitized')}>
          <ShieldCheck /> <span className="hidden sm:inline">Sanitized</span>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm">
              More <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="center">
            <DropdownMenuItem onSelect={() => exportAs('csv')}>
              <Download /> Export CSV
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => exportAs('postman')}>
              <Download /> Export Postman collection
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => exportAs('cookies-netscape')}>
              <Cookie /> Export cookies (cookies.txt)
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => exportAs('cookies-json')}>
              <Cookie /> Export cookies (JSON)
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => copyUrls(exportTarget().entries)}>
              <Link /> Copy URLs
            </DropdownMenuItem>
            <ExportAnnotationsItem />
          </DropdownMenuContent>
        </DropdownMenu>
        {checkedIds.length === 2 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const pair = tickedPair(useAppStore.getState())
              if (pair) openDiff(...pair)
            }}
          >
            <GitCompareArrows /> Diff
          </Button>
        )}
        <Button
          variant="danger"
          size="sm"
          disabled={visible === 0}
          onClick={deleteSelection}
          title={hidden > 0 ? 'Requests hidden by the current filters are not deleted' : undefined}
        >
          <Trash /> <span className="hidden sm:inline">Delete</span>
          {hidden > 0 && visible > 0 && formatNumber(visible)}
        </Button>
        <span className="h-5 w-px bg-border" />
        <Tooltip content="Clear selection" shortcut={['Esc']}>
          <Button variant="ghost" size="icon-sm" onClick={clearChecked} aria-label="Clear selection">
            <X />
          </Button>
        </Tooltip>
      </div>
    </section>
  )
}
