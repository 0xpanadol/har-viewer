import { indentation, LINE_WIDTH } from './layout'
import { isSpace, opaqueEnd, readStyles, type StyleItem } from './style-reader'

const WORD = /[\w%#.*&^$|-]+/y
const AT_NAME = /^@[\w-]+$/
/** Conditions, in which `(name:value)` is a test. Elsewhere, that can be part of a selector. */
const CONDITIONAL = /^@(?:media|supports|container|import)\b/i

type Part = 'selector' | 'condition' | 'value' | 'other'

/**
 * Evens out the spaces in a selector, value and so on. Returns the parts between its commas, except
 * for those in brackets. Spaces that mean something, as in `a :hover` or `1px + 2px`, stay as they are.
 */
function normalize(text: string, from: number, to: number, part: Part): string[] {
  const parts: string[] = []
  /** For each open bracket, whether it holds a test. */
  const brackets: boolean[] = []
  let out = ''
  let hasSpace = false
  let last = ''
  const add = (piece: string, { before = hasSpace, after = false } = {}) => {
    // Nothing is part of the brackets before it, except in a selector: url(a.png)no-repeat
    const isApart = part !== 'selector' && last === ')' && /[\w#"']/.test(piece[0]!)
    out += ((before || isApart) && last ? ' ' : '') + piece
    last = piece.at(-1)!
    hasSpace = after
  }

  for (let at = from; at < to;) {
    // An address comes first, or it would be taken for a word with brackets.
    WORD.lastIndex = at
    const opaque = opaqueEnd(text, at, to)
    const end = opaque < 0 && WORD.test(text) ? Math.min(to, WORD.lastIndex) : opaque
    if (end > 0) {
      add(text.slice(at, end))
      at = end
      continue
    }
    const char = text[at]!
    at++
    if (isSpace(char)) {
      hasSpace = true
    } else if (char === ',') {
      add(char, { before: false, after: true })
      if (!brackets.length) {
        parts.push(out.slice(0, -1))
        out = ''
        last = ''
      }
    } else if (char === '(' || char === '[') {
      // The length is known without putting the text together, which would add up.
      const followsAtName = out.length < LINE_WIDTH && AT_NAME.test(out)
      const isCall = /[\w-]/.test(last) && !hasSpace && !followsAtName
      add(char, { before: hasSpace || followsAtName })
      brackets.push(char === '(' && !isCall)
    } else if (char === ')' || char === ']') {
      brackets.pop()
      add(char)
    } else if (part === 'selector' && !brackets.length && /[>+~]/.test(char)) {
      add(char, { before: true, after: true })
    } else if (part === 'value' && char === '!') {
      add(char, { before: true })
    } else if (part === 'condition' && brackets.at(-1) && /[:<>=]/.test(char)) {
      const operator = text[at] === '=' && char !== ':' ? char + text[at++] : char
      add(operator, { before: operator !== ':', after: true })
    } else {
      add(char)
    }
  }
  return [...parts, out]
}

function formatRule(text: string, { start, end }: StyleItem, depth: number): string {
  if (text[start] !== '@') return normalize(text, start, end, 'selector').join(`,\n${indentation(depth)}`)
  const isConditional = CONDITIONAL.test(text.slice(start, Math.min(end, start + 20)))
  return normalize(text, start, end, isConditional ? 'condition' : 'other').join(', ')
}

function formatDeclaration(text: string, item: StyleItem & { type: 'declaration' }, depth: number): string {
  const name = text.slice(item.start, item.colon).trimEnd()
  // Spaces can make a difference in custom properties, even when there is nothing else.
  if (name.startsWith('--')) {
    const value = text.slice(item.colon + 1, item.end)
    const isSpaced = isSpace(text[item.colon + 1])
    return `${name}:${isSpaced || value ? ' ' : ''}${value.trimStart()}`
  }
  const values = normalize(text, item.colon + 1, item.end, 'value')
  const line = `${name}: ${values.join(', ')}`
  if (values.length < 2 || indentation(depth).length + line.length <= LINE_WIDTH) return line.trimEnd()
  const start = `\n${indentation(depth + 1)}`
  return `${name}:${start}${values.join(`,${start}`)}`
}

/** Whether nothing else is on the line after a place in the text. */
function endsLine(text: string, at: number, to: number): boolean {
  while (at < to && text[at] !== '\n' && isSpace(text[at])) at++
  return at >= to || text[at] === '\n'
}

/** Spreads a style sheet over lines, the first of which isn't indented yet. Only spaces change. */
export function formatStyle(text: string, { from = 0, to = text.length, depth = 0 } = {}): string {
  const base = depth
  let out = ''
  /** Whether nothing came after the last opening brace yet. */
  let isEmpty = false

  for (const item of readStyles(text, from, to)) {
    if (item.type === 'close') {
      const wasOpen = depth > base
      if (wasOpen) depth--
      out += isEmpty ? '}' : `${out && '\n'}${indentation(depth)}}`
      isEmpty = false
      continue
    }
    // With something after it on the same line, a comment is about that, not about what is before it.
    const isTrailing = item.type === 'comment' && item.lines === 0 && !isEmpty && endsLine(text, item.end, to)
    const isStray = item.type === 'statement' && item.end === item.start
    if (out && isTrailing) out += ' '
    else if (out && !isStray) out += (item.lines > 1 && !isEmpty ? '\n\n' : '\n') + indentation(depth)
    isEmpty = false

    switch (item.type) {
      case 'comment':
        out += text.slice(item.start, item.end)
        break
      case 'rule':
        out += `${formatRule(text, item, depth)} {`.trimStart()
        depth++
        isEmpty = true
        break
      case 'declaration':
        out += formatDeclaration(text, item, depth) + (item.terminated ? ';' : '')
        break
      case 'statement':
        out += normalize(text, item.start, item.end, 'condition').join(', ') + (item.terminated ? ';' : '')
    }
  }
  return out
}
