import { diffItems, diffLines, diffWords, type Change, type TextRange, type WordDiff } from '@/lib/diff'
import type { DiffLayout } from '@/store/ui-slice'
import type { Token } from '../inspector/response/syntax'

/** Two texts as lines, and where they differ. */
export interface TextComparison {
  a: readonly string[]
  b: readonly string[]
  changes: readonly Change[]
  /** The part of a line that counts. */
  keyOf: (line: string) => string
}

const wholeLine = (line: string) => line
/** In JSON a line gets a comma when something is added after it, which is no change to the line itself. */
const withoutComma = (line: string) => (line.endsWith(',') ? line.slice(0, -1) : line)

export function compareLines(
  a: readonly string[],
  b: readonly string[],
  { json = false } = {},
): TextComparison {
  const keyOf = json ? withoutComma : wholeLine
  return { a, b, changes: diffLines(a, b, keyOf), keyOf }
}

export interface LineRow {
  type: 'line'
  /** Line numbers from 0; -1 when that text has nothing to show next to the other. */
  a: number
  b: number
  changed: boolean
  /** The text this row shows. When changes are stacked, a changed line of either text has its own row. */
  show: 'both' | 'a' | 'b'
}

/** Unchanged lines that are left out. */
export interface FoldRow {
  type: 'fold'
  a: number
  b: number
  count: number
}

export type DiffRow = LineRow | FoldRow

/** Unchanged lines that stay visible around a change. */
const CONTEXT = 3
/** Fewer lines than this take no more room than the row that would replace them. */
const MIN_FOLD = 3

/** The part of a line that tells what it is about, such as `"price":` or `color:`. */
const labelOf = (line: string) => /^\s*[^:=]{1,80}[:=]/.exec(line)?.[0] ?? line

/** Puts the lines of a change next to each other: the ones about the same thing, then the rest in order. */
function* pairLines({ a, b }: TextComparison, change: Change): Generator<[a: number, b: number]> {
  const { aStart, aEnd, bStart, bEnd } = change
  const labelled = diffItems(a.slice(aStart, aEnd).map(labelOf), b.slice(bStart, bEnd).map(labelOf))
  let i = aStart
  let j = bStart
  for (const rest of [...labelled, null]) {
    while (i < (rest ? aStart + rest.aStart : aEnd)) yield [i++, j++]
    if (!rest) return
    while (i < aStart + rest.aEnd || j < bStart + rest.bEnd) {
      yield [i < aStart + rest.aEnd ? i++ : -1, j < bStart + rest.bEnd ? j++ : -1]
    }
  }
}

interface RowOptions {
  layout: DiffLayout
  /** First lines, in the first text, of the folds to leave open, or everything. */
  open: ReadonlySet<number> | 'all'
}

/** What to draw, and the row at which each change starts. */
export function buildRows(
  comparison: TextComparison,
  { layout, open }: RowOptions,
): { rows: DiffRow[]; starts: number[] } {
  const { a, b, changes } = comparison
  const rows: DiffRow[] = []
  const starts: number[] = []

  const addUnchanged = (from: number, to: number, offset: number) => {
    for (let i = from; i < to; i++) {
      rows.push({ type: 'line', a: i, b: i + offset, changed: false, show: 'both' })
    }
  }
  const addGap = (from: number, to: number, offset: number) => {
    const first = from === 0 ? from : Math.min(to, from + CONTEXT)
    const last = to === a.length ? to : Math.max(first, to - CONTEXT)
    if (open === 'all' || open.has(first) || last - first < MIN_FOLD) return addUnchanged(from, to, offset)
    addUnchanged(from, first, offset)
    rows.push({ type: 'fold', a: first, b: first + offset, count: last - first })
    addUnchanged(last, to, offset)
  }

  let aAt = 0
  let bAt = 0
  for (const change of changes) {
    addGap(aAt, change.aStart, bAt - aAt)
    starts.push(rows.length)
    const pairs = [...pairLines(comparison, change)]
    if (layout === 'split') {
      for (const [i, j] of pairs) rows.push({ type: 'line', a: i, b: j, changed: true, show: 'both' })
    } else {
      for (const [i, j] of pairs)
        if (i >= 0) rows.push({ type: 'line', a: i, b: j, changed: true, show: 'a' })
      for (const [i, j] of pairs)
        if (j >= 0) rows.push({ type: 'line', a: i, b: j, changed: true, show: 'b' })
    }
    aAt = change.aEnd
    bAt = change.bEnd
  }
  addGap(aAt, a.length, b.length - a.length)
  return { rows, starts }
}

/** Lines that share less than this are different lines, not two versions of one. */
const MIN_SIMILARITY = 0.3

/** The words that differ between the two lines of a row, if they are versions of the same line. */
export function changedWords({ a, b, keyOf }: TextComparison, row: LineRow): WordDiff | null {
  if (!row.changed || row.a < 0 || row.b < 0) return null
  const before = keyOf(a[row.a]!)
  const after = keyOf(b[row.b]!)
  const words = diffWords(before, after)
  const label = labelOf(before)
  const sameLabel = label !== before && label === labelOf(after)
  return sameLabel || words.similarity >= MIN_SIMILARITY ? words : null
}

export interface MarkedToken extends Token {
  marked: boolean
}

/** Cuts tokens where marked ranges of the line start and end. */
export function markTokens(tokens: readonly Token[], ranges: readonly TextRange[] = []): MarkedToken[] {
  const result: MarkedToken[] = []
  let at = 0
  let next = 0
  for (const { text, className } of tokens) {
    const start = at
    const end = start + text.length
    while (at < end) {
      while (next < ranges.length && ranges[next]![1] <= at) next++
      const [from, to] = ranges[next] ?? [end, end]
      const marked = from <= at
      const stop = Math.min(end, marked ? to : from)
      result.push({ text: text.slice(at - start, stop - start), className, marked })
      at = stop
    }
  }
  return result
}
