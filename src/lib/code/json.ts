import { indentation } from './layout'

const TOKEN = /(\s+)|"(?:[^"\\]|\\[^])*(?:"|$)|[{}[\],:]|[^\s"{}[\],:]+/y
/** What some servers put in front, so that other sites can't load it as a script. */
const GUARD = /\s*(?:(?:for|while)\s*\([^)]*\);?|[^\w\s{["-][^{["]*)/y
const CLOSED = /[{[]\s*[}\]]/y

/**
 * Spreads out JSON that may not be valid: cut off, one value per line, or with something in front of
 * it. Only the space between tokens changes. The first line isn't indented yet.
 */
export function formatLooseJson(text: string, { from = 0, to = text.length, depth = 0 } = {}): string {
  const base = depth
  let out = ''
  let isBroken = false
  /** Whether the last token was a value, or the end of one. */
  let followsValue = false
  const newLine = () => `\n${indentation(depth)}`

  GUARD.lastIndex = from
  const guard = (GUARD.exec(text)?.[0] ?? '').slice(0, to - from)
  if (guard) out = guard.trim() + newLine()

  for (let at = from + guard.length; at < to;) {
    CLOSED.lastIndex = at
    TOKEN.lastIndex = at
    const [closed] = CLOSED.exec(text) ?? []
    const [token, space] = closed ? [closed] : TOKEN.exec(text)!
    at += token.length
    if (space) {
      isBroken ||= space.includes('\n')
      continue
    }
    // Values without anything in between, such as those of a list with one per line.
    const isApart = followsValue && !/^[}\],:]/.test(token)
    if (isApart) out += isBroken ? newLine() : ' '
    isBroken = false
    followsValue = true
    if (closed) {
      out += closed.replace(/\s+/, '')
    } else if (token === '{' || token === '[') {
      depth++
      out += token + newLine()
      followsValue = false
    } else if (token === '}' || token === ']') {
      depth = Math.max(base, depth - 1)
      out += newLine() + token
    } else if (token === ',') {
      out += token + newLine()
      followsValue = false
    } else if (token === ':') {
      out += ': '
      followsValue = false
    } else {
      out += token
    }
  }
  return out.trimEnd()
}
