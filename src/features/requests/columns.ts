import type { SortColumn } from '@/har/filter'
import type { ColumnId, ColumnWidths } from '@/store/ui-slice'

export interface ColumnDefinition {
  id: ColumnId
  label: string
  /** What the label doesn't say. */
  hint?: string
  /** In px. The name gets at least this much, unless it was made narrower, and all that the others leave. */
  width: number
  /** What will do before a column has to go, when that is less. */
  tightWidth?: number
  /** The narrowest it can be dragged to. */
  minWidth: number
  sort: SortColumn
  align?: 'right'
}

export const COLUMNS: readonly ColumnDefinition[] = [
  { id: 'method', label: 'Method', sort: 'method', width: 72, minWidth: 48 },
  { id: 'url', label: 'Name', sort: 'url', width: 200, minWidth: 120 },
  { id: 'status', label: 'Status', sort: 'status', width: 72, minWidth: 48 },
  {
    id: 'error',
    label: 'Error',
    hint: 'Why it failed',
    sort: 'error',
    width: 168,
    tightWidth: 96,
    minWidth: 48,
  },
  { id: 'type', label: 'Type', sort: 'type', width: 60, minWidth: 44 },
  {
    id: 'initiator',
    label: 'Initiator',
    hint: 'What requested it',
    sort: 'initiator',
    width: 128,
    tightWidth: 80,
    minWidth: 48,
  },
  { id: 'protocol', label: 'Protocol', sort: 'protocol', width: 76, minWidth: 44 },
  {
    id: 'priority',
    label: 'Priority',
    hint: 'How urgent the browser found it',
    sort: 'priority',
    width: 76,
    minWidth: 44,
  },
  {
    id: 'cache',
    label: 'Cache',
    hint: 'Which cache had it, in the browser or on the way to the server',
    sort: 'cache',
    width: 100,
    tightWidth: 72,
    minWidth: 44,
  },
  { id: 'size', label: 'Size', sort: 'size', width: 80, minWidth: 52, align: 'right' },
  { id: 'time', label: 'Time', sort: 'time', width: 76, minWidth: 52, align: 'right' },
  { id: 'waterfall', label: 'Waterfall', sort: 'start', width: 140, minWidth: 80 },
]

const NAME = COLUMNS.find(({ id }) => id === 'url')!

export const ROW_HEIGHT = 32

/** The id of the element that shows a request. */
export const rowId = (entryId: number) => `request-${entryId}`

/** Checkbox and row number, which are always there. */
const LEADING = '36px 48px'
const LEADING_WIDTH = 84

/** How much of the table the waterfall takes until it is dragged. */
const WATERFALL_SHARE = 0.22

/**
 * What goes first when there isn't room for all, as in dev tools when their detail pane opens. The
 * columns that aren't there by default stay longer, because somebody asked for them.
 */
const DROP_ORDER: readonly ColumnId[] = [
  'waterfall',
  'type',
  'size',
  'method',
  'protocol',
  'initiator',
  'cache',
  'priority',
  'error',
  'time',
]

/** How much narrower than its minimum the name may get, on a phone, before the time goes too. */
const NAME_SLACK = 60

export interface ColumnLayout {
  columns: readonly ColumnDefinition[]
  /** How wide each of them is, in px. */
  widths: Readonly<Record<ColumnId, number>>
}

const sum = (columns: readonly ColumnDefinition[], widthOf: (column: ColumnDefinition) => number) =>
  columns.reduce((total, column) => total + widthOf(column), LEADING_WIDTH)

const lists = new Map<string, readonly ColumnDefinition[]>()

/** The same list for the same columns, so that rows aren't drawn again when only widths change. */
function listOf(shown: Record<ColumnId, boolean>): readonly ColumnDefinition[] {
  const columns = COLUMNS.filter((c) => shown[c.id])
  const key = columns.map((c) => c.id).join()
  if (!lists.has(key)) lists.set(key, columns)
  return lists.get(key)!
}

/**
 * Which of the chosen columns fit into `room` px, and how wide they are. When it gets tight, columns
 * first go back to what will do, those that somebody dragged last, and then the least important ones go.
 */
export function layoutColumns(
  chosen: Record<ColumnId, boolean>,
  dragged: ColumnWidths,
  room: number,
): ColumnLayout {
  const wanted = ({ id, width }: ColumnDefinition) =>
    dragged[id] ?? (id === 'waterfall' ? Math.max(width, Math.round(room * WATERFALL_SHARE)) : width)
  const needed = (column: ColumnDefinition) => Math.min(column.tightWidth ?? column.width, wanted(column))

  const shown = { ...chosen, url: true }
  let columns = listOf(shown)
  if (room > 0) {
    for (const id of DROP_ORDER) {
      if (sum(columns, needed) - (id === 'time' ? NAME_SLACK : 0) <= room) break
      shown[id] = false
      columns = listOf(shown)
    }
  }

  const widths = Object.fromEntries(COLUMNS.map((c) => [c.id, wanted(c)])) as Record<ColumnId, number>
  const others = columns.filter(({ id }) => id !== 'url')
  const left = () => others.reduce((rest, { id }) => rest - widths[id], room - LEADING_WIDTH)
  const squeeze = (group: readonly ColumnDefinition[]) => {
    const spare = group.reduce((total, column) => total + wanted(column) - needed(column), 0)
    const part = Math.min(1, (needed(NAME) - left()) / spare)
    if (spare === 0 || part <= 0) return
    for (const column of group)
      widths[column.id] = Math.floor(wanted(column) - part * (wanted(column) - needed(column)))
  }
  if (room > 0) {
    squeeze(others.filter(({ id }) => dragged[id] === undefined))
    squeeze(others.filter(({ id }) => dragged[id] !== undefined))
  }
  return { columns, widths: { ...widths, url: Math.max(0, left()) } }
}

/** The narrowest and widest that a column can be made, before the name gets too narrow. */
export function widthLimits({ widths }: ColumnLayout, column: ColumnDefinition): [min: number, max: number] {
  return [column.minWidth, widths[column.id] + Math.max(0, widths.url - NAME.minWidth)]
}

/** For the grid that the heading and every row are. A column can also be as wide as what is in it. */
export function gridTemplate(
  { columns, widths }: ColumnLayout,
  changed: Partial<Record<ColumnId, number | 'max-content'>> = {},
): string {
  const tracks = columns.map(({ id }) => {
    const width = changed[id] ?? widths[id]
    return id === 'url' ? 'minmax(0,1fr)' : typeof width === 'number' ? `${width}px` : width
  })
  return [LEADING, ...tracks].join(' ')
}

/**
 * What to remember after columns were changed. The others stay as wide as they are, or else some would
 * take or give room as soon as one is let go of. That goes for the name too, if it was made narrower
 * than it usually gets, but not if everything together is too wide for the table.
 */
export function keepWidths(
  { columns, widths }: ColumnLayout,
  dragged: ColumnWidths,
  changed: ColumnWidths,
): ColumnWidths {
  const shown = Object.fromEntries(columns.map(({ id }) => [id, widths[id]]))
  const url = columns.reduce((rest, { id }) => rest + widths[id] - (changed[id] ?? widths[id]), widths.url)
  const fits = url >= Math.min(widths.url, NAME.minWidth)
  return { ...dragged, ...shown, ...changed, url: fits ? url : NAME.width }
}
