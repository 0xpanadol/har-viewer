import type { Language } from '@/har/body'
import { cn } from '@/lib/cn'
import type { TextRange } from '@/lib/diff'
import { formatNumber } from '@/lib/format'
import { tokenizeLine } from '../inspector/response/syntax'
import { markTokens } from './diff-rows'

/** Longer lines, such as minified code, aren't colored, and only show what is around a change. */
const LONG_LINE = 5000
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

interface CodeLineProps {
  text: string
  language: Language
  /** Parts of the line to point out. */
  marks?: readonly TextRange[]
  markClassName?: string
}

export function CodeLine({ text, language, marks, markClassName }: CodeLineProps) {
  const tokens = text.length > LONG_LINE ? [{ text }] : tokenizeLine(text, language)
  return markTokens(tokens, marks).map((token, i) => (
    <span key={i} className={cn(token.className, token.marked && markClassName)}>
      <Shortened text={token.text} />
    </span>
  ))
}
