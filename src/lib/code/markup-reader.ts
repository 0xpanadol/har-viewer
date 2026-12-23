export interface Attribute {
  start: number
  nameEnd: number
  /** Where the value starts, quotes included. As far as the attribute goes when it has none. */
  valueStart: number
  end: number
}

interface Piece {
  start: number
  end: number
}

export interface OpeningTag extends Piece {
  type: 'open'
  name: string
  attributes: Attribute[]
  /** Whether it ends with `/>`. */
  selfClosing: boolean
  /** Whether the end of the text came before the end of the tag. */
  cutOff: boolean
}

export type MarkupItem =
  | OpeningTag
  | (Piece & { type: 'close'; name: string })
  /** What is in elements such as `<script>`, where tags have no meaning. */
  | (Piece & { type: 'text' | 'raw' | 'comment' })
  /** `<!doctype html>`, `<?xml …?>` and `<![CDATA[…]]>`. */
  | (Piece & { type: 'directive' })

export type Dialect = 'html' | 'xml'

/** Elements whose content isn't markup. */
const RAW = new Set('script style textarea title xmp iframe noembed noframes'.split(' '))
/** Elements of HTML that nothing can be in, and that have no closing tag. */
export const VOID: ReadonlySet<string> = new Set(
  'area base br col embed frame hr img input link meta param source track wbr'.split(' '),
)

const COMMENT = /<!--[^]*?(?:-->|$)/y
const CDATA = /<!\[CDATA\[[^]*?(?:\]\]>|$)/y
const INSTRUCTION = /<\?[^]*?(?:\?>|$)/y
/** A document type can come with declarations of its own, between square brackets. */
const DECLARATION = /<![^[>]*(?:\[[^]*?\]\s*)?(?:>|$)/y
const CLOSING_TAG = /<\/([\p{L}_:][^\s>/]*)[^>]*(?:>|$)/uy
const TAG_NAME = /<([\p{L}_:][^\s>/]*)/uy
const TAG_END = /\s*(\/?)>/y
const ATTRIBUTE = /\s*(?:(=?[^\s/>=]+)(?:(\s*=\s*)("[^"]*(?:"|$)|'[^']*(?:'|$)|[^\s>]*))?|[/=])/y
/** A `<` that isn't the start of one of these is just text. */
const TAG_START = /<(?=[\p{L}_:/!?])/gu

function exec(pattern: RegExp, text: string, at: number): RegExpExecArray | null {
  pattern.lastIndex = at
  return pattern.exec(text)
}

function indexOf(pattern: RegExp, text: string, at: number, to: number): number {
  return Math.min(to, exec(pattern, text, at)?.index ?? to)
}

function readTag(text: string, start: number, to: number, html: boolean): OpeningTag | undefined {
  const opening = exec(TAG_NAME, text, start)
  if (!opening) return
  const name = html ? opening[1]!.toLowerCase() : opening[1]!
  const attributes: Attribute[] = []
  let at = start + opening[0].length
  for (;;) {
    const ending = exec(TAG_END, text, at)
    if (ending) {
      const end = at + ending[0].length
      if (end <= to)
        return { type: 'open', name, attributes, selfClosing: ending[1] === '/', cutOff: false, start, end }
    }
    const match = at < to ? exec(ATTRIBUTE, text, at) : null
    if (!match) return { type: 'open', name, attributes, selfClosing: false, cutOff: true, start, end: to }
    const [whole, attribute = '', equals = '', value = ''] = match
    const end = at + whole.length
    const valueStart = end - value.length
    const nameEnd = valueStart - equals.length
    attributes.push({ start: attribute ? nameEnd - attribute.length : end - 1, nameEnd, valueStart, end })
    at = end
  }
}

/** Goes through markup. Every character ends up in some item. */
export function* readMarkup(
  text: string,
  { from = 0, to = text.length, dialect = 'html' as Dialect } = {},
): Generator<MarkupItem> {
  const html = dialect === 'html'
  let at = from
  while (at < to) {
    const start = at
    if (text[at] === '<') {
      const comment = exec(COMMENT, text, at)
      const directive =
        exec(CDATA, text, at) ?? exec(INSTRUCTION, text, at) ?? (comment ? null : exec(DECLARATION, text, at))
      const closing = exec(CLOSING_TAG, text, at)
      const match = comment ?? directive ?? closing
      if (match) {
        at = Math.min(to, start + match[0].length)
        if (comment) yield { type: 'comment', start, end: at }
        else if (directive) yield { type: 'directive', start, end: at }
        else yield { type: 'close', name: html ? closing![1]!.toLowerCase() : closing![1]!, start, end: at }
        continue
      }
      const tag = readTag(text, start, to, html)
      if (tag) {
        at = tag.end
        yield tag
        if (!html || !RAW.has(tag.name)) continue
        const end = indexOf(new RegExp(`</${tag.name}(?![^\\s>/])`, 'gi'), text, at, to)
        if (end > at) yield { type: 'raw', start: at, end }
        at = end
        continue
      }
    }
    at = indexOf(TAG_START, text, start + 1, to)
    yield { type: 'text', start, end: at }
  }
}
