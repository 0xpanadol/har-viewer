import { FileUp, FolderOpen, Search } from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { InputGroup } from '@/components/ui/input'
import { useSavedCaptures } from '@/hooks/use-saved-captures'
import { formatBytes, pluralize } from '@/lib/format'
import { openSaved } from '@/services/capture'
import { deleteCaptures } from '@/services/library'
import { useAppStore } from '@/store'
import type { SavedCapture } from '@/store/library-slice'
import { openFromPicker } from '../command/commands'
import { captureSize } from './capture-details'
import { CaptureList } from './capture-list'

/** With fewer than this many, looking is faster than typing. */
const SEARCHABLE = 8

const matches = ({ fileName, host, files }: SavedCapture, query: string) =>
  [fileName, host, ...files.map((file) => file.name)].some((text) =>
    text.toLowerCase().includes(query.trim().toLowerCase()),
  )

/** Starts where one can be picked right away, the first being the one to go back to. */
function focusFirst(e: Event) {
  e.preventDefault()
  const dialog = e.currentTarget as HTMLElement
  ;(dialog.querySelector<HTMLElement>('input, li a') ?? dialog).focus()
}

/** The arrow keys go through the captures, and up from the first to the field that finds them. */
function moveFocus(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  e.preventDefault()
  const stops = [...e.currentTarget.querySelectorAll<HTMLElement>('input, li a')]
  const at = stops.findIndex((stop) => (stop.closest('li') ?? stop).contains(document.activeElement))
  stops[at + (e.key === 'ArrowDown' ? 1 : -1)]?.focus()
}

function Captures() {
  const closeDialog = useAppStore((s) => s.closeDialog)
  const captures = useSavedCaptures() ?? []
  const [query, setQuery] = useState('')
  const found = captures.filter((capture) => matches(capture, query))
  const isClosed = (capture: SavedCapture) => !capture.isOpen && !capture.isOpenElsewhere
  const closed = captures.filter(isClosed)
  const size = captures.reduce((sum, capture) => sum + captureSize(capture), 0)
  const pick = (capture: SavedCapture) => {
    closeDialog()
    openSaved(capture)
  }
  const pickFirst = () => {
    const first = found.find(isClosed)
    if (first) pick(first)
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Captures</DialogTitle>
        <DialogDescription>
          What you opened stays in this browser with its notes, pins and filters. Only the oldest ones without
          notes or pins are removed, when there are too many.
        </DialogDescription>
      </DialogHeader>
      {captures.length >= SEARCHABLE && (
        <div className="border-b px-5 py-2.5">
          <InputGroup leading={<Search />}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && pickFirst()}
              placeholder="Find by name or host…"
              aria-label="Find a capture"
              autoComplete="off"
              spellCheck={false}
            />
          </InputGroup>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {found.length > 0 ? (
          <CaptureList captures={found} onPick={pick} within={{ type: 'captures' }} />
        ) : (
          <EmptyState
            icon={<FolderOpen />}
            title={captures.length ? 'No capture has that name' : 'Nothing saved yet'}
            description={captures.length ? undefined : 'Captures that you open are listed here.'}
          />
        )}
      </div>
      <DialogFooter>
        <span className="mr-auto text-xs text-muted-foreground tabular">
          {pluralize(captures.length, 'capture')}
          {size > 0 && <span className="max-sm:hidden"> · {formatBytes(size)}</span>}
        </span>
        {closed.length > 1 && (
          <Button variant="danger" size="sm" onClick={() => deleteCaptures(closed)}>
            {closed.length < captures.length ? 'Delete all others' : 'Delete all'}
          </Button>
        )}
        <Button
          size="sm"
          onClick={() => {
            closeDialog()
            void openFromPicker()
          }}
        >
          <FileUp /> Open file…
        </Button>
      </DialogFooter>
    </>
  )
}

/** All captures that are saved, to go on with one of them or to delete some. */
export function CapturesDialog() {
  const open = useAppStore((s) => s.dialog.type === 'captures')
  const closeDialog = useAppStore((s) => s.closeDialog)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && closeDialog()}>
      <DialogContent className="max-w-2xl" onOpenAutoFocus={focusFirst} onKeyDown={moveFocus}>
        <Captures />
      </DialogContent>
    </Dialog>
  )
}
