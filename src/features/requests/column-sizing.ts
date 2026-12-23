import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { useAppStore } from '@/store'
import type { ColumnWidths } from '@/store/ui-slice'
import {
  COLUMNS,
  gridTemplate,
  keepWidths,
  widthLimits,
  type ColumnDefinition,
  type ColumnLayout,
} from './columns'

export const TABLE_ID = 'requests-table'

/** The table says how wide its columns are, and its rows follow, without being drawn again. */
const TEMPLATE = '--columns'

export const tableStyle = (layout: ColumnLayout) => ({ [TEMPLATE]: gridTemplate(layout) }) as CSSProperties

const store = () => useAppStore.getState()
const setTemplate = (template: string) =>
  document.getElementById(TABLE_ID)?.style.setProperty(TEMPLATE, template)

function clampWidth(layout: ColumnLayout, column: ColumnDefinition, width: number): number {
  const [min, max] = widthLimits(layout, column)
  return Math.round(Math.min(max, Math.max(min, width)))
}

function saveWidths(layout: ColumnLayout, widths: ColumnWidths): void {
  store().setColumnWidths(keepWidths(layout, store().columnWidths, widths))
}

export function resizeColumn(layout: ColumnLayout, column: ColumnDefinition, by: number): void {
  const width = layout.widths[column.id] + by
  saveWidths(layout, { [column.id]: clampWidth(layout, column, width) })
}

/** Whether there is something in it that has a width. The name takes the rest, and bars any width. */
export const hasContentWidth = ({ id }: ColumnDefinition) => id !== 'url' && id !== 'waterfall'

/** Makes columns as wide as their heading and the rows on screen need. */
export function fitToContent(layout: ColumnLayout, columns: readonly ColumnDefinition[]): void {
  const table = document.getElementById(TABLE_ID)
  if (!table) return
  const measured = columns.filter(hasContentWidth)
  setTemplate(
    gridTemplate(layout, Object.fromEntries(measured.map((column) => [column.id, 'max-content'] as const))),
  )
  const widths = measured.map((column) => {
    const cells = [...table.querySelectorAll(`[data-column="${column.id}"]`)]
    const widest = Math.max(...cells.map((cell) => cell.getBoundingClientRect().width))
    return [column.id, clampWidth(layout, column, Math.ceil(widest))] as const
  })
  setTemplate(gridTemplate(layout))
  saveWidths(layout, Object.fromEntries(widths))
}

/** Back to the usual width of a column. */
export function resetWidth({ id }: ColumnDefinition): void {
  const { [id]: _width, ...others } = store().columnWidths
  store().setColumnWidths(others)
}

const NAME_INDEX = COLUMNS.findIndex((column) => column.id === 'url')

/** The edge that a column is dragged by is the one next to the name, which gives or takes the room. */
export const isBeforeName = (column: ColumnDefinition) => COLUMNS.indexOf(column) < NAME_INDEX

/** Follows the pointer until it is let go. Escape puts the column back. */
export function dragColumn(
  { currentTarget: handle, pointerId, clientX: from, button }: ReactPointerEvent<HTMLElement>,
  layout: ColumnLayout,
  column: ColumnDefinition,
): void {
  if (button !== 0) return
  const before = layout.widths[column.id]
  const direction = isBeforeName(column) ? 1 : -1
  let width = before

  const listeners = new AbortController()
  const { signal } = listeners
  const stop = (keep: boolean) => {
    listeners.abort()
    if (keep && width !== before) saveWidths(layout, { [column.id]: width })
    else setTemplate(gridTemplate(layout))
  }

  handle.setPointerCapture(pointerId)
  const move = ({ clientX }: PointerEvent) => {
    width = clampWidth(layout, column, before + direction * (clientX - from))
    setTemplate(gridTemplate(layout, { [column.id]: width }))
  }
  handle.addEventListener('pointermove', move, { signal })
  handle.addEventListener('pointerup', () => stop(true), { signal })
  handle.addEventListener('pointercancel', () => stop(false), { signal })
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape') return
      // Not to close the inspector as well.
      e.preventDefault()
      e.stopImmediatePropagation()
      stop(false)
    },
    { signal, capture: true },
  )
}
