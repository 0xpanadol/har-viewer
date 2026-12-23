import { linesOf, type Lines } from '@/lib/code/blocks'
import { scanCode, type Colors, type Language } from '@/lib/code/scan'
import type { Folds } from '@/lib/code/folds'
import { formatGraphQl } from '@/lib/code/graphql'
import { formatLooseJson } from '@/lib/code/json'
import { formatMarkup } from '@/lib/code/markup'
import { formatScript } from '@/lib/code/script'
import { formatStyle } from '@/lib/code/style'
import { formatJson, formatJsonForReading, parseJson, sortKeys, type JsonNode } from './json'

/** Longer text is cut off here, before it takes up more memory than a tab can have. */
export const SOURCE_LIMIT = 20_000_000

/**
 * How to lay out a text: as it is, or spread out. For comparing, text inside JSON that has several
 * lines is shown as such, with the keys in alphabetical order if they are to be `sorted`.
 */
export type SourceLayout = 'original' | 'formatted' | 'comparable' | 'sorted'

export interface SourceRequest {
  text: string
  language: Language
  layout: SourceLayout
}

/** A text that is ready to be drawn. */
export interface Source extends Lines {
  language: Language
  colors: Colors
  folds: Folds
  /** False when it is as it was sent, also because it can't be laid out. */
  formatted: boolean
  /** Whether the text was too long to have all of it. */
  cut: boolean
}

/** Lines of code that people write are much shorter, on average. */
const MINIFIED_LINE = 110

/** Whether code has hardly any line breaks. */
export function isMinified(text: string): boolean {
  let left = Math.floor(text.length / MINIFIED_LINE)
  for (let at = text.indexOf('\n'); at >= 0 && left > 0; at = text.indexOf('\n', at + 1)) left--
  return left > 0
}

/** Whether a text is easier to read when it is laid out anew. JSON always is, or it does no harm. */
export function needsFormatting(text: string, language: Language): boolean {
  return language === 'json' || (language !== 'text' && isMinified(text))
}

function layOutJson(text: string, layout: SourceLayout): string {
  const node = parseJson(text)
  if (!node) return formatLooseJson(text)
  if (layout === 'formatted') return formatJson(node)
  const ordered: JsonNode = layout === 'sorted' ? sortKeys(node) : node
  return formatJsonForReading(ordered)
}

function layOut({ text, language, layout }: SourceRequest): string | undefined {
  if (layout === 'original' || language === 'text') return undefined
  try {
    if (language === 'json') return layOutJson(text, layout)
    if (language === 'js') return formatScript(text)
    if (language === 'css') return formatStyle(text)
    if (language === 'graphql') return formatGraphQl(text)
    return formatMarkup(text, language)
  } catch (error) {
    // Thousands of brackets in each other are too much for the call stack, or to indent. And what isn't
    // valid can't always be laid out.
    if (error instanceof RangeError || error instanceof SyntaxError) return undefined
    throw error
  }
}

export function prepareSource(request: SourceRequest): Source {
  const { language } = request
  const original = request.text.slice(0, SOURCE_LIMIT)
  const formatted = layOut({ ...request, text: original })
  const text = formatted ?? original.replace(/\r\n?/g, '\n')
  const lines = linesOf(text)
  return {
    ...lines,
    language,
    ...scanCode(lines, language),
    formatted: formatted !== undefined,
    cut: request.text.length > SOURCE_LIMIT,
  }
}
