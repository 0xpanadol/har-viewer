import type { Hint } from '@/har/decode'
import { cn } from '@/lib/cn'
import { CopyButton } from './copy-button'
import { Highlight } from './highlight'
import { TokenList } from './token-list'
import { useDecoded } from './use-decoded'
import { ValueHint } from './value-hint'

export interface KeyValue {
  name: string
  value: string
}

interface KeyValueListProps {
  items: readonly KeyValue[]
  /** Puts a value in a form that people can read, or gives null when it already is. */
  hint?: (value: string) => Hint | null
  /** When the values were sent. With it, the tokens in them are shown, and whether they had expired. */
  sentAt?: number
  empty?: string
  className?: string
}

export function KeyValueList({ items, hint, sentAt, empty = 'None', className }: KeyValueListProps) {
  const rows = useDecoded(items, { hint, tokens: sentAt !== undefined })
  if (!rows.length)
    return <p className="px-3 text-xs text-subtle-foreground">{items.length ? 'No matches' : empty}</p>

  return (
    <dl className={cn('grid grid-cols-[minmax(96px,34%)_1fr] font-mono text-xs', className)}>
      {rows.map(({ item, hint, tokens }, i) => (
        <div
          key={`${item.name}-${i}`}
          className="group/row col-span-2 grid grid-cols-subgrid items-start px-3 py-[3px] hover:bg-muted/60"
        >
          <dt className="truncate py-0.5 pr-3 text-muted-foreground" title={item.name}>
            <Highlight text={item.name} />
          </dt>
          <dd className="relative min-w-0 py-0.5 pr-6 break-all text-foreground">
            <Highlight text={item.value} />
            {hint && <ValueHint hint={hint} />}
            <CopyButton
              value={item.value}
              label={`Copy ${item.name}`}
              className="absolute -top-0.5 right-0 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
            />
          </dd>
          {tokens.length > 0 && (
            <dd className="col-span-2 min-w-0">
              <TokenList tokens={tokens} sentAt={sentAt ?? 0} lineClassName="ml-[max(96px,34%)]" />
            </dd>
          )}
        </div>
      ))}
    </dl>
  )
}
