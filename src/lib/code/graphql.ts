import { readGraphQl, type TokenKind } from './graphql-lexer'
import { indentation, LINE_WIDTH } from './layout'

/** Items between brackets, which each get a line of their own when they don't fit in one. */
interface List {
  open: string
  items: Part[][]
  close: string
}
type Part = string | List

const flat = (parts: readonly Part[]): string =>
  parts.map((part) => (typeof part === 'string' ? part : flatList(part))).join('')

function flatList({ open, items, close }: List): string {
  const space = open === '{' && items.length ? ' ' : ''
  return open + space + items.map(flat).join(', ') + space + close
}

function print(parts: readonly Part[], depth: number): string {
  let out = ''
  for (const part of parts) {
    const text = flat([part])
    const column = indentation(depth).length + out.length - (out.lastIndexOf('\n') + 1)
    if (typeof part === 'string' || !part.items.length || column + text.length <= LINE_WIDTH) {
      out += text
    } else {
      const lines = part.items.map((item) => `\n${indentation(depth + 1)}${print(item, depth + 1)}`)
      out += `${part.open}${lines.join('')}\n${indentation(depth)}${part.close}`
    }
  }
  return out
}

const OPERATIONS = ['query', 'mutation', 'subscription']

/** Spreads queries over lines. Throws a `SyntaxError` for anything else, such as a schema. */
export function formatGraphQl(text: string): string {
  const tokens = [...readGraphQl(text)]
  let at = 0

  const fail = (): never => {
    throw new SyntaxError(`Unexpected ${tokens[at]?.text ?? 'end'}`)
  }
  const is = (token: string) => tokens[at]?.text === token
  const isA = (kind: TokenKind) => tokens[at]?.kind === kind
  const take = (token: string) => (is(token) ? tokens[at++]!.text : fail())
  const takeA = (kind: TokenKind) => (isA(kind) ? tokens[at++]!.text : fail())
  /** Whether the next token is on the same line as the last one. */
  const isTrailing = () => at > 0 && !text.slice(tokens[at - 1]!.end, tokens[at]!.start).includes('\n')

  const list = (open: string, close: string, item: () => Part[]): List => {
    const items: Part[][] = []
    take(open)
    while (!is(close)) items.push(item())
    take(close)
    return { open, items, close }
  }
  const value = (): Part[] => {
    if (is('[')) return [list('[', ']', value)]
    if (is('{')) return [list('{', '}', field)]
    return isA('punctuator') || isA('comment') || !tokens[at] ? fail() : [tokens[at++]!.text]
  }
  const field = (): Part[] => [takeA('name'), `${take(':')} `, ...value()]
  const args = (): Part[] => (is('(') ? [list('(', ')', field)] : [])
  const directives = (): Part[] => {
    const parts: Part[] = []
    while (isA('directive')) parts.push(` ${takeA('directive')}`, ...args())
    return parts
  }
  const type = (): string => {
    const name = is('[') ? take('[') + type() + take(']') : takeA('name')
    return is('!') ? name + take('!') : name
  }
  const variable = (): Part[] => {
    const parts: Part[] = [takeA('variable'), `${take(':')} `, type()]
    if (is('=')) parts.push(` ${take('=')} `, ...value())
    return [...parts, ...directives()]
  }

  const selection = (depth: number): string => {
    const parts: Part[] = []
    if (is('...')) {
      parts.push(take('...'))
      if (is('on')) parts.push(` ${take('on')} ${takeA('name')}`)
      else if (isA('name')) parts.push(takeA('name'))
    } else {
      parts.push(takeA('name'))
      if (is(':')) parts.push(`${take(':')} `, takeA('name'))
      parts.push(...args())
    }
    parts.push(...directives())
    const line = print(parts, depth)
    return is('{') ? `${line} ${selections(depth)}` : line
  }
  const selections = (depth: number): string => {
    let out = take('{')
    while (!is('}')) {
      if (isA('comment') && isTrailing()) {
        out += ` ${takeA('comment')}`
        continue
      }
      const line = isA('comment') ? takeA('comment') : selection(depth + 1)
      out += `\n${indentation(depth + 1)}${line}`
    }
    return `${out}\n${indentation(depth)}${take('}')}`
  }
  const definition = (): string => {
    if (is('{')) return selections(0)
    const parts: Part[] = []
    if (is('fragment')) {
      parts.push(`${take('fragment')} ${takeA('name')} ${take('on')} ${takeA('name')}`)
    } else {
      parts.push(OPERATIONS.some(is) ? takeA('name') : fail())
      if (isA('name')) parts.push(` ${takeA('name')}`)
      if (is('(')) parts.push(list('(', ')', variable))
    }
    parts.push(...directives())
    return `${print(parts, 0)} ${selections(0)}`
  }

  let out = ''
  /** Whether the last line says something about what comes after it. */
  let isIntroduced = false
  while (at < tokens.length) {
    if (isA('comment') && isTrailing()) {
      out += ` ${takeA('comment')}`
      continue
    }
    if (out) out += isIntroduced ? '\n' : '\n\n'
    isIntroduced = isA('comment')
    out += isIntroduced ? takeA('comment') : definition()
  }
  return out
}
