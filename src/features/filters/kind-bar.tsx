import { Toolbar } from 'radix-ui'
import type { MouseEvent } from 'react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { Tooltip } from '@/components/ui/tooltip'
import { KIND_LABELS, type RequestKind } from '@/har/kind'
import { cn } from '@/lib/cn'
import { formatNumber, pluralize } from '@/lib/format'
import { ALT, MOD } from '@/lib/platform'
import { useAppStore } from '@/store'
import { selectFacets } from '@/store/selectors'

const HINTS: Partial<Record<RequestKind, string>> = {
  fetch: 'fetch(), XMLHttpRequest and server-sent events',
  doc: 'Pages and frames',
  js: 'Scripts and workers',
  media: 'Audio and video',
  socket: 'WebSockets',
  other: 'Pings, preflights and whatever can’t be told',
}

const button =
  'inline-flex h-6 shrink-0 cursor-default items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors outline-none select-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 aria-pressed:bg-primary/12 aria-pressed:text-primary pointer-coarse:h-8'

/** Quick filter by what requests were made for, as in browser dev tools. */
export function KindBar() {
  const counts = useAppStore((s) => selectFacets(s).kinds)
  const picked = useAppStore((s) => s.kinds)
  const hidden = useAppStore((s) => s.hidden.kinds)
  const setFacet = useAppStore((s) => s.setFacet)

  // A filter from a link or saved view can name a kind this capture doesn't have.
  const kinds = (Object.keys(KIND_LABELS) as RequestKind[]).filter(
    (kind) => counts.some((o) => o.value === kind) || picked.includes(kind) || hidden?.includes(kind),
  )
  if (kinds.length < 2) return null

  return (
    <Toolbar.Root
      aria-label="Kind of request"
      className="-mx-1 scrollbar-none flex items-center gap-0.5 overflow-x-auto px-1 py-0.5"
    >
      <Toolbar.Button
        aria-pressed={!picked.length && !hidden}
        onClick={() => setFacet('kinds', [])}
        className={button}
      >
        All
      </Toolbar.Button>
      <span className="mx-1 h-4 w-px shrink-0 bg-border" />
      {kinds.map((kind) => (
        <KindButton
          key={kind}
          kind={kind}
          count={counts.find((o) => o.value === kind)?.count ?? 0}
          picked={picked.includes(kind)}
          others={picked.some((other) => other !== kind)}
          hidden={hidden?.includes(kind) ?? false}
        />
      ))}
    </Toolbar.Root>
  )
}

interface KindButtonProps {
  kind: RequestKind
  count: number
  picked: boolean
  /** Whether other kinds are picked. */
  others: boolean
  hidden: boolean
}

function KindButton({ kind, count, picked, others, hidden }: KindButtonProps) {
  const toggleFacet = useAppStore((s) => s.toggleFacet)
  const toggleHidden = useAppStore((s) => s.toggleHidden)
  const setFacet = useAppStore((s) => s.setFacet)
  const label = KIND_LABELS[kind]

  const only = () => setFacet('kinds', [kind])
  const toggle = () => toggleFacet('kinds', kind)
  const hide = () => toggleHidden('kinds', kind)
  const onClick = (e: MouseEvent) => {
    if (e.altKey || hidden) hide()
    else if (e.ctrlKey || e.metaKey || e.shiftKey || (picked && !others)) toggle()
    else only()
  }

  return (
    <ContextMenu>
      <Tooltip
        content={
          <>
            {HINTS[kind] && <span className="block">{HINTS[kind]}</span>}
            <span className="block text-background/70">
              {hidden ? 'Hidden. Click to show again' : `${MOD}-click to combine, ${ALT}-click to hide`}
            </span>
          </>
        }
        side="bottom"
      >
        <ContextMenuTrigger asChild>
          <Toolbar.Button
            aria-pressed={picked}
            aria-label={`${label}, ${hidden ? 'hidden' : pluralize(count, 'request')}`}
            onClick={onClick}
            className={cn(button, hidden && 'text-subtle-foreground line-through decoration-danger')}
          >
            {label}
            <span className="hidden font-normal tabular opacity-85 @2xl:inline">{formatNumber(count)}</span>
          </Toolbar.Button>
        </ContextMenuTrigger>
      </Tooltip>
      <ContextMenuContent>
        <ContextMenuItem onSelect={only}>Show only {label}</ContextMenuItem>
        {(picked || others) && (
          <ContextMenuItem onSelect={toggle}>
            {picked ? `Stop showing ${label}` : `Also show ${label}`}
          </ContextMenuItem>
        )}
        <ContextMenuItem onSelect={hide}>{hidden ? `Stop hiding ${label}` : `Hide ${label}`}</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
