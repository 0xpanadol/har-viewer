import { ArrowDownNarrowWide, ArrowUpNarrowWide, EyeOff, MoveHorizontal, RotateCcw } from 'lucide-react'
import type { MenuNode } from '@/components/ui/menu-nodes'
import { useAppStore, type AppState } from '@/store'
import { fitToContent, hasContentWidth } from './column-sizing'
import { COLUMNS, type ColumnDefinition, type ColumnLayout } from './columns'

const store = useAppStore.getState

/** Which columns there are, and how wide. The name always stays, so it isn't listed. */
export function buildColumnsMenu(state: AppState, layout: ColumnLayout): MenuNode[] {
  return [
    { kind: 'label', id: 'columns', label: 'Columns' },
    ...COLUMNS.filter(({ id }) => id !== 'url').map(({ id, label }): MenuNode => {
      const checked = state.columns[id]
      return {
        kind: 'checkbox',
        id,
        label,
        checked,
        detail: checked && !layout.columns.some((column) => column.id === id) ? 'No room' : undefined,
        onChange: () => store().toggleColumn(id),
      }
    }),
    { kind: 'separator', id: 'widths' },
    {
      kind: 'item',
      id: 'fit',
      label: 'Fit columns to content',
      icon: MoveHorizontal,
      onSelect: () => fitToContent(layout, layout.columns),
    },
    {
      kind: 'item',
      id: 'reset',
      label: 'Reset column widths',
      icon: RotateCcw,
      disabled: Object.keys(state.columnWidths).length === 0,
      onSelect: () => store().setColumnWidths({}),
    },
  ]
}

/** The same below what can be done with the column whose heading was clicked. */
export function buildHeaderMenu(
  state: AppState,
  layout: ColumnLayout,
  column?: ColumnDefinition,
): MenuNode[] {
  const common = buildColumnsMenu(state, layout)
  if (!column) return common
  const { id, label } = column
  const sort = (direction: 'asc' | 'desc') => () => store().setSort({ column: column.sort, direction })
  return [
    { kind: 'item', id: 'asc', label: 'Sort ascending', icon: ArrowUpNarrowWide, onSelect: sort('asc') },
    { kind: 'item', id: 'desc', label: 'Sort descending', icon: ArrowDownNarrowWide, onSelect: sort('desc') },
    { kind: 'separator', id: 'sorting' },
    ...(hasContentWidth(column)
      ? [
          {
            kind: 'item',
            id: 'fit-this',
            label: `Fit “${label}” to content`,
            icon: MoveHorizontal,
            onSelect: () => fitToContent(layout, [column]),
          } satisfies MenuNode,
        ]
      : []),
    ...(id === 'url'
      ? []
      : [
          {
            kind: 'item',
            id: 'hide',
            label: `Hide “${label}”`,
            icon: EyeOff,
            onSelect: () => store().toggleColumn(id),
          } satisfies MenuNode,
          { kind: 'separator', id: 'this' } satisfies MenuNode,
        ]),
    ...common,
  ]
}
