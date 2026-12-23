import { Minus, Plus } from 'lucide-react'
import { MethodLabel, StatusCode } from '@/components/http-labels'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { CaptureDiff, ChangedEndpoint } from '@/har/compare'
import type { Entry } from '@/har/types'
import { cn } from '@/lib/cn'
import { formatBytes, formatDelta, formatDuration, formatNumber, pluralize } from '@/lib/format'

const LIMIT = 200

function EndpointList({ entries, kind }: { entries: Entry[]; kind: 'added' | 'removed' }) {
  if (!entries.length)
    return <p className="px-4 py-6 text-center text-xs text-muted-foreground">Nothing {kind}.</p>
  const Icon = kind === 'added' ? Plus : Minus
  return (
    <ul>
      {entries.slice(0, LIMIT).map((e) => (
        <li
          key={e.id}
          className="grid grid-cols-[16px_52px_1fr_auto] items-center gap-3 border-b border-border/60 px-4 py-1.5 text-xs last:border-0"
        >
          <Icon
            className={cn('size-3.5', kind === 'added' ? 'text-success' : 'text-danger')}
            aria-label={kind}
          />
          <MethodLabel method={e.method} />
          <span className="truncate font-mono" title={e.url}>
            <span className="text-subtle-foreground">{e.host}</span>
            {e.path.split('?')[0]}
          </span>
          <span className="text-muted-foreground tabular">{formatDuration(e.time)}</span>
        </li>
      ))}
    </ul>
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

function ChangedRow({ change }: { change: ChangedEndpoint }) {
  const { before, after, timeDelta, sizeDelta, statusChange, calls } = change
  return (
    <li className="grid grid-cols-[52px_1fr_auto_auto] items-center gap-3 border-b border-border/60 px-4 py-1.5 text-xs last:border-0">
      <MethodLabel method={after.method} />
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 @lg:flex-nowrap">
        <span className="max-w-full min-w-0 truncate font-mono" title={after.url}>
          {after.path.split('?')[0]}
        </span>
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
        <CallsBadge calls={calls} />
      </span>
      <span
        className={cn(
          'w-24 text-right tabular',
          timeDelta > 0 ? 'text-danger' : timeDelta < 0 ? 'text-success' : 'text-subtle-foreground',
        )}
      >
        {formatDelta(timeDelta, formatDuration)}
      </span>
      <span
        className={cn(
          'w-24 text-right tabular',
          sizeDelta > 0 ? 'text-warning' : sizeDelta < 0 ? 'text-success' : 'text-subtle-foreground',
        )}
      >
        {formatDelta(sizeDelta, formatBytes)}
      </span>
    </li>
  )
}

export function CompareChanges({ diff }: { diff: CaptureDiff }) {
  return (
    <Tabs defaultValue="changed" className="rounded-lg border bg-panel">
      <TabsList className="border-b px-4">
        <TabsTrigger value="changed">
          Changed <span className="text-subtle-foreground tabular">{diff.changed.length}</span>
        </TabsTrigger>
        <TabsTrigger value="added">
          New <span className="text-subtle-foreground tabular">{diff.added.length}</span>
        </TabsTrigger>
        <TabsTrigger value="removed">
          Removed <span className="text-subtle-foreground tabular">{diff.removed.length}</span>
        </TabsTrigger>
      </TabsList>
      <TabsContent value="changed" className="outline-none">
        {!diff.changed.length && (
          <p className="px-4 py-6 text-center text-xs text-muted-foreground">
            Every endpoint answers with the same status, as often as before, and within 50 ms and 512 bytes.
          </p>
        )}
        <ul>
          {diff.changed.slice(0, LIMIT).map((change) => (
            <ChangedRow key={change.key} change={change} />
          ))}
        </ul>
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
