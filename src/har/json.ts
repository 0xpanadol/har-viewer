/**
 * JSON for display. `JSON.parse` turns numbers into doubles (12345678901234567890 becomes
 * 12345678901234567000, 1.10 becomes 1.1), drops repeated keys and moves integer-like keys to the
 * front. A capture has to show what was sent, so this keeps numbers, keys and order as written.
 */
export type JsonNode = JsonObject | JsonArray | JsonScalar

export interface JsonObject {
  type: 'object'
  members: Array<{ key: string; value: JsonNode }>
}

export interface JsonArray {
  type: 'array'
  items: JsonNode[]
}

export interface JsonScalar {
  type: 'string' | 'number' | 'literal'
  /** As JSON source: numbers and literals verbatim, strings with readable escapes. */
  source: string
}

const QUOTE = 34
const BACKSLASH = 92
const SCALAR_END = new Set([',', ']', '}', ' ', '\n', '\r', '\t'])

/** Index just past the string that opens at `start`. */
function stringEnd(text: string, start: number): number {
  for (let quote = text.indexOf('"', start + 1); ; quote = text.indexOf('"', quote + 1)) {
    let escapes = 0
    while (text.charCodeAt(quote - 1 - escapes) === BACKSLASH) escapes++
    if (escapes % 2 === 0) return quote + 1
  }
}

/** Walks text that is known to be valid JSON, so there are no syntax errors to handle. */
function readValid(text: string): JsonNode {
  const root: JsonNode[] = []
  const open: Array<JsonObject | JsonArray> = []
  let key: string | null = null
  let at = 0

  const add = (node: JsonNode) => {
    const parent = open.at(-1)
    if (!parent) root.push(node)
    else if (parent.type === 'array') parent.items.push(node)
    else {
      parent.members.push({ key: key!, value: node })
      key = null
    }
  }

  while (at < text.length) {
    switch (text[at]) {
      case '{':
      case '[': {
        const node: JsonNode =
          text[at] === '{' ? { type: 'object', members: [] } : { type: 'array', items: [] }
        add(node)
        open.push(node)
        at++
        break
      }
      case '}':
      case ']':
        open.pop()
        at++
        break
      case ',':
      case ':':
      case ' ':
      case '\n':
      case '\r':
      case '\t':
        at++
        break
      default: {
        const start = at
        if (text.charCodeAt(at) === QUOTE) {
          at = stringEnd(text, at)
          const source = text.slice(start, at)
          if (open.at(-1)?.type === 'object' && key === null) key = JSON.parse(source) as string
          else
            add({
              type: 'string',
              source: source.includes('\\') ? JSON.stringify(JSON.parse(source)) : source,
            })
        } else {
          while (at < text.length && !SCALAR_END.has(text[at]!)) at++
          const source = text.slice(start, at)
          add({ type: /^[tfn]/.test(source) ? 'literal' : 'number', source })
        }
      }
    }
  }
  return root[0]!
}

/** Undefined when the text is not valid JSON. */
export function parseJson(text: string): JsonNode | undefined {
  try {
    JSON.parse(text)
  } catch {
    return undefined
  }
  return readValid(text)
}

/** What the browser finds wrong with a text that should be JSON, or null. */
export function jsonError(text: string): string | null {
  try {
    JSON.parse(text)
    return null
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

/** Same layout as `JSON.stringify(value, null, indent)`; an indent of 0 puts it on one line. */
export function formatJson(node: JsonNode, indent = 2): string {
  return write(node, indent, (source) => source)
}

/**
 * JSON laid out for reading: like `formatJson`, but text with several lines, such as a GraphQL query
 * or a stack trace, is shown as lines too. No longer valid JSON where that happens.
 */
export function formatJsonForReading(node: JsonNode): string {
  return write(node, 2, (source, lineBreak) =>
    source.replace(/\\r\\n|\\./g, (escape) => (escape.endsWith('n') ? lineBreak : escape)),
  )
}

function write(
  node: JsonNode,
  indent: number,
  writeString: (source: string, lineBreak: string) => string,
): string {
  const colon = indent ? ': ' : ':'
  const breaks: string[] = []
  const lineBreak = (depth: number) => (breaks[depth] ??= indent ? `\n${' '.repeat(indent * depth)}` : '')
  let out = ''

  const add = (value: JsonNode, depth: number) => {
    if (value.type === 'object') {
      let separator = '{'
      for (const member of value.members) {
        out += separator + lineBreak(depth + 1) + JSON.stringify(member.key) + colon
        add(member.value, depth + 1)
        separator = ','
      }
      out += value.members.length ? `${lineBreak(depth)}}` : '{}'
    } else if (value.type === 'array') {
      let separator = '['
      for (const item of value.items) {
        out += separator + lineBreak(depth + 1)
        add(item, depth + 1)
        separator = ','
      }
      out += value.items.length ? `${lineBreak(depth)}]` : '[]'
    } else {
      out += value.type === 'string' ? writeString(value.source, lineBreak(depth + 1)) : value.source
    }
  }

  add(node, 0)
  return out
}

/** The same JSON with the keys of every object in alphabetical order. Repeated keys keep theirs. */
export function sortKeys(node: JsonNode): JsonNode {
  if (node.type === 'array') return { type: 'array', items: node.items.map(sortKeys) }
  if (node.type !== 'object') return node
  const members = node.members.map(({ key, value }) => ({ key, value: sortKeys(value) }))
  return { type: 'object', members: members.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)) }
}

const indentOf = (line: string) => line.length - line.trimStart().length

/** The keys and positions that lead to the object or list around a line of formatted JSON. */
export function pathToLine(lines: readonly string[], at: number): Array<string | number> {
  const path: Array<string | number> = []
  let indent = indentOf(lines[at] ?? '')
  let position = 0
  for (let i = at - 1; i >= 0 && indent > 0; i--) {
    const line = lines[i]!
    const own = indentOf(line)
    if (own > indent) continue
    if (own === indent) {
      if (!/^\s*[}\]]/.test(line)) position++
      continue
    }
    const [, key, open] = /^\s*(?:("(?:[^"\\]|\\.)*"): )?([[{])$/.exec(line) ?? []
    if (open === '[') path.unshift(position)
    if (key) path.unshift(JSON.parse(key) as string)
    indent = own
    position = 0
  }
  return path
}

/** Whether plain JavaScript values hold everything the text says: numbers, repeated keys and order. */
export function survivesJsonParse(text: string): boolean {
  const node = parseJson(text)
  return node !== undefined && formatJson(node, 0) === JSON.stringify(JSON.parse(text))
}
