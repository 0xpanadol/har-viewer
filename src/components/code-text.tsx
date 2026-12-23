import type { ReactNode } from 'react'
import type { Source } from '@/har/source'
import { colorRuns } from '@/lib/code/scan'
import { splitAtMatches, type Matches } from '@/lib/code/find'
import { colorClass } from './syntax-colors'

interface CodeRunsProps {
  source: Source
  start: number
  end: number
  /** For showing a text in another way than as it is. */
  children?: (text: string) => ReactNode
}

/** Part of a source in its colors. */
export function CodeRuns({ source, start, end, children }: CodeRunsProps) {
  return colorRuns(source.colors, start, end).map((run) => {
    const text = source.text.slice(run.start, run.end)
    const className = colorClass(run.color)
    return (
      <span key={run.start} className={className}>
        {children ? children(text) : text}
      </span>
    )
  })
}

interface CodeTextProps extends Omit<CodeRunsProps, 'children'> {
  /** What to mark, wherever it is in the source. */
  matches: Matches
  /** The match to make stand out. */
  active?: number
}

/** Part of a source in its colors, with the matches in it marked. */
export function CodeText({ source, start, end, matches, active }: CodeTextProps) {
  if (!matches.starts.length) return <CodeRuns source={source} start={start} end={end} />
  return splitAtMatches(matches, start, end).map((part) => {
    const runs = <CodeRuns key={part.start} source={source} start={part.start} end={part.end} />
    if (part.match < 0) return runs
    return (
      <mark key={part.start} data-hl="" data-active={part.match === active || undefined}>
        {runs}
      </mark>
    )
  })
}
