import { Pin } from 'lucide-react'
import { memo, type ComponentProps, type MouseEvent, type ReactNode } from 'react'
import { MethodLabel, StatusCode } from '@/components/http-labels'
import { Checkbox } from '@/components/ui/checkbox'
import { CACHE_LABELS, cacheDetail, isFromBrowser } from '@/har/cache'
import { failureDetail, shortReason } from '@/har/failure'
import { initiatorDetail, initiatorLabel } from '@/har/initiators'
import type { Page } from '@/har/pages'
import { priorityDetail } from '@/har/priority'
import { protocolLabel } from '@/har/protocol'
import type { MatchLocations } from '@/har/search'
import type { CaptureRange, Entry } from '@/har/types'
import { cn } from '@/lib/cn'
import { formatBytes, formatDuration } from '@/lib/format'
import type { ColumnId } from '@/store/ui-slice'
import { ROW_HEIGHT, rowId, type ColumnDefinition } from './columns'
import { NameCell, WaterfallCell } from './row-cells'

export interface RowProps {
  entry: Entry
  index: number
  offset: number
  columns: readonly ColumnDefinition[]
  selected: boolean
  checked: boolean
  pinned: boolean
  duplicate: boolean
  note: string | undefined
  preview: boolean
  locations: MatchLocations | null
  page: Page | undefined
  /** What the waterfall column covers. */
  timeScale: CaptureRange
  onSelect: (entry: Entry) => void
  onCheck: (entry: Entry, shiftKey: boolean) => void
}

/** What the browser hurried stands out from the rest. */
const PRIORITY_TONE: Partial<Record<Entry['priority'], string>> = {
  High: 'text-foreground',
  Highest: 'text-foreground',
}

function timeTone(ms: number) {
  if (ms >= 3000) return 'text-danger'
  if (ms >= 1000) return 'text-warning'
  if (ms < 100) return 'text-muted-foreground'
  return 'text-foreground'
}

function sizeHint(e: Entry): string | undefined {
  if (e.cache && isFromBrowser(e.cache) && e.cache !== 'revalidated') return cacheDetail(e)
  if (e.transferSize < 0 || e.transferSize === e.size) return undefined
  return `${formatBytes(e.transferSize)} transferred`
}

/** Text that ends in an ellipsis when the column is too narrow for it. */
function TextCell({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('truncate px-2 text-muted-foreground', className)} {...props} />
}

const CELLS: Record<ColumnId, (row: RowProps) => ReactNode> = {
  method: ({ entry }) => (
    <TextCell>
      <MethodLabel method={entry.method} />
    </TextCell>
  ),
  url: ({ entry, note, duplicate, preview, locations }) => (
    <NameCell entry={entry} note={note} duplicate={duplicate} preview={preview} locations={locations} />
  ),
  status: ({ entry }) => (
    <TextCell title={failureDetail(entry.error) || undefined}>
      <StatusCode status={entry.status} pending={entry.pending} />
    </TextCell>
  ),
  error: ({ entry }) => (
    <TextCell title={failureDetail(entry.error) || undefined} className="text-danger">
      {shortReason(entry.error)}
    </TextCell>
  ),
  type: ({ entry }) => <TextCell>{entry.type}</TextCell>,
  initiator: ({ entry }) => (
    <TextCell title={initiatorDetail(entry) || undefined}>{initiatorLabel(entry)}</TextCell>
  ),
  protocol: ({ entry }) => <TextCell>{protocolLabel(entry.httpVersion)}</TextCell>,
  priority: ({ entry }) => (
    <TextCell title={priorityDetail(entry) || undefined} className={PRIORITY_TONE[entry.priority]}>
      {entry.priority}
    </TextCell>
  ),
  cache: ({ entry }) => (
    <TextCell title={cacheDetail(entry) || undefined}>{entry.cache && CACHE_LABELS[entry.cache]}</TextCell>
  ),
  size: ({ entry }) => (
    <TextCell title={sizeHint(entry)} className="font-mono tabular">
      {formatBytes(entry.size)}
    </TextCell>
  ),
  time: ({ entry }) => (
    <TextCell className={cn('font-mono tabular', timeTone(entry.time))}>
      {formatDuration(entry.time)}
    </TextCell>
  ),
  waterfall: ({ entry, page, timeScale }) => <WaterfallCell entry={entry} page={page} range={timeScale} />,
}

export const RequestRow = memo(function RequestRow(props: RowProps) {
  const { entry, index, offset, columns, selected, checked, pinned, onSelect, onCheck } = props

  return (
    <div
      id={rowId(entry.id)}
      role="row"
      aria-rowindex={index + 2}
      aria-selected={selected}
      data-entry-id={entry.id}
      onClick={() => onSelect(entry)}
      style={{ height: ROW_HEIGHT, transform: `translateY(${offset}px)` }}
      className={cn(
        'absolute inset-x-0 top-0 grid cursor-default grid-cols-(--columns) items-center border-b border-border/60 text-xs',
        selected
          ? 'bg-selection-strong shadow-[inset_2px_0_0_var(--primary)]'
          : checked
            ? 'bg-selection hover:bg-selection-strong'
            : 'hover:bg-muted/60',
      )}
    >
      <div role="gridcell" className="flex justify-center" onClick={(e: MouseEvent) => e.stopPropagation()}>
        <Checkbox
          checked={checked}
          tabIndex={-1}
          // Keep focus (and scroll position) where it is; the row is keyboard-driven.
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.preventDefault()
            onCheck(entry, e.shiftKey)
          }}
          aria-label={`Select request ${entry.id + 1}`}
        />
      </div>
      <div
        role="gridcell"
        className="flex items-center justify-end gap-1 pr-3 font-mono text-subtle-foreground tabular"
      >
        {pinned && <Pin className="size-3 fill-current text-primary" aria-label="Pinned" />}
        {entry.id + 1}
      </div>
      {columns.map(({ id, align }) => (
        <div
          key={id}
          role="gridcell"
          data-column={id}
          className={cn('h-full min-w-0 content-center', align === 'right' && 'text-right')}
        >
          {CELLS[id](props)}
        </div>
      ))}
    </div>
  )
})
