import type { Operation } from '@/har/graphql'
import { statusGroup } from '@/har/parse'
import type { Entry } from '@/har/types'
import { cn } from '@/lib/cn'
import { STATUS_DOT, STATUS_TEXT } from './status-colors'

const METHOD_COLORS: Record<string, string> = {
  GET: 'text-method-get',
  POST: 'text-method-post',
  PUT: 'text-method-put',
  PATCH: 'text-method-put',
  DELETE: 'text-method-delete',
}

export function MethodLabel({ method, className }: { method: string; className?: string }) {
  return (
    <span
      className={cn(
        'font-mono text-xs font-medium',
        METHOD_COLORS[method] ?? 'text-muted-foreground',
        className,
      )}
    >
      {method}
    </span>
  )
}

interface StatusProps {
  status: number
  statusText?: string
  className?: string
  pending?: boolean
}

/** Dot + code; color is never the only signal (the code is always printed). */
export function StatusCode({ status, statusText, pending, className }: StatusProps) {
  const group = pending ? 'pending' : statusGroup(status)
  return (
    <span
      className={cn(
        'inline-flex min-w-0 items-center gap-1.5 font-mono text-xs tabular',
        STATUS_TEXT[group],
        className,
      )}
    >
      <span className={cn('size-1.5 shrink-0 rounded-full', STATUS_DOT[group])} aria-hidden />
      <span>{pending ? 'pending' : status || 'failed'}</span>
      {!pending && statusText && (
        <span className="truncate font-sans text-muted-foreground">{statusText}</span>
      )}
    </span>
  )
}

/** "AddToCart". Queries are the usual case, so only other types are mentioned. */
export function OperationName({ operation, className }: { operation: Operation; className?: string }) {
  const { type, name } = operation
  return (
    <span className={cn('truncate font-mono', className)}>
      {type && type !== 'query' && <span className="text-muted-foreground">{type} </span>}
      {name}
    </span>
  )
}

interface RequestNameProps {
  entry: Pick<Entry, 'host' | 'path' | 'operation'>
  withoutQuery?: boolean
  className?: string
}

/**
 * What tells a request apart stands out: the path, or what is asked for in GraphQL, where all requests
 * have the same one. The rest gives way to it when there isn't enough room, or goes in a narrow
 * `@container/name`.
 */
export function RequestName({ entry, withoutQuery = false, className }: RequestNameProps) {
  const { host, path, operation } = entry
  const address = withoutQuery || operation ? path.split('?')[0] : path
  if (!operation) {
    return (
      <span className={cn('min-w-0 truncate font-mono', className)}>
        <span className="text-subtle-foreground">{host}</span>
        {address}
      </span>
    )
  }
  return (
    <span className={cn('flex min-w-0 gap-2 font-mono', className)}>
      <span className="truncate text-subtle-foreground @max-[14rem]/name:hidden">
        {host}
        {address}
      </span>
      <OperationName operation={operation} className="max-w-3/4 shrink-0 @max-[14rem]/name:max-w-full" />
    </span>
  )
}
