import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual'
import { ChevronRight } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, type CSSProperties, type KeyboardEvent } from 'react'
import { MethodLabel, RequestName } from '@/components/http-labels'
import { STATUS_DOT } from '@/components/status-colors'
import type { InitiatorRow } from '@/har/initiators'
import { entryStatusGroup } from '@/har/parse'
import { cn } from '@/lib/cn'
import { formatDuration, formatNumber } from '@/lib/format'
import { useAppStore } from '@/store'

const ROW_HEIGHT = 28
/** How far each level is moved to the right, in px. */
const INDENT = 18

const itemId = (entryId: number) => `initiator-${entryId}`

interface TreeItemProps {
  row: InitiatorRow
  open: boolean
  selected: boolean
  onToggle: () => void
  style: CSSProperties
}

function TreeItem({ row, open, selected, onToggle, style }: TreeItemProps) {
  const { node, depth, position, siblings } = row
  const { entry } = node
  const hasChildren = node.children.length > 0

  return (
    <div
      id={itemId(entry.id)}
      role="treeitem"
      aria-level={depth + 1}
      aria-posinset={position}
      aria-setsize={siblings}
      aria-expanded={hasChildren ? open : undefined}
      aria-selected={selected}
      onClick={() => useAppStore.getState().inspect(entry.id)}
      style={{ ...style, paddingLeft: 12 + depth * INDENT }}
      className={cn(
        'absolute inset-x-0 top-0 flex cursor-default items-center gap-2 pr-4 text-xs',
        selected ? 'bg-selection-strong' : 'hover:bg-muted/60',
      )}
    >
      {/* A line below the arrow of each request that this one is in the branch of. */}
      <span
        aria-hidden
        className="absolute inset-y-0 left-[21px]"
        style={{
          width: depth * INDENT,
          background: `repeating-linear-gradient(to right, var(--border) 0 1px, transparent 1px ${INDENT}px)`,
        }}
      />
      <span
        // The keyboard has the arrow keys for this, and screen readers know what is expanded.
        aria-hidden
        onClick={(e) => {
          e.stopPropagation()
          if (hasChildren) onToggle()
        }}
        className={cn(
          'relative grid size-4 shrink-0 place-items-center rounded text-subtle-foreground hover:bg-muted',
          !hasChildren && 'invisible',
        )}
      >
        <ChevronRight className={cn('size-3 transition-transform', open && 'rotate-90')} />
      </span>
      <span className={cn('size-1.5 shrink-0 rounded-full', STATUS_DOT[entryStatusGroup(entry)])} />
      <MethodLabel method={entry.method} className="w-12 shrink-0 text-2xs" />
      <span className="flex min-w-0 flex-1" title={entry.url}>
        <RequestName entry={entry} />
      </span>
      {hasChildren && (
        <span className="rounded bg-muted px-1.5 text-2xs text-muted-foreground tabular">
          {formatNumber(node.size)}
        </span>
      )}
      <span className="w-16 shrink-0 text-right font-mono text-subtle-foreground tabular">
        {formatDuration(entry.time)}
      </span>
    </div>
  )
}

interface InitiatorTreeProps {
  rows: readonly InitiatorRow[]
  collapsed: ReadonlySet<number>
  onToggle: (entryId: number) => void
}

export function InitiatorTree({ rows, collapsed, onToggle }: InitiatorTreeProps) {
  const selectedId = useAppStore((s) => s.selectedId)
  const selected = rows.findIndex(({ node }) => node.entry.id === selectedId)
  const treeRef = useRef<HTMLDivElement>(null)

  // Keeps the React Compiler from optimizing this component, which does little besides drawing rows.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => treeRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
    paddingStart: 4,
    paddingEnd: 4,
    getItemKey: (index) => rows[index]?.node.entry.id ?? index,
    // Screen readers are told that the selected row is the one the keyboard is on, so it has to be there.
    rangeExtractor: (range: Range) => {
      const indexes = defaultRangeExtractor(range)
      if (selected < 0 || indexes.includes(selected)) return indexes
      return [...indexes, selected].toSorted((a, b) => a - b)
    },
  })

  // Not when the rows change, or else collapsing a branch would scroll away from it.
  const reveal = useEffectEvent(() => {
    if (selected >= 0) virtualizer.scrollToIndex(selected, { align: 'auto' })
  })
  useEffect(() => reveal(), [selectedId])

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const row = rows[selected]
    const isParent = row !== undefined && row.node.children.length > 0
    const isOpen = isParent && !collapsed.has(row.node.entry.id)
    const page = Math.max(1, Math.floor((treeRef.current?.clientHeight ?? 0) / ROW_HEIGHT) - 1)
    const last = rows.length - 1

    let next: number | undefined
    switch (e.key) {
      case 'ArrowDown':
        next = selected + 1
        break
      case 'ArrowUp':
        next = selected - 1
        break
      case 'PageDown':
        next = selected + page
        break
      case 'PageUp':
        next = selected - page
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = last
        break
      case 'ArrowRight':
        if (isOpen) next = selected + 1
        else if (isParent) onToggle(row.node.entry.id)
        break
      case 'ArrowLeft':
        if (isOpen) onToggle(row.node.entry.id)
        else if (row && row.parent >= 0) next = row.parent
        break
      default:
        return
    }
    e.preventDefault()
    if (next !== undefined) {
      useAppStore.getState().select(rows[Math.min(last, Math.max(0, next))]!.node.entry.id)
    }
  }

  return (
    <div
      ref={treeRef}
      role="tree"
      tabIndex={0}
      aria-label="Request initiators"
      aria-activedescendant={selected < 0 ? undefined : itemId(selectedId!)}
      onKeyDown={onKeyDown}
      className="min-h-0 flex-1 overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((item) => {
          const row = rows[item.index]
          if (!row) return null
          const { id } = row.node.entry
          return (
            <TreeItem
              key={item.key}
              row={row}
              open={!collapsed.has(id)}
              selected={id === selectedId}
              onToggle={() => onToggle(id)}
              style={{ height: ROW_HEIGHT, transform: `translateY(${item.start}px)` }}
            />
          )
        })}
      </div>
    </div>
  )
}
