import { ArrowLeft, ArrowLeftRight, ChevronDown, ChevronUp } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { MethodLabel, StatusCode, UrlText } from '@/components/http-labels'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip } from '@/components/ui/tooltip'
import { compareCalls, diffDetails, hasChanged, type EntryPair } from '@/har/compare'
import type { Entry } from '@/har/types'
import { useDialog } from '@/hooks/use-dialog'
import { useKeyPress } from '@/hooks/use-key-press'
import { cn } from '@/lib/cn'
import { formatBytes, formatDelta, formatDuration, formatNumber } from '@/lib/format'
import { useAppStore } from '@/store'
import type { DialogState } from '@/store/ui-slice'
import { RequestBodyDiff, ResponseBodyDiff } from './body-diff'
import { OverviewDiff } from './overview-diff'

type DiffDialogState = Extract<DialogState, { type: 'diff' }>

interface DeltaProps {
  value: number
  format: (n: number) => string
  /** For when there is more; less is always an improvement. */
  moreClassName: string
}

function Delta({ value, format, moreClassName }: DeltaProps) {
  if (!value) return null
  return <span className={value > 0 ? moreClassName : 'text-success'}> ({formatDelta(value, format)})</span>
}

interface SideProps {
  letter: 'A' | 'B'
  name: string
  entry: Entry
  timeDelta?: number
  sizeDelta?: number
}

function Side({ letter, name, entry, timeDelta = 0, sizeDelta = 0 }: SideProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-5 py-2.5">
      <div className="flex min-w-0 items-center gap-2 text-xs">
        <span
          className={cn(
            'grid size-[18px] shrink-0 place-items-center rounded text-2xs font-semibold',
            letter === 'A' ? 'bg-danger/14 text-danger' : 'bg-success/14 text-success',
          )}
        >
          {letter}
        </span>
        <span className="truncate font-medium" title={name}>
          {name}
        </span>
        <MethodLabel method={entry.method} />
        <StatusCode status={entry.status} pending={entry.pending} />
        <span className="ml-auto shrink-0 text-muted-foreground tabular">
          {formatDuration(entry.time)}
          <Delta value={timeDelta} format={formatDuration} moreClassName="text-danger" />
          {' · '}
          {formatBytes(entry.size)}
          <Delta value={sizeDelta} format={formatBytes} moreClassName="text-warning" />
        </span>
      </div>
      <span className="flex min-w-0" title={entry.url}>
        <UrlText host={entry.host} path={entry.path} />
      </span>
    </div>
  )
}

/** Says whether there is anything to see in a tab before it is opened. */
function BodyTab({ value, differs, children }: { value: string; differs: boolean; children: ReactNode }) {
  return (
    <TabsTrigger value={value}>
      {children}
      {differs ? (
        <span className="size-1.5 rounded-full bg-warning">
          <span className="sr-only">differs</span>
        </span>
      ) : (
        <span className="font-normal text-subtle-foreground">same</span>
      )}
    </TabsTrigger>
  )
}

function DiffContent({ dialog, onClose }: { dialog: DiffDialogState; onClose: () => void }) {
  const openDialog = useAppStore((s) => s.openDialog)
  const [swapped, setSwapped] = useState(false)
  const [tab, setTab] = useState('overview')

  const { pairs, index, captures, titles, back } = dialog
  const pair = pairs[index]!
  const [before, after]: EntryPair = swapped ? [pair[1], pair[0]] : pair
  const nameOf = (side: 0 | 1) => titles?.[side] ?? `${captures?.[side] ?? ''} #${pair[side].id + 1}`.trim()
  const names = swapped ? ([nameOf(1), nameOf(0)] as const) : ([nameOf(0), nameOf(1)] as const)

  const groups = diffDetails([before, after])
  const fields = groups.flatMap((group) => group.fields)
  const { kinds, timeDelta, sizeDelta } = compareCalls([before, after])
  const bodies = { pair: [before, after] as const, names }

  const step = (by: number) => {
    if (pairs[index + by]) openDialog({ ...dialog, index: index + by })
  }
  useKeyPress({ j: () => step(1), k: () => step(-1) })

  return (
    <>
      <DialogHeader className="flex-row items-center gap-1 py-3">
        {back && (
          <Tooltip content="Back" shortcut={['Esc']} side="bottom">
            <Button variant="ghost" size="icon-sm" className="-ml-2" aria-label="Back" onClick={onClose}>
              <ArrowLeft />
            </Button>
          </Tooltip>
        )}
        <div className="mr-auto min-w-0">
          <DialogTitle>Compare requests</DialogTitle>
          <DialogDescription className="sr-only">
            What differs between {names[0]} and {names[1]}
          </DialogDescription>
        </div>
        {pairs.length > 1 && (
          <>
            <span className="px-1 text-xs whitespace-nowrap text-muted-foreground tabular">
              {formatNumber(index + 1)} of {formatNumber(pairs.length)}
            </span>
            <Tooltip content="Previous request" shortcut={['K']} side="bottom">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Previous request"
                disabled={index === 0}
                onClick={() => step(-1)}
              >
                <ChevronUp />
              </Button>
            </Tooltip>
            <Tooltip content="Next request" shortcut={['J']} side="bottom">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Next request"
                disabled={index === pairs.length - 1}
                onClick={() => step(1)}
              >
                <ChevronDown />
              </Button>
            </Tooltip>
          </>
        )}
        <Tooltip content="Swap A and B" side="bottom">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Swap A and B"
            onClick={() => setSwapped(!swapped)}
          >
            <ArrowLeftRight />
          </Button>
        </Tooltip>
      </DialogHeader>

      <div className="grid shrink-0 border-b max-md:divide-y md:grid-cols-2 md:divide-x">
        <Side letter="A" name={names[0]} entry={before} />
        <Side letter="B" name={names[1]} entry={after} timeDelta={timeDelta} sizeDelta={sizeDelta} />
      </div>

      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
        <TabsList className="border-b px-5">
          <TabsTrigger value="overview">
            Overview{' '}
            <span className="font-normal text-subtle-foreground tabular">
              {formatNumber(fields.filter(hasChanged).length)}
            </span>
          </TabsTrigger>
          <BodyTab value="request" differs={kinds.includes('request')}>
            Request body
          </BodyTab>
          <BodyTab value="response" differs={kinds.includes('response')}>
            Response body
          </BodyTab>
        </TabsList>
        {(
          [
            ['overview', <OverviewDiff groups={groups} />],
            ['request', <RequestBodyDiff {...bodies} />],
            ['response', <ResponseBodyDiff {...bodies} />],
          ] as const
        ).map(([value, content]) => (
          <TabsContent
            // Folds, marks and scroll position belong to one pair.
            key={`${value} ${index} ${swapped}`}
            value={value}
            className="flex min-h-0 flex-1 flex-col outline-none data-[state=inactive]:hidden"
          >
            {content}
          </TabsContent>
        ))}
      </Tabs>
    </>
  )
}

/** Steps through pairs of requests, two of this capture or one of each when comparing captures. */
export function DiffDialog() {
  const { open, shown } = useDialog('diff')
  const closeDialog = useAppStore((s) => s.closeDialog)
  const openDialog = useAppStore((s) => s.openDialog)
  const onClose = () => (shown?.back ? openDialog(shown.back) : closeDialog())

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent full>{shown && <DiffContent dialog={shown} onClose={onClose} />}</DialogContent>
    </Dialog>
  )
}
