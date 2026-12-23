import type { ComponentProps } from 'react'
import type { Source } from '@/har/source'
import { useSource } from '@/hooks/use-source'
import { cn } from '@/lib/cn'
import type { Language } from '@/lib/code/scan'
import { findMatches, NO_MATCHES } from '@/lib/code/find'
import { formatBytes } from '@/lib/format'
import { CodeText } from './code-text'
import { CopyButton } from './copy-button'
import { MIN_QUERY, useFindQuery } from './find-query'
import { Highlight } from './highlight'

const MAX_CHARS = 500_000
/** Every color takes an element of its own. More than this would slow down the page. */
const MAX_COLORED = 100_000

/** A source from start to end, for one that isn't long, with what the user looks for marked. */
export function Code({ source }: { source: Source }) {
  const { text, formatted } = source
  const query = useFindQuery()
  if (text.length > MAX_COLORED) {
    return (
      <>
        <Highlight text={text.slice(0, MAX_CHARS)} />
        {text.length > MAX_CHARS && (
          <span className="text-subtle-foreground">{`\n\n… truncated — ${formatBytes(text.length)} total`}</span>
        )}
      </>
    )
  }
  const matches = query.length >= MIN_QUERY ? findMatches(text, query, { loose: formatted }) : NO_MATCHES
  return <CodeText source={source} start={0} end={text.length} matches={matches} />
}

/** What code is in when it may not fit. The keyboard can scroll it as well. */
export function CodeScroller({ className, ...props }: ComponentProps<'pre'>) {
  return (
    <pre
      tabIndex={0}
      data-scroller=""
      className={cn(
        'overflow-auto font-mono text-xs wrap-anywhere whitespace-pre-wrap [tab-size:4]',
        className,
      )}
      {...props}
    />
  )
}

interface CodeBlockProps {
  content: string
  language: Language
  className?: string
}

/** Code laid out so that it is easy to read, in a box of its own. */
export function CodeBlock({ content, language, className }: CodeBlockProps) {
  const { source } = useSource({ text: content, language, layout: 'formatted' })
  return (
    <div className={cn('group/code relative mx-3 rounded-md border bg-muted/40', className)}>
      <CodeScroller className="max-h-[480px] rounded-md p-3 leading-relaxed">
        {source ? <Code source={source} /> : <span className="text-subtle-foreground">Formatting…</span>}
      </CodeScroller>
      <CopyButton
        value={source?.formatted ? source.text : content}
        className="absolute top-1.5 right-1.5 bg-popover opacity-0 shadow-sm group-hover/code:opacity-100 focus-visible:opacity-100"
      />
    </div>
  )
}
