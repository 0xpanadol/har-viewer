import {
  ChevronsUpDown,
  FileBraces,
  FileStack,
  FileUp,
  FlaskConical,
  FolderOpen,
  GitCompareArrows,
  Pencil,
  Save,
  Trash2,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useSavedCaptures } from '@/hooks/use-saved-captures'
import { pickFile } from '@/lib/file-picker'
import { formatAgo, formatNumber } from '@/lib/format'
import { MOD } from '@/lib/platform'
import {
  closeCapture,
  compareWithSaved,
  deleteOpenCapture,
  loadComparison,
  mergeFile,
  openSample,
  openSaved,
  persistSession,
} from '@/services/capture'
import { useAppStore } from '@/store'
import type { SavedCapture } from '@/store/library-slice'
import { selectIsDirty } from '@/store/selectors'
import { captureDetails } from '../captures/capture-details'
import { openFromPicker } from '../command/commands'

const RECENT_SHOWN = 5
const COMPARABLE_SHOWN = 10

async function compareWithFile() {
  const file = await pickFile()
  if (file) await loadComparison(file)
}

async function mergeWithFile() {
  const file = await pickFile()
  if (file) await mergeFile(file)
}

interface CaptureItemProps {
  capture: SavedCapture
  disabled?: boolean
  onSelect: (capture: SavedCapture) => void
}

function CaptureItem({ capture, disabled, onSelect }: CaptureItemProps) {
  return (
    <DropdownMenuItem disabled={disabled} onSelect={() => onSelect(capture)} title={captureDetails(capture)}>
      <FileBraces />
      <span className="truncate">{capture.fileName}</span>
      <DropdownMenuShortcut className="shrink-0 tracking-normal">
        {disabled ? 'in another tab' : formatAgo(capture.usedAt)}
      </DropdownMenuShortcut>
    </DropdownMenuItem>
  )
}

function CompareItem({ others }: { others: readonly SavedCapture[] }) {
  if (!others.length) {
    return (
      <DropdownMenuItem onSelect={compareWithFile}>
        <GitCompareArrows /> Compare with…
      </DropdownMenuItem>
    )
  }
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <GitCompareArrows /> Compare with
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-80 max-w-[calc(100vw-1rem)]">
        <DropdownMenuItem onSelect={compareWithFile}>
          <FileUp /> Choose a file…
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {others.slice(0, COMPARABLE_SHOWN).map((capture) => (
          <CaptureItem key={capture.id} capture={capture} onSelect={compareWithSaved} />
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

function FileMenuItems() {
  const isLive = useAppStore((s) => s.source === 'live')
  const openDialog = useAppStore((s) => s.openDialog)
  const captures = useSavedCaptures() ?? []
  const open = captures.find((c) => c.isOpen)
  const others = captures.filter((c) => !c.isOpen)

  return (
    <>
      <DropdownMenuItem onSelect={() => void openFromPicker()}>
        <FileUp /> Open file…
        <DropdownMenuShortcut>{MOD} O</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={mergeWithFile}>
        <FileStack /> Merge another HAR…
      </DropdownMenuItem>
      <CompareItem others={others} />
      <DropdownMenuItem onSelect={openSample}>
        <FlaskConical /> Load sample capture
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      {others.length > 0 && (
        <>
          <DropdownMenuLabel>Recent</DropdownMenuLabel>
          {others.slice(0, RECENT_SHOWN).map((capture) => (
            <CaptureItem
              key={capture.id}
              capture={capture}
              disabled={capture.isOpenElsewhere}
              onSelect={openSaved}
            />
          ))}
          <DropdownMenuItem onSelect={() => openDialog({ type: 'captures' })}>
            <FolderOpen /> All captures…
            <DropdownMenuShortcut>O</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      )}
      {!isLive && (
        <DropdownMenuItem onSelect={() => void persistSession({ notify: true })}>
          <Save /> Save session
          <DropdownMenuShortcut>{MOD} S</DropdownMenuShortcut>
        </DropdownMenuItem>
      )}
      {open && (
        <DropdownMenuItem onSelect={() => openDialog({ type: 'rename', capture: open })}>
          <Pencil /> Rename…
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={closeCapture}>
        <X /> Close
      </DropdownMenuItem>
      {!isLive && (
        <DropdownMenuItem variant="danger" onSelect={deleteOpenCapture}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      )}
    </>
  )
}

export function FileMenu() {
  const fileName = useAppStore((s) => s.fileName)
  const count = useAppStore((s) => s.entries.length)
  const creator = useAppStore((s) => s.log?.creator)
  const isDirty = useAppStore(selectIsDirty)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 max-w-[min(40vw,360px)] min-w-0 shrink gap-2 px-2 text-foreground"
        >
          <FileBraces className="text-muted-foreground" />
          <span className="truncate font-medium">{fileName || 'Untitled capture'}</span>
          {isDirty && (
            <span className="size-1.5 shrink-0 rounded-full bg-warning" aria-label="Unsaved changes" />
          )}
          <span className="hidden font-normal text-subtle-foreground tabular sm:inline">
            {formatNumber(count)}
          </span>
          <ChevronsUpDown className="text-subtle-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-80 max-w-[calc(100vw-1rem)]">
        <DropdownMenuLabel className="normal-case">
          <span className="block truncate text-xs font-medium tracking-normal text-foreground">
            {fileName}
          </span>
          <span className="block font-normal tracking-normal">
            {formatNumber(count)} requests{creator && ` · ${creator.name} ${creator.version}`}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <FileMenuItems />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
