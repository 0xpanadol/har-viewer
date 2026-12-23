import { lastUpTo } from '../search-sorted'
import type { Lines } from './blocks'
import { FoldFinder, NO_FOLDS, type Folds } from './folds'
import { readGraphQl, type TokenKind } from './graphql-lexer'
import { readMarkup, VOID, type Dialect } from './markup-reader'
import { Kind, lexScript, Role } from './script-lexer'
import { readStyles } from './style-reader'

export type Language = 'json' | 'html' | 'xml' | 'css' | 'js' | 'graphql' | 'text'

/** What parts of a text are, as far as their color goes. */
export const Color = {
  plain: 0,
  key: 1,
  string: 2,
  number: 3,
  literal: 4,
  tag: 5,
  attr: 6,
  comment: 7,
  punct: 8,
} as const

/** The color of a text from each of these places on, up to the next one. */
export interface Colors {
  starts: Uint32Array<ArrayBuffer>
  colors: Uint8Array<ArrayBuffer>
}

class Painter {
  private readonly starts: number[] = []
  private readonly colors: number[] = []
  private end = 0

  /** Has to be called from start to end. What is skipped is plain. */
  paint(color: number, start: number, end: number): void {
    if (end <= start) return
    if (start > this.end) this.add(Color.plain, this.end)
    this.add(color, start)
    this.end = end
  }

  private add(color: number, start: number): void {
    if (this.colors.at(-1) === color) return
    this.starts.push(start)
    this.colors.push(color)
  }

  finish(length: number): Colors {
    if (length > this.end || !this.starts.length) this.add(Color.plain, this.end)
    return { starts: Uint32Array.from(this.starts), colors: Uint8Array.from(this.colors) }
  }
}

/** What goes through a text tells these about it. */
interface Scan {
  text: string
  painter: Painter
  finder: FoldFinder
}

type Range = [from: number, to: number]

const BRACKETS: Record<string, string> = { '(': ')', '[': ']', '{': '}' }

/** Brackets go by the one that closes them. */
function findBracket({ text, finder }: Scan, at: number): void {
  const bracket = text[at]!
  const closing = BRACKETS[bracket]
  if (closing) finder.open(closing, at, true)
  else if (bracket === ')' || bracket === ']' || bracket === '}') finder.close(bracket, at)
}

/** Something that has nothing else in it. The end is where what closes it starts. */
function findPiece({ finder }: Scan, start: number, end: number): void {
  finder.open('', start)
  finder.close('', Math.max(start, end))
}

const JSON_TOKEN =
  /("(?:[^"\\]|\\[^])*(?:"|$))(\s*:)?|-?\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b|\b(true|false|null)\b|[{}[\],:]+/gi

function scanJson(scan: Scan, [from, to]: Range): void {
  const { text, painter } = scan
  for (const match of text.slice(from, to).matchAll(JSON_TOKEN)) {
    const [token, string, colon, literal] = match
    const start = from + match.index
    const end = start + token.length
    if (string !== undefined) {
      painter.paint(colon ? Color.key : Color.string, start, start + string.length)
      painter.paint(Color.punct, start + string.length, end)
    } else if (literal) {
      painter.paint(Color.literal, start, end)
    } else if (/^[{}[\],:]/.test(token)) {
      painter.paint(Color.punct, start, end)
      for (let at = start; at < end; at++) findBracket(scan, at)
    } else {
      painter.paint(Color.number, start, end)
    }
  }
}

const SCRIPT_COLORS: Record<number, number> = {
  [Kind.keyword]: Color.literal,
  [Kind.literal]: Color.literal,
  [Kind.number]: Color.number,
  [Kind.string]: Color.string,
  [Kind.template]: Color.string,
  [Kind.regex]: Color.attr,
}

function scanScript(scan: Scan, [from, to]: Range): void {
  const { text, painter } = scan
  const { count, kinds, roles, starts, ends, comments, commentStarts, commentEnds } = lexScript(
    text,
    from,
    to,
  )
  for (let i = 0; i <= count; i++) {
    for (let c = comments[i]!; c < comments[i + 1]!; c++) {
      painter.paint(Color.comment, commentStarts[c]!, commentEnds[c]!)
      findPiece(scan, commentStarts[c]!, commentEnds[c]! - 2)
    }
    const isCalled = kinds[i] === Kind.name && roles[i + 1] === Role.call
    painter.paint(isCalled ? Color.key : (SCRIPT_COLORS[kinds[i]!] ?? Color.plain), starts[i]!, ends[i]!)
    if (kinds[i] === Kind.punctuator && i < count) findBracket(scan, starts[i]!)
  }
}

const STYLE_COMMENT = String.raw`(?<comment>\/\*[^]*?(?:\*\/|$))`
const STYLE_STRING = String.raw`(?<string>"(?:[^"\\]|\\[^])*"?|'(?:[^'\\]|\\[^])*'?|(?<=\burl\()[^"'\s)][^)]*)`
const SELECTOR_PART = new RegExp(`${STYLE_COMMENT}|${STYLE_STRING}`, 'gi')
const STYLE_VALUE = new RegExp(
  `${STYLE_COMMENT}|${STYLE_STRING}` +
    String.raw`|(?<literal>!\s*\w+|(?<![\w-])(?:and|or|not|only)(?![\w-]))|(?<variable>(?<![\w-])--[\w-]+)` +
    String.raw`|(?<number>#[\da-f]{3,8}\b|(?<![\w-])[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?(?:%|[a-z]+)?)`,
  'gi',
)

function styleColor({ comment, string, literal, variable }: Record<string, string | undefined>): number {
  if (comment) return Color.comment
  if (string) return Color.string
  if (literal) return Color.literal
  return variable ? Color.attr : Color.number
}

function paintStyleParts(painter: Painter, text: string, range: Range, pattern: RegExp, base: number): void {
  const [from, to] = range
  let at = from
  for (const match of text.slice(from, to).matchAll(pattern)) {
    const start = from + match.index
    painter.paint(base, at, start)
    at = start + match[0].length
    painter.paint(styleColor(match.groups!), start, at)
  }
  painter.paint(base, at, to)
}

function scanStyle(scan: Scan, [from, to]: Range): void {
  const { text, painter, finder } = scan
  for (const item of readStyles(text, from, to)) {
    const { type, start, end } = item
    if (type === 'rule') finder.open('}', text.indexOf('{', end), true)
    if (type === 'close') {
      finder.close('}', start)
    } else if (type === 'comment') {
      painter.paint(Color.comment, start, end)
      findPiece(scan, start, end - 2)
    } else if (type === 'declaration') {
      painter.paint(Color.key, start, item.colon)
      paintStyleParts(painter, text, [item.colon + 1, end], STYLE_VALUE, Color.plain)
    } else if (text[start] === '@') {
      const nameEnd = start + /^@[\w-]*/.exec(text.slice(start, end))![0].length
      painter.paint(Color.literal, start, nameEnd)
      paintStyleParts(painter, text, [nameEnd, end], STYLE_VALUE, Color.plain)
    } else if (type === 'rule') {
      paintStyleParts(painter, text, [start, end], SELECTOR_PART, Color.tag)
    }
  }
}

const GRAPHQL_COLORS: Record<Exclude<TokenKind, 'name'>, number> = {
  comment: Color.comment,
  string: Color.string,
  number: Color.number,
  variable: Color.attr,
  directive: Color.attr,
  punctuator: Color.punct,
}
/** What definitions start with, and the name of what they define comes after. */
const GRAPHQL_DEFINES = /^(?:query|mutation|subscription|fragment|type|interface|union|enum|input|scalar)$/
const GRAPHQL_KEYWORD = /^(?:on|schema|extend|implements|directive|repeatable)$/

function scanGraphQl(scan: Scan): void {
  const tokens = [...readGraphQl(scan.text)]
  let braces = 0
  let parentheses = 0

  const colorOf = (name: string, at: number): number => {
    const before = tokens[at - 1]?.text ?? ''
    if (tokens[at + 1]?.text === ':') return Color.key
    if (before === 'on') return Color.tag
    if (braces) {
      if (parentheses || (name === 'on' && before === '...')) return Color.literal
      return Color.plain
    }
    // Between the parentheses are variables with their types, and what they are by default.
    if (parentheses) return before === '=' ? Color.literal : Color.tag
    if (GRAPHQL_DEFINES.test(before)) return Color.key
    return GRAPHQL_DEFINES.test(name) || GRAPHQL_KEYWORD.test(name) ? Color.literal : Color.tag
  }

  tokens.forEach(({ kind, text, start, end }, at) => {
    scan.painter.paint(kind === 'name' ? colorOf(text, at) : GRAPHQL_COLORS[kind], start, end)
    if (kind !== 'punctuator') return
    findBracket(scan, start)
    if (text === '(') parentheses++
    else if (text === ')') parentheses--
    else if (text === '{' && !parentheses) braces++
    else if (text === '}' && !parentheses) braces--
  })
}

const ENTITY = /&(?:#\d+|#x[\da-f]+|\w+);/gi

function scanMarkup(scan: Scan, dialect: Dialect): void {
  const { text, painter, finder } = scan
  /** The element that raw content is in, and what it says about it. */
  let element = ''
  let attributes = ''
  for (const item of readMarkup(text, { dialect })) {
    const { type, start, end } = item
    if (type === 'open') {
      let at = start
      for (const attribute of item.attributes) {
        painter.paint(Color.tag, at, Math.min(attribute.start, start + item.name.length + 1))
        painter.paint(Color.attr, attribute.start, attribute.nameEnd)
        painter.paint(Color.punct, attribute.nameEnd, attribute.valueStart)
        painter.paint(Color.string, attribute.valueStart, attribute.end)
        at = attribute.end
      }
      painter.paint(Color.tag, at, end)
      if (item.selfClosing) findPiece(scan, start, end - 2)
      else if (dialect === 'html' && VOID.has(item.name)) findPiece(scan, start, end - 1)
      else finder.open(`<${item.name}`, start)
      element = item.name
      attributes = text.slice(start, end)
    } else if (type === 'close') {
      painter.paint(Color.tag, start, end)
      finder.close(`<${item.name}`, start)
    } else if (type === 'comment') {
      painter.paint(Color.comment, start, end)
      findPiece(scan, start, end - 3)
    } else if (type === 'directive') {
      const isData = text.startsWith('<![CDATA[', start)
      painter.paint(Color.punct, start, isData ? start + 9 : end)
      findPiece(scan, start, isData ? end - 3 : end - 1)
    } else if (type === 'raw') {
      const isJson = /\stype\s*=\s*["']?[^"'\s]*json/i.test(attributes)
      if (element === 'style') scanStyle(scan, [start, end])
      else if (element === 'script') (isJson ? scanJson : scanScript)(scan, [start, end])
    } else {
      for (const { 0: entity, index } of text.slice(start, end).matchAll(ENTITY))
        painter.paint(Color.literal, start + index, start + index + entity.length)
    }
  }
}

/** Finds out which parts of a text get which color, and what can be folded in it. */
export function scanCode(
  source: Pick<Lines, 'text' | 'lines'>,
  language: Language,
): { colors: Colors; folds: Folds } {
  const { text } = source
  const painter = new Painter()
  if (language === 'text') return { colors: painter.finish(text.length), folds: NO_FOLDS }

  const finder = new FoldFinder(source)
  const scan: Scan = { text, painter, finder }
  const all: Range = [0, text.length]
  if (language === 'json') scanJson(scan, all)
  else if (language === 'js') scanScript(scan, all)
  else if (language === 'css') scanStyle(scan, all)
  else if (language === 'graphql') scanGraphQl(scan)
  else scanMarkup(scan, language)
  return { colors: painter.finish(text.length), folds: finder.finish() }
}

/** Part of a text in one color. */
export interface Run {
  start: number
  end: number
  color: number
}

/** The colors that part of a text has, from start to end. */
export function colorRuns({ starts, colors }: Colors, start: number, end: number): Run[] {
  const runs: Run[] = []
  for (let i = lastUpTo(starts, start), at = start; at < end; i++) {
    const next = Math.min(end, starts[i + 1] ?? end)
    runs.push({ start: at, end: next, color: colors[i]! })
    at = next
  }
  return runs
}
