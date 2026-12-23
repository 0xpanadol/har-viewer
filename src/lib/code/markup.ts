import { assertDepth, indentation, LINE_WIDTH } from './layout'
import { readMarkup, VOID, type Dialect, type MarkupItem, type OpeningTag } from './markup-reader'
import { formatLooseJson } from './json'
import { formatScript } from './script'
import { formatStyle } from './style'

const words = (list: string) => new Set(list.split(' '))

/** Elements with a line break before and after them anyway, so that more space there doesn't show. */
const BLOCKS = words(
  'address article aside base blockquote body caption center col colgroup dd details dialog dir div dl dt ' +
    'fieldset figcaption figure footer form frame frameset h1 h2 h3 h4 h5 h6 head header hgroup hr html ' +
    'legend li link main menu meta nav noscript ol optgroup option p param pre script search section source ' +
    'style summary table tbody td template tfoot th thead title tr track ul',
)
/** Elements in which every space counts. */
const PRESERVED = words('pre textarea listing')
/** In a drawing, only these hold text. */
const DRAWN_TEXT = words('text tspan textpath a')

/** End tags can be left out: what ends when an element starts, and where to stop looking for it. */
const IMPLIED_ENDS: Array<{ starts: Set<string>; ends: Set<string>; within: Set<string> }> = [
  { starts: words('li'), ends: words('li'), within: words('ul ol menu') },
  { starts: words('dt dd'), ends: words('dt dd'), within: words('dl') },
  { starts: words('tr'), ends: words('tr td th caption colgroup'), within: words('table') },
  { starts: words('td th'), ends: words('td th'), within: words('table tr') },
  {
    starts: words('tbody tfoot thead'),
    ends: words('tbody tfoot thead tr td th caption colgroup'),
    within: words('table'),
  },
  { starts: words('option optgroup'), ends: words('option'), within: words('select datalist') },
  { starts: words('optgroup'), ends: words('optgroup'), within: words('select') },
  { starts: words('body'), ends: words('head'), within: words('html') },
  {
    starts: words(
      'address article aside blockquote details dialog div dl fieldset figcaption figure footer form h1 h2 h3 ' +
        'h4 h5 h6 header hr main menu nav ol p pre search section table ul',
    ),
    ends: words('p'),
    within: words('button td th caption object template svg'),
  },
]

interface Leaf {
  type: 'text' | 'raw' | 'comment' | 'directive' | 'close'
  start: number
  end: number
  /** How long it is when all on one line. Infinite when it can't be. */
  width: number
}

interface Element {
  type: 'element'
  tag: OpeningTag
  /** Its end tag, which can be left out. */
  close: { start: number; end: number } | null
  children: Node[]
  end: number
  isBlock: boolean
  isDrawing: boolean
  width: number
}

type Node = Element | Leaf

const SPACES = /[ \t\n\r\f]+/g
const isSpace = (char: string | undefined) => char !== undefined && /[ \t\n\r\f]/.test(char)
const contentEnd = (element: Element) => element.close?.start ?? element.end

/** What to do with the content of a `<script>`. Anything unknown is left as it is. */
function scriptFormatter(type: string): typeof formatScript | undefined {
  if (/json|^(?:importmap|speculationrules)$/.test(type)) return formatLooseJson
  if (!type || type === 'module' || /(?:java|ecma)script/.test(type)) return formatScript
}

class MarkupFormatter {
  private readonly text: string
  private readonly isXml: boolean
  private out = ''
  private lineStart = 0
  /** How deep the current line is. */
  private depth = 0
  /** Whether nothing is on it yet, not even its indentation. */
  private isFresh = true

  constructor(text: string, dialect: Dialect) {
    this.text = text
    this.isXml = dialect === 'xml'
  }

  run(): string {
    const nodes = this.parse()
    if (this.isXml) this.list(nodes, 0)
    else this.flow(nodes, 0)
    return this.out
  }

  /* ─── Structure ─── */

  private parse(): Node[] {
    const { text, isXml } = this
    const root: Node[] = []
    const open: Element[] = []
    const add = (node: Node) => void (open.at(-1)?.children ?? root).push(node)
    /** Ends all elements from this one on. */
    const end = (index: number, at: number) => {
      while (open.length > index) {
        const element = open.pop()!
        element.end = at
        element.width = this.measure(element)
      }
    }

    for (const item of readMarkup(text, { dialect: isXml ? 'xml' : 'html' })) {
      if (item.type === 'close') {
        const index = open.findLastIndex((element) => element.tag.name === item.name)
        if (index < 0) {
          add({ ...item, width: item.end - item.start })
          continue
        }
        end(index + 1, item.start)
        open[index]!.close = item
        end(index, item.end)
      } else if (item.type === 'open') {
        if (!isXml) end(this.impliedEnd(open, item.name), item.start)
        const parent = open.at(-1)
        const isDrawing = (item.name === 'svg' || !!parent?.isDrawing) && item.name !== 'foreignobject'
        const isBlock = parent?.isDrawing ? !DRAWN_TEXT.has(item.name) : BLOCKS.has(item.name)
        const element: Element = {
          type: 'element',
          tag: item,
          close: null,
          children: [],
          end: item.end,
          isBlock,
          isDrawing,
          width: 0,
        }
        add(element)
        open.push(element)
        assertDepth(open.length)
        const isEmpty = isXml || isDrawing ? item.selfClosing : VOID.has(item.name)
        if (isEmpty) end(open.length - 1, item.end)
      } else {
        add({ ...item, width: this.measureLeaf(item) })
      }
    }
    end(0, text.length)
    return root
  }

  /** How many of the open elements are still open after the start of another. */
  private impliedEnd(open: readonly Element[], name: string): number {
    let count = open.length
    for (const { starts, ends, within } of IMPLIED_ENDS) {
      if (!starts.has(name)) continue
      for (let i = count - 1; i >= 0 && !within.has(open[i]!.tag.name); i--)
        if (ends.has(open[i]!.tag.name)) count = i
    }
    return count
  }

  private measureLeaf({ type, start, end }: MarkupItem): number {
    const source = this.text.slice(start, end)
    if (type === 'text') return source.replace(SPACES, ' ').length
    return source.includes('\n') ? Infinity : source.length
  }

  private measure({ tag, close, children, isDrawing }: Element): number {
    const isCode = tag.name === 'script' || tag.name === 'style'
    if (tag.cutOff || (isCode && children.length)) return Infinity
    const hasBlocks = children.some((node) => node.type === 'element' && node.isBlock)
    if (hasBlocks && !(isDrawing && children.length === 1)) return Infinity
    if (PRESERVED.has(tag.name) && this.text.slice(tag.end, close?.start).includes('\n')) return Infinity
    const content = children.reduce((sum, node) => sum + node.width, 0)
    return this.tag(tag).length + content + (close ? close.end - close.start : 0)
  }

  /* ─── Output ─── */

  private get column(): number {
    return this.isFresh ? indentation(this.depth).length : this.out.length - this.lineStart
  }

  private newLine(depth: number, isApart = false): void {
    this.depth = depth
    if (this.isFresh) return
    this.out += isApart ? '\n\n' : '\n'
    this.lineStart = this.out.length
    this.isFresh = true
  }

  private write(piece: string): void {
    if (!piece) return
    this.out += this.isFresh ? indentation(this.depth) + piece : piece
    this.isFresh = false
    const lastBreak = piece.lastIndexOf('\n')
    if (lastBreak >= 0) this.lineStart = this.out.length - (piece.length - lastBreak - 1)
  }

  private source({ start, end }: { start: number; end: number }): string {
    return this.text.slice(start, end)
  }

  /* ─── Tags ─── */

  /** The name and attributes of a tag as they were written, without the space around them. */
  private tagParts(tag: OpeningTag): string[] {
    const { text } = this
    const nameEnd = tag.start + 1 + tag.name.length
    const attributes = tag.attributes.map(({ start, nameEnd, valueStart, end }) =>
      valueStart < end
        ? `${text.slice(start, nameEnd)}=${text.slice(valueStart, end)}`
        : text.slice(start, end),
    )
    return [text.slice(tag.start, nameEnd), ...attributes]
  }

  private tag(tag: OpeningTag): string {
    if (tag.cutOff) return this.source(tag)
    return this.tagParts(tag).join(' ') + (tag.selfClosing ? ' />' : '>')
  }

  /** An attribute per line when they are too long for one. */
  private openingTag(tag: OpeningTag, depth: number): void {
    const line = this.tag(tag)
    if (this.column + line.length <= LINE_WIDTH || tag.attributes.length < 2 || tag.cutOff)
      return this.write(line)
    const [name = '', ...attributes] = this.tagParts(tag)
    this.write(name)
    for (const attribute of attributes) {
      this.newLine(depth + 1)
      this.write(attribute)
    }
    this.newLine(depth)
    this.write(tag.selfClosing ? '/>' : '>')
  }

  /* ─── HTML ─── */

  /** All on one line, with spaces evened out. */
  private inline(node: Node): string {
    if (node.type === 'text') return this.source(node).replace(SPACES, ' ')
    if (node.type !== 'element') return this.source(node)
    const { tag, close, children, isBlock } = node
    if (PRESERVED.has(tag.name)) return this.tag(tag) + this.text.slice(tag.end, node.end)
    const content = children.map((child) => this.inline(child)).join('')
    return this.tag(tag) + (isBlock ? content.trim() : content) + (close ? this.source(close) : '')
  }

  /**
   * Fills lines with text and elements. A new one starts where there was space already, around
   * blocks, or else between two tags: never inside a word, or between a word and a tag.
   */
  private flow(nodes: readonly Node[], depth: number): void {
    let lineBreaks = 0
    let hasSpace = false
    let mustBreak = false
    let followsText = false
    /** Whether the last element took more than one line. */
    let followsSplit = false

    const start = (width: number, isText: boolean) => {
      const fits = this.column + Number(hasSpace) + width <= LINE_WIDTH
      const canBreak = hasSpace || !(isText || followsText)
      if (mustBreak || (canBreak && (!fits || (followsSplit && !isText)))) this.newLine(depth, lineBreaks > 1)
      else if (hasSpace && !this.isFresh) this.write(' ')
      lineBreaks = 0
      hasSpace = false
      mustBreak = false
      followsText = isText
      followsSplit = false
    }

    for (const [i, node] of nodes.entries()) {
      if (node.type === 'text') {
        for (const word of this.source(node).split(/([ \t\n\r\f]+)/)) {
          if (!word) continue
          if (isSpace(word[0])) {
            lineBreaks += word.split('\n').length - 1
            hasSpace = true
          } else {
            start(word.length, true)
            this.write(word)
          }
        }
        continue
      }
      const isApart =
        node.type === 'element'
          ? node.isBlock
          : node.type === 'directive' ||
            (node.type === 'comment' &&
              (node.width === Infinity || (lineBreaks > 0 && this.endsLine(nodes[i + 1]))))
      if (isApart) mustBreak = true
      start(node.width, false)
      const line = this.lineStart
      this.node(node, depth)
      followsSplit = this.lineStart !== line
      mustBreak = isApart || (node.type === 'element' && node.tag.name === 'br')
    }
  }

  /** Whether there is nothing else on the line before this. */
  private endsLine(next: Node | undefined): boolean {
    return !next || (next.type === 'text' && /^[ \t\r\f]*\n/.test(this.source(next)))
  }

  private node(node: Node, depth: number): void {
    if (node.type !== 'element') return this.write(this.source(node))
    if (this.column + node.width <= LINE_WIDTH) return this.write(this.inline(node))
    const { tag, close, children } = node
    this.openingTag(tag, depth)
    if (tag.cutOff) return
    if (children[0]?.type === 'raw') this.raw(node, children[0], depth)
    else if (PRESERVED.has(tag.name)) this.write(this.text.slice(tag.end, contentEnd(node)))
    else if (!children.every((child) => child.type === 'text' && !this.source(child).trim())) {
      // Space at the edges of a word inside an inline element would show.
      const [first, last] = [children[0]!, children.at(-1)!]
      const hugsStart = !node.isBlock && first.type === 'text' && !isSpace(this.text[first.start])
      const hugsEnd = !node.isBlock && last.type === 'text' && !isSpace(this.text[last.end - 1])
      if (!hugsStart) this.newLine(depth + 1)
      this.flow(children, depth + 1)
      if (close && !hugsEnd) this.newLine(depth)
    }
    if (close) this.write(this.source(close))
  }

  /** Scripts and style sheets are laid out as well. */
  private raw({ tag, close }: Element, content: Leaf, depth: number): void {
    const type = tag.attributes.find(({ start, nameEnd }) => /^type$/i.test(this.text.slice(start, nameEnd)))
    const value = type ? this.text.slice(type.valueStart, type.end).replace(/["']/g, '') : ''
    const format =
      tag.name === 'style'
        ? formatStyle
        : tag.name === 'script'
          ? scriptFormatter(value.trim().toLowerCase())
          : undefined
    if (!format) return this.write(this.source(content))
    const code = format(this.text, { from: content.start, to: content.end, depth: depth + 1 })
    if (!code) return
    if (!code.includes('\n') && this.column + code.length <= LINE_WIDTH) return this.write(code)
    this.newLine(depth + 1)
    this.write(code)
    if (close) this.newLine(depth)
  }

  /* ─── XML ─── */

  /** A line for everything. Only used where text has no meaning. */
  private list(nodes: readonly Node[], depth: number): void {
    let lineBreaks = 0
    for (const node of nodes) {
      const source = node.type === 'text' ? this.source(node) : ''
      if (source && !source.trim()) {
        lineBreaks = source.split('\n').length - 1
        continue
      }
      this.newLine(depth, lineBreaks > 1)
      lineBreaks = 0
      if (node.type === 'element') this.element(node, depth)
      else this.write(this.source(node).trim())
    }
  }

  private element(element: Element, depth: number): void {
    const { tag, close, children } = element
    this.openingTag(tag, depth)
    if (tag.cutOff) return
    if (this.hasText(element)) {
      this.write(this.text.slice(tag.end, contentEnd(element)))
    } else if (children.length) {
      this.newLine(depth + 1)
      this.list(children, depth + 1)
      if (close) this.newLine(depth)
    }
    if (close) this.write(this.source(close))
  }

  /** Whether spaces in an element can matter: there is text in it, or it says so. */
  private hasText({ tag, children }: Element): boolean {
    if (tag.attributes.some((attribute) => /^xml:space\s*=\s*["']preserve/.test(this.source(attribute))))
      return true
    const isText = (node: Node) =>
      node.type === 'text'
        ? this.source(node).trim() !== ''
        : node.type === 'directive' && this.text.startsWith('<![CDATA[', node.start)
    return children.every((node) => node.type === 'text') || children.some(isText)
  }
}

/**
 * Spreads markup over lines. In HTML, that is done where it doesn't show: around blocks, and where
 * there already is space. Only when a line gets too long can there be some between two tags as well.
 */
export function formatMarkup(text: string, dialect: Dialect): string {
  return new MarkupFormatter(text, dialect).run()
}
