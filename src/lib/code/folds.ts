import type { Lines } from './blocks'

/** What can be folded: for each line, what comes below it and belongs to what it starts. */
export interface Folds {
  /** The last of the lines to hide, or 0 when there are none. Empty when that goes for all lines. */
  ends: Uint32Array<ArrayBuffer>
  /** Whether that last line closes what is folded, as `}` does, and has nothing before it. */
  closed: Uint8Array<ArrayBuffer>
}

export const NO_FOLDS: Folds = { ends: new Uint32Array(), closed: new Uint8Array() }

/** The lines that others are hidden below, each with the last one of those. */
export type Folded = ReadonlyMap<number, number>

export const NOTHING_FOLDED: Folded = new Map()

const LINE_BREAK = 10
const SPACE = 32
const TAB = 9

/** Where the text of a line starts, after the white space in front of it. */
export function textStart({ text, lines }: Pick<Lines, 'text' | 'lines'>, line: number): number {
  let at = lines[line]!
  while (text.charCodeAt(at) === SPACE || text.charCodeAt(at) === TAB) at++
  return at
}

interface Opened {
  name: string
  line: number
  toEnd: boolean
}

/**
 * Finds out what can be folded in a text while something else goes through it, from start to end, and
 * tells what is opened and closed where. Brackets may be missing, on either side.
 */
export class FoldFinder {
  private readonly source: Pick<Lines, 'text' | 'lines'>
  private readonly ends: Uint32Array<ArrayBuffer>
  private readonly closed: Uint8Array<ArrayBuffer>
  private readonly opened: Opened[] = []
  /** How many of each are open, so that there is no need to look for one that isn't. */
  private readonly counts = new Map<string, number>()
  private line = 0

  constructor(source: Pick<Lines, 'text' | 'lines'>) {
    this.source = source
    this.ends = new Uint32Array(source.lines.length - 1)
    this.closed = new Uint8Array(source.lines.length - 1)
  }

  /** `toEnd` is whether it goes on up to the end of the text when it is never closed. */
  open(name: string, at: number, toEnd = false): void {
    this.opened.push({ name, line: this.lineAt(at), toEnd })
    this.counts.set(name, (this.counts.get(name) ?? 0) + 1)
  }

  /** Also closes what was opened after it. */
  close(name: string, at: number): void {
    if (!this.counts.get(name)) return
    const line = this.lineAt(at)
    for (;;) {
      const last = this.opened.pop()!
      this.counts.set(last.name, this.counts.get(last.name)! - 1)
      if (last.name !== name) continue
      if (line > last.line) this.add(last.line, line, textStart(this.source, line) === at)
      return
    }
  }

  finish(): Folds {
    let lastText = this.ends.length - 1
    while (lastText > 0 && this.isEmpty(lastText)) lastText--
    for (const { line, toEnd } of this.opened.reverse()) if (toEnd) this.add(line, lastText + 1, false)

    for (let line = this.ends.length - 1; line >= 0; line--) {
      const end = this.ends[line]!
      // As with `} else {`, which stays, since it is what the next lines are folded below.
      if (this.closed[line] && this.ends[end]) this.stopBefore(line, end)
    }
    return this.ends.some(Boolean) ? { ends: this.ends, closed: this.closed } : NO_FOLDS
  }

  private lineAt(at: number): number {
    const { lines } = this.source
    while (lines[this.line + 1]! <= at) this.line++
    return this.line
  }

  /** Of all that starts in a line, what is closed first can be folded, so what was opened last. */
  private add(line: number, end: number, closed: boolean): void {
    if (this.ends[line]) return
    if (!closed || end === line + 1) return this.stopBefore(line, end)
    this.ends[line] = end
    this.closed[line] = 1
  }

  private stopBefore(line: number, end: number): void {
    let last = end - 1
    while (last > line && this.isEmpty(last)) last--
    this.ends[line] = last > line ? last : 0
    this.closed[line] = 0
  }

  private isEmpty(line: number): boolean {
    const at = textStart(this.source, line)
    return at === this.source.text.length || this.source.text.charCodeAt(at) === LINE_BREAK
  }
}

/** Everything that can be folded, except for what all of the text is in. */
export function foldAll({ ends }: Folds): Folded {
  const folded = new Map<number, number>()
  const outer: number[] = []
  let outerEnd = -1
  for (let line = 0; line < ends.length; line++) {
    const end = ends[line]!
    if (!end) continue
    folded.set(line, end)
    if (line <= outerEnd) continue
    outer.push(line)
    outerEnd = end
  }
  if (outer.length === 1) folded.delete(outer[0]!)
  return folded
}

/** The folds that a line is hidden in. */
export const foldsAround = (folded: Folded, line: number): number[] =>
  Array.from(folded).flatMap(([from, to]) => (from < line && line <= to ? from : []))
