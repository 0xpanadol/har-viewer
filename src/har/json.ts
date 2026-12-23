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

/** Same layout as `JSON.stringify(value, null, indent)`; an indent of 0 puts it on one line. */
export function formatJson(node: JsonNode, indent = 2): string {
  const colon = indent ? ': ' : ':'
  const breaks: string[] = []
  const lineBreak = (depth: number) => (breaks[depth] ??= indent ? `\n${' '.repeat(indent * depth)}` : '')
  let out = ''

  const write = (value: JsonNode, depth: number) => {
    if (value.type === 'object') {
      let separator = '{'
      for (const member of value.members) {
        out += separator + lineBreak(depth + 1) + JSON.stringify(member.key) + colon
        write(member.value, depth + 1)
        separator = ','
      }
      out += value.members.length ? `${lineBreak(depth)}}` : '{}'
    } else if (value.type === 'array') {
      let separator = '['
      for (const item of value.items) {
        out += separator + lineBreak(depth + 1)
        write(item, depth + 1)
        separator = ','
      }
      out += value.items.length ? `${lineBreak(depth)}]` : '[]'
    } else {
      out += value.source
    }
  }

  write(node, 0)
  return out
}

/** Whether plain JavaScript values hold everything the text says: numbers, repeated keys and order. */
export function survivesJsonParse(text: string): boolean {
  const node = parseJson(text)
  return node !== undefined && formatJson(node, 0) === JSON.stringify(JSON.parse(text))
}
