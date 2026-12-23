export type StyleItem = {
  /** Without the space around it, and without the brace or semicolon after it. */
  start: number
  end: number
  /** How many line breaks come right before it. */
  lines: number
} & (
  | { type: 'comment' | 'close' }
  /** Something that opens a block, such as a selector or `@media print`. */
  | { type: 'rule' }
  | { type: 'declaration'; colon: number; terminated: boolean }
  /** Something else, such as `@import "a.css"`, or nothing at all before a stray semicolon. */
  | { type: 'statement'; terminated: boolean }
)

const SPACE = /\s+/y
const COMMENT = /\/\*[^]*?(?:\*\/|$)/y
const LINE_BREAK = /\r\n|[\n\r\f]/g
/** What can hold any character without a meaning for what is around it. */
const OPAQUE =
  /\/\*[^]*?(?:\*\/|$)|"(?:[^"\\\n\r]|\\[^])*"?|'(?:[^'\\\n\r]|\\[^])*'?|url\(\s*(?!["'\s])(?:[^)\\]|\\[^])*\)?|\\[^]/iy
const PLAIN = /(?:[^\\"'/()[\]{};:u]|u(?!rl\())+/iy

function matchEnd(pattern: RegExp, text: string, at: number, to: number): number {
  pattern.lastIndex = at
  return pattern.test(text) ? Math.min(to, pattern.lastIndex) : -1
}

/** The end of a comment, string, address or escaped character that starts here, or -1. */
export const opaqueEnd = (text: string, at: number, to: number) => matchEnd(OPAQUE, text, at, to)

export const isSpace = (char: string | undefined) =>
  char === ' ' || char === '\n' || char === '\t' || char === '\r' || char === '\f'

/** Goes through a style sheet. Everything that isn't a space, brace or semicolon is in some item. */
export function* readStyles(text: string, from = 0, to = text.length): Generator<StyleItem> {
  let at = from
  let lines = 0
  while (at < to) {
    const space = matchEnd(SPACE, text, at, to)
    if (space > 0) {
      lines += text.slice(at, space).match(LINE_BREAK)?.length ?? 0
      at = space
      continue
    }
    const start = at
    const comment = matchEnd(COMMENT, text, at, to)
    if (comment > 0) {
      at = comment
      yield { type: 'comment', start, end: at, lines }
    } else if (text[at] === '}') {
      at++
      yield { type: 'close', start, end: at, lines }
    } else {
      const { end: stop, colon } = itemEnd(text, start, to)
      let end = stop
      while (end > start && isSpace(text[end - 1])) end--
      const terminated = stop < to && text[stop] === ';'
      const opens = stop < to && text[stop] === '{'
      if (opens) yield { type: 'rule', start, end, lines }
      else if (colon >= 0 && text[start] !== '@')
        yield { type: 'declaration', start, colon, end, terminated, lines }
      else yield { type: 'statement', start, end, terminated, lines }
      at = terminated || opens ? stop + 1 : stop
    }
    lines = 0
  }
}

/** Where a selector, declaration or the like ends, and its first colon. */
function itemEnd(text: string, start: number, to: number): { end: number; colon: number } {
  // The value of a custom property can be anything, including a block.
  const isCustom = text.startsWith('--', start)
  let colon = -1
  let depth = 0
  let at = start
  while (at < to) {
    const next = Math.max(matchEnd(PLAIN, text, at, to), opaqueEnd(text, at, to))
    if (next > 0) {
      at = next
      continue
    }
    const char = text[at]!
    if (char === '(' || char === '[' || (char === '{' && isCustom && colon >= 0)) depth++
    else if (depth > 0 && (char === ')' || char === ']' || (char === '}' && isCustom))) depth--
    else if (depth === 0 && (char === ';' || char === '{' || char === '}')) break
    else if (char === ':' && colon < 0) colon = at
    at++
  }
  return { end: at, colon }
}
