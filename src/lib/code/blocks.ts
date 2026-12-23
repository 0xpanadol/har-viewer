import { lastUpTo } from '../search-sorted'
import { NOTHING_FOLDED, type Folded } from './folds'
import { unevenParts, type Ruler } from './rows'

/** A text, and where each line of it starts, as well as the one that would come after the last. */
export interface Lines {
  text: string
  lines: Uint32Array<ArrayBuffer>
  /** See `unevenParts`. */
  uneven: Uint8Array<ArrayBuffer>
}

/** A text cut into rows, and these into blocks, so that only the ones in view have to be drawn. */
export interface Layout {
  ruler: Ruler
  /** The width of a row. */
  columns: number
  /** Lines that are folded away take no rows. */
  folded: Folded
  /** Where each block starts, and where the last one ends. */
  starts: number[]
  /** How many rows are above each block, and how many there are in all. */
  rows: number[]
  /** How many columns the widest row takes up. */
  widest: number
}

export interface Row {
  start: number
  end: number
  /** In columns, on top of the white space that the text has. */
  indent: number
}

/** A line, or the part of one that is in a block. */
export interface Piece {
  /** Counted from 0. */
  line: number
  rows: Row[]
}

const BLOCK_ROWS = 40
const BLOCK_LENGTH = 8000

function lineStarts(text: string): Uint32Array<ArrayBuffer> {
  let count = 1
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) count++
  const starts = new Uint32Array(count + 1)
  for (let line = 1; line < count; line++) starts[line] = text.indexOf('\n', starts[line - 1]) + 1
  starts[count] = text.length + 1
  return starts
}

export const linesOf = (text: string): Lines => ({
  text,
  lines: lineStarts(text),
  uneven: unevenParts(text),
})

/** Goes through the rows of a line, from the place where one starts up to another. */
function walkRows(
  { lines }: Lines,
  { ruler, columns }: Layout,
  line: number,
  from: number,
  to: number,
  visit: (start: number, end: number, indent: number) => void,
): void {
  const lineStart = lines[line]!
  const lineEnd = lines[line + 1]! - 1
  let start = from
  let indent = start > lineStart ? ruler.indentBelow(lineStart, columns) : 0
  do {
    const end = ruler.rowEnd(start, lineEnd, columns - indent)
    visit(start, end, indent)
    if (start === lineStart && end < lineEnd) indent = ruler.indentBelow(lineStart, columns)
    start = end
  } while (start < Math.min(to, lineEnd))
}

/** The line below another, not counting the ones that are folded away. */
const nextLine = (folded: Folded, line: number) => (folded.get(line) ?? line) + 1

interface LayoutOptions {
  /** Lines that would start below the last of these are left out. */
  maxRows?: number
  folded?: Folded
}

/** Cuts a text into blocks. */
export function layoutBlocks(
  source: Lines,
  ruler: Ruler,
  columns: number,
  { maxRows = Infinity, folded = NOTHING_FOLDED }: LayoutOptions = {},
): Layout {
  const layout: Layout = { ruler, columns, folded, starts: [0], rows: [0], widest: 0 }
  let blockStart = 0
  let rows = 0
  let allRows = 0

  const close = (end: number) => {
    if (!rows) return
    allRows += rows
    layout.starts.push(end)
    layout.rows.push(allRows)
    blockStart = end
    rows = 0
  }
  const add = (start: number, end: number, indent: number) => {
    if (rows === BLOCK_ROWS || end - blockStart > BLOCK_LENGTH) close(start)
    rows++
    layout.widest = Math.max(layout.widest, indent + ruler.used())
  }

  let line = 0
  for (; line < source.lines.length - 1 && allRows + rows < maxRows; line = nextLine(folded, line))
    walkRows(source, layout, line, source.lines[line]!, Infinity, add)
  close(source.lines[line]!)
  return layout
}

/** What is in a block, line by line. */
export function piecesOf(layout: Layout, source: Lines, block: number): Piece[] {
  const pieces: Piece[] = []
  const end = layout.starts[block + 1]!
  let start = layout.starts[block]!
  for (let line = lastUpTo(source.lines, start); start < end; line = nextLine(layout.folded, line)) {
    const rows: Row[] = []
    walkRows(source, layout, line, start, end, (from, to, indent) =>
      rows.push({ start: from, end: to, indent }),
    )
    pieces.push({ line, rows })
    start = source.lines[nextLine(layout.folded, line)]!
  }
  return pieces
}

export const rowsOf = (layout: Layout, source: Lines, block: number): Row[] =>
  piecesOf(layout, source, block).flatMap((piece) => piece.rows)

/** The block that has a place in the text. The last one for what is left out. */
export const blockAt = ({ starts }: Layout, offset: number) =>
  Math.min(lastUpTo(starts, offset), starts.length - 2)

/** How many rows below the start of its block a place in the text is. */
export const rowInBlock = (layout: Layout, source: Lines, offset: number) =>
  rowsOf(layout, source, blockAt(layout, offset)).findLastIndex((row) => row.start <= offset)
