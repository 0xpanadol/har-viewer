import { Minus, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { MethodLabel, OperationName, RequestName, StatusCode } from '@/components/http-labels'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  SegmentedControl,
  SegmentedItem,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'
import { CHANGE_LABELS, type CaptureDiff, type ChangedEndpoint, type ChangeKind } from '@/har/compare'
import type { Entry } from '@/har/types'
import { cn } from '@/lib/cn'
import { formatBytes, formatDelta, formatDuration, formatNumber, pluralize } from '@/lib/format'
import { useAppStore } from '@/store'

const PAGE = 200

/** Shows long lists in parts; there can be thousands of rows. */
function Pages<T>({
  items,
  children,
}: {
  items: readonly T[]
  children: (item: T, index: number) => ReactNode
}) {
  const [limit, setLimit] = useState(PAGE)
  const rest = items.length - limit
  return (
    <>
      <ul>{items.slice(0, limit).map(children)}</ul>
      {rest > 0 && (
        <div className="border-t border-border/60 p-2 text-center">
          <Button variant="ghost" size="sm" onClick={() => setLimit(limit + PAGE)}>
            Show {formatNumber(Math.min(PAGE, rest))} more of {formatNumber(rest)}
          </Button>
        </div>
      )}
    </>
  )
}

function EndpointList({ entries, kind }: { entries: Entry[]; kind: 'added' | 'removed' }) {
  if (!entries.length)
    return <p className="px-4 py-6 text-center text-xs text-muted-foreground">Nothing {kind}.</p>
  const Icon = kind === 'added' ? Plus : Minus
  return (
    <Pages items={entries}>
      {(e) => (
        <li
          key={e.id}
          className="grid grid-cols-[16px_52px_1fr_auto] items-center gap-3 border-b border-border/60 px-4 py-1.5 text-xs last:border-0"
        >
          <Icon
            className={cn('size-3.5', kind === 'added' ? 'text-success' : 'text-danger')}
            aria-label={kind}
          />
          <MethodLabel method={e.method} />
          <span className="flex min-w-0" title={e.url}>
            <RequestName entry={e} withoutQuery />
          </span>
          <span className="text-muted-foreground tabular">{formatDuration(e.time)}</span>
        </li>
      )}
    </Pages>
  )
}

const count = (n: number) => `×${formatNumber(n)}`

/** Says which calls the row stands for, when the endpoint was called more than once. */
function CallsBadge({ calls }: { calls: ChangedEndpoint['calls'] }) {
  if (calls.before !== calls.after) {
    return (
      <Badge
        tone={calls.after > calls.before ? 'warning' : 'neutral'}
        title={`Called ${pluralize(calls.before, 'time')} before and ${pluralize(calls.after, 'time')} after. The call that changed the most is shown.`}
      >
        {count(calls.before)} → {count(calls.after)}
      </Badge>
    )
  }
  if (calls.after === 1) return null
  return (
    <Badge title="The call that changed the most is shown.">
      {formatNumber(calls.changed)} of {formatNumber(calls.after)} calls
    </Badge>
  )
}

const BODY_KINDS = ['request', 'response'] as const

function ChangedRow({ change, onOpen }: { change: ChangedEndpoint; onOpen: () => void }) {
  const { pairs, timeDelta, sizeDelta, statusChange, kinds, calls } = change
  const [before, after] = pairs[0]
  return (
    <li className="border-b border-border/60 last:border-0">
      <button
        type="button"
        onClick={onOpen}
        title={after.url}
        className="grid w-full cursor-default grid-cols-[52px_1fr_auto] items-center gap-3 px-4 py-1.5 text-left text-xs outline-none hover:bg-muted/60 focus-visible:bg-muted"
      >
        <MethodLabel method={after.method} />
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 @lg:flex-nowrap">
          <span
            className={cn(
              'max-w-full min-w-0 truncate font-mono',
              after.operation && 'text-subtle-foreground',
            )}
          >
            {after.path.split('?')[0]}
          </span>
          {after.operation && <OperationName operation={after.operation} className="max-w-full" />}
          {statusChange && (
            <span className="inline-flex shrink-0 items-center gap-1.5">
              <StatusCode status={before.status} />
              <span className="text-subtle-foreground" aria-hidden>
                →
              </span>
              <span className="sr-only">changed to</span>
              <StatusCode status={after.status} />
            </span>
          )}
          {BODY_KINDS.filter((kind) => kinds.has(kind)).map((kind) => (
            <Badge key={kind}>{CHANGE_LABELS[kind]}</Badge>
          ))}
          <CallsBadge calls={calls} />
        </span>
        <span className="flex flex-col items-end tabular @lg:flex-row">
          <span
            className={cn(
              'text-right @lg:w-24',
              timeDelta > 0 ? 'text-danger' : timeDelta < 0 ? 'text-success' : 'text-subtle-foreground',
            )}
          >
            {formatDelta(timeDelta, formatDuration)}
          </span>
          <span
            className={cn(
              'text-right @lg:w-24',
              sizeDelta > 0 ? 'text-warning' : sizeDelta < 0 ? 'text-success' : 'text-subtle-foreground',
            )}
          >
            {formatDelta(sizeDelta, formatBytes)}
          </span>
        </span>
      </button>
    </li>
  )
}

interface ChangedListProps {
  changed: readonly ChangedEndpoint[]
  captures: readonly [before: string, after: string]
}

function ChangedList({ changed, captures }: ChangedListProps) {
  const openDialog = useAppStore((s) => s.openDialog)
  const [kind, setKind] = useState<ChangeKind | 'all'>('all')
  if (!changed.length) {
    return (
      <p className="px-4 py-6 text-center text-xs text-muted-foreground">
        Every endpoint answers with the same status and content, as often as before, and within 50 ms.
      </p>
    )
  }

  const kinds = (Object.keys(CHANGE_LABELS) as ChangeKind[]).filter((k) =>
    changed.some((c) => c.kinds.has(k)),
  )
  // The kind may be gone after another capture was chosen.
  const picked = kinds.find((k) => k === kind) ?? 'all'
  const shown = picked === 'all' ? changed : changed.filter((c) => c.kinds.has(picked))

  /** Opens the calls of one endpoint, and lets the reader go on to those of the others. */
  const open = (change: ChangedEndpoint) =>
    openDialog({
      type: 'diff',
      pairs: shown.flatMap((c) => c.pairs),
      index: shown.slice(0, shown.indexOf(change)).reduce((sum, c) => sum + c.pairs.length, 0),
      captures,
    })

  return (
    <>
      {kinds.length > 1 && (
        <div className="scrollbar-none overflow-x-auto border-b px-4 py-2">
          <SegmentedControl
            type="single"
            value={picked}
            onValueChange={(value) => value && setKind(value as ChangeKind | 'all')}
            aria-label="What changed"
          >
            <SegmentedItem value="all">All</SegmentedItem>
            {kinds.map((k) => (
              <SegmentedItem key={k} value={k}>
                {CHANGE_LABELS[k]}
                <span className="font-normal tabular opacity-85">
                  {formatNumber(changed.filter((c) => c.kinds.has(k)).length)}
                </span>
              </SegmentedItem>
            ))}
          </SegmentedControl>
        </div>
      )}
      <Pages key={picked} items={shown}>
        {(change) => <ChangedRow key={change.key} change={change} onOpen={() => open(change)} />}
      </Pages>
    </>
  )
}

interface CompareChangesProps {
  diff: CaptureDiff
  /** File names of the two captures. */
  captures: readonly [before: string, after: string]
}

export function CompareChanges({ diff, captures }: CompareChangesProps) {
  return (
    <Tabs defaultValue="changed" className="rounded-lg border bg-panel">
      <TabsList className="border-b px-4">
        <TabsTrigger value="changed">
          Changed <span className="text-subtle-foreground tabular">{formatNumber(diff.changed.length)}</span>
        </TabsTrigger>
        <TabsTrigger value="added">
          New <span className="text-subtle-foreground tabular">{formatNumber(diff.added.length)}</span>
        </TabsTrigger>
        <TabsTrigger value="removed">
          Removed <span className="text-subtle-foreground tabular">{formatNumber(diff.removed.length)}</span>
        </TabsTrigger>
      </TabsList>
      <TabsContent value="changed" className="outline-none">
        <ChangedList changed={diff.changed} captures={captures} />
      </TabsContent>
      <TabsContent value="added" className="outline-none">
        <EndpointList entries={diff.added} kind="added" />
      </TabsContent>
      <TabsContent value="removed" className="outline-none">
        <EndpointList entries={diff.removed} kind="removed" />
      </TabsContent>
    </Tabs>
  )
}
