import { FileBraces, NotebookPen, Pencil, Pin, Trash2 } from 'lucide-react'
import type { MouseEvent, ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { cn } from '@/lib/cn'
import { formatAgo, formatNumber, pluralize } from '@/lib/format'
import { deleteCaptures } from '@/services/library'
import { captureLink } from '@/services/url-state'
import { useAppStore } from '@/store'
import type { SavedCapture } from '@/store/library-slice'
import type { OpenDialog } from '@/store/ui-slice'
import { captureDetails } from './capture-details'

function Count({ icon, count, label }: { icon: ReactNode; count: number; label: string }) {
  if (!count) return null
  return (
    <span className="inline-flex items-center gap-0.5 tabular [&_svg]:size-3" title={pluralize(count, label)}>
      {icon}
      {formatNumber(count)}
      <span className="sr-only"> {count === 1 ? label : `${label}s`}</span>
    </span>
  )
}

/** Only shown when it is of use, but there for those who can't point at the row. */
const onHover =
  'opacity-0 group-hover/capture:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100'

interface CaptureListProps {
  captures: readonly SavedCapture[]
  onPick: (capture: SavedCapture) => void
  /** Whether picking one opens it, so that the ones other tabs have can't be picked. */
  opens?: boolean
  /** The dialog to come back to after renaming one. */
  within?: OpenDialog
}

/** Saved captures to pick one from. */
export function CaptureList({ captures, onPick, opens = true, within }: CaptureListProps) {
  return (
    <ul className="flex flex-col">
      {captures.map((capture) => (
        <CaptureRow key={capture.id} capture={capture} onPick={onPick} opens={opens} within={within} />
      ))}
    </ul>
  )
}

function CaptureRow({
  capture,
  onPick,
  opens,
  within,
}: Omit<CaptureListProps, 'captures'> & { capture: SavedCapture }) {
  const openDialog = useAppStore((s) => s.openDialog)
  const { id, fileName, isOpen, isOpenElsewhere, notes, pins, usedAt } = capture
  const isTaken = opens && (isOpen || isOpenElsewhere)
  const pick = (e: MouseEvent) => {
    e.preventDefault()
    onPick(capture)
  }
  const name = 'truncate text-[13px] font-medium'

  return (
    <li
      className={cn(
        'group/capture relative flex min-w-0 items-center gap-3 rounded-lg px-3 py-2',
        !isTaken && 'hover:bg-muted/60 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/40',
      )}
    >
      <FileBraces
        className={cn('size-4 shrink-0', isOpen ? 'text-primary' : 'text-subtle-foreground')}
        aria-hidden
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-w-0 items-center gap-2">
          {isTaken ? (
            <span className={cn(name, !isOpen && 'text-muted-foreground')}>{fileName}</span>
          ) : opens ? (
            // A link, so that it can be opened in a tab of its own as well.
            <a
              href={captureLink(id)}
              onClick={(e) => !e.metaKey && !e.ctrlKey && !e.shiftKey && pick(e)}
              className={cn(name, 'outline-none after:absolute after:inset-0')}
            >
              {fileName}
            </a>
          ) : (
            <button
              type="button"
              onClick={pick}
              className={cn(name, 'outline-none after:absolute after:inset-0')}
            >
              {fileName}
            </button>
          )}
          <span className="flex shrink-0 items-center gap-1.5 text-2xs text-muted-foreground">
            <Count icon={<NotebookPen />} count={notes} label="note" />
            <Count icon={<Pin />} count={pins} label="pin" />
          </span>
          {isOpen && <Badge tone="primary">Open</Badge>}
          {isOpenElsewhere && <Badge>Open in another tab</Badge>}
        </div>
        <span className="truncate text-xs text-muted-foreground">{captureDetails(capture)}</span>
      </div>
      <span className="shrink-0 text-xs text-subtle-foreground max-sm:hidden">{formatAgo(usedAt)}</span>
      {opens && (
        <div className={cn('relative flex shrink-0', isOpenElsewhere && 'invisible')}>
          <Tooltip content="Rename">
            <Button
              variant="ghost"
              size="icon-sm"
              className={onHover}
              onClick={() => openDialog({ type: 'rename', capture, back: within })}
              aria-label={`Rename ${fileName}`}
            >
              <Pencil />
            </Button>
          </Tooltip>
          <Tooltip content="Delete">
            <Button
              variant="ghost"
              size="icon-sm"
              className={cn(onHover, 'hover:text-danger', isOpen && 'invisible')}
              onClick={() => deleteCaptures([capture])}
              aria-label={`Delete ${fileName}`}
            >
              <Trash2 />
            </Button>
          </Tooltip>
        </div>
      )}
    </li>
  )
}
