import { CodeRuns } from '@/components/code-text'
import type { Source } from '@/har/source'
import { splitAtMatches } from '@/lib/code/find'
import type { TextRange } from '@/lib/diff'
import { formatNumber } from '@/lib/format'

/** Longer lines, such as minified code, aren't colored. */
const LONG_LINE = 5000
/** Longer parts of a line without a change in them are shortened to their start and end. */
const LONG_PART = 1000
const KEPT_PART = 300

function Shortened({ text }: { text: string }) {
  if (text.length <= LONG_PART) return text
  return (
    <>
      {text.slice(0, KEPT_PART)}
      <span className="mx-1 rounded-sm bg-muted px-1 font-sans text-2xs text-muted-foreground select-none">
        … {formatNumber(text.length - 2 * KEPT_PART)} more characters …
      </span>
      {text.slice(-KEPT_PART)}
    </>
  )
}

interface Marks {
  /** Parts of the text to point out. */
  marks?: readonly TextRange[]
  markClassName: string
}

const partsOf = (marks: readonly TextRange[], start: number, end: number) =>
  splitAtMatches(
    { starts: marks.map(([from]) => start + from), ends: marks.map(([, to]) => start + to) },
    start,
    end,
  )

export function MarkedText({ text, marks = [], markClassName }: Marks & { text: string }) {
  return partsOf(marks, 0, text.length).map(({ start, end, match }) => (
    <span key={start} className={match >= 0 ? markClassName : undefined}>
      <Shortened text={text.slice(start, end)} />
    </span>
  ))
}

interface CodeLineProps extends Marks {
  source: Source
  /** Counted from 0. */
  line: number
}

/** A line of a source in its colors. */
export function CodeLine({ source, line, marks = [], markClassName }: CodeLineProps) {
  const lineStart = source.lines[line]!
  const lineEnd = source.lines[line + 1]! - 1
  if (lineEnd - lineStart > LONG_LINE) {
    return (
      <MarkedText text={source.text.slice(lineStart, lineEnd)} marks={marks} markClassName={markClassName} />
    )
  }
  return partsOf(marks, lineStart, lineEnd).map(({ start, end, match }) => (
    <span key={start} className={match >= 0 ? markClassName : undefined}>
      <CodeRuns source={source} start={start} end={end}>
        {(text) => <Shortened text={text} />}
      </CodeRuns>
    </span>
  ))
}
