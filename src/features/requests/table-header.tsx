import { ArrowDown, ArrowUp } from 'lucide-react'
import { useState, type KeyboardEvent, type RefObject } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from '@/components/ui/context-menu'
import { ContextMenuNodes } from '@/components/ui/menu-nodes'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/store'
import { buildHeaderMenu } from './column-menu'
import {
  dragColumn,
  fitToContent,
  hasContentWidth,
  isBeforeName,
  resetWidth,
  resizeColumn,
} from './column-sizing'
import type { ColumnDefinition, ColumnLayout } from './columns'

/** How far an arrow key moves the edge of a column, in px. */
const KEY_STEP = 8

interface ColumnProps {
  column: ColumnDefinition
  layout: ColumnLayout
}

/** The edge to drag a column by. The keyboard has Shift with the arrow keys on the heading instead. */
function ResizeHandle({ column, layout }: ColumnProps) {
  return (
    <div
      aria-hidden
      data-resize={column.id}
      onPointerDown={(e) => dragColumn(e, layout, column)}
      onDoubleClick={() => (hasContentWidth(column) ? fitToContent(layout, [column]) : resetWidth(column))}
      className={cn(
        'absolute inset-y-0 z-10 w-2.5 cursor-col-resize touch-none pointer-coarse:w-5',
        'after:absolute after:inset-y-2 after:left-1/2 after:w-px after:-translate-x-1/2',
        'group-hover/header:after:bg-border-strong hover:after:inset-y-0 hover:after:w-0.5 hover:after:bg-primary/60 active:after:inset-y-0 active:after:w-0.5 active:after:bg-primary pointer-coarse:after:bg-border-strong',
        isBeforeName(column) ? 'right-0 translate-x-1/2' : 'left-0 -translate-x-1/2',
      )}
    />
  )
}

function ColumnHeading({ column, layout }: ColumnProps) {
  const sort = useAppStore((s) => s.sort)
  const cycleSort = useAppStore((s) => s.cycleSort)
  const active = sort.column === column.sort
  const Arrow = sort.direction === 'asc' ? ArrowUp : ArrowDown
  const resizable = column.id !== 'url'

  const onKeyDown = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -KEY_STEP, ArrowRight: KEY_STEP }[e.key]
    if (!by || !e.shiftKey || !resizable) return
    e.preventDefault()
    resizeColumn(layout, column, by)
  }

  return (
    <div
      role="columnheader"
      data-column={column.id}
      aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={cn(
        'relative flex h-full min-w-0 items-center px-2',
        column.align === 'right' && 'justify-end',
      )}
    >
      <button
        type="button"
        onClick={() => cycleSort(column.sort)}
        onKeyDown={onKeyDown}
        title={column.hint}
        aria-keyshortcuts={resizable ? 'Shift+ArrowLeft Shift+ArrowRight' : undefined}
        className={cn(
          '-mx-1 flex h-6 min-w-0 items-center gap-1 rounded px-1 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40',
          column.align === 'right' && 'flex-row-reverse',
          active && 'text-foreground',
        )}
      >
        <span className="truncate">{column.label}</span>
        {active && <Arrow className="size-3 shrink-0" />}
      </button>
      {resizable && <ResizeHandle column={column} layout={layout} />}
    </div>
  )
}

/** Only drawn while the menu is open. */
function HeaderMenuItems({ layout, column }: { layout: ColumnLayout; column: ColumnDefinition | undefined }) {
  const state = useAppStore()
  return <ContextMenuNodes nodes={buildHeaderMenu(state, layout, column)} />
}

interface TableHeaderProps {
  layout: ColumnLayout
  headerRef: RefObject<HTMLDivElement | null>
  allChecked: boolean
  someChecked: boolean
  onToggleAll: () => void
}

export function TableHeader({ layout, headerRef, allChecked, someChecked, onToggleAll }: TableHeaderProps) {
  const [menuColumn, setMenuColumn] = useState<ColumnDefinition>()

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          ref={headerRef}
          role="row"
          onContextMenu={(e) => {
            const id = (e.target as Element).closest<HTMLElement>('[data-column]')?.dataset.column
            setMenuColumn(layout.columns.find((column) => column.id === id))
          }}
          className="group/header grid h-8 shrink-0 [scrollbar-gutter:stable] grid-cols-(--columns) items-center overflow-hidden border-b bg-panel text-xs font-medium text-muted-foreground select-none"
        >
          <div role="columnheader" className="flex justify-center">
            <Checkbox
              checked={allChecked ? true : someChecked ? 'indeterminate' : false}
              onCheckedChange={onToggleAll}
              aria-label="Select all visible requests"
            />
          </div>
          <div role="columnheader" className="pr-3 text-right">
            #
          </div>
          {layout.columns.map((column) => (
            <ColumnHeading key={column.id} column={column} layout={layout} />
          ))}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-60">
        <HeaderMenuItems layout={layout} column={menuColumn} />
      </ContextMenuContent>
    </ContextMenu>
  )
}
