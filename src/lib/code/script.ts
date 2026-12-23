import { indentation, INDENT_WIDTH, LINE_WIDTH } from './layout'
import { Kind, lexScript, Role, type ScriptTokens } from './script-lexer'

/** From one token up to another, without that one. */
interface Span {
  from: number
  to: number
}

const PRECEDENCE: Record<string, number> = Object.fromEntries(
  [
    ['??', '||'],
    ['&&'],
    ['|'],
    ['^'],
    ['&'],
    ['==', '!=', '===', '!=='],
    ['<', '>', '<=', '>=', 'in', 'instanceof'],
    ['<<', '>>', '>>>'],
    ['+', '-'],
    ['*', '/', '%'],
    ['**'],
  ].flatMap((operators, level) => operators.map((operator) => [operator, level])),
)

const DECLARATIONS = new Set(['var', 'let', 'const'])
/** Statements that have others in them, or go on without a semicolon. */
const COMPOUND = new Set(['if', 'for', 'while', 'with', 'do', 'try', 'switch', 'function', 'class'])
/** Statements that a line break ends, whatever comes next. */
const RESTRICTED = new Set(['return', 'break', 'continue', 'debugger', 'yield'])
/** Keywords that go on with an expression that was already there. */
const INFIX = new Set(['in', 'instanceof', 'of', 'as', 'from'])

/** With this many calls in a row, each gets a line of its own. */
const CHAINED_CALLS = 3
/** Such as `$` or `this`, which don't need a line for themselves at the start of a chain. */
const SHORT_NAME = 8
/** Lists of only such short things are filled up line by line. */
const SHORT_ITEM = 12

/**
 * Decides where a script is split into lines, which is all it does: tokens are never changed, added,
 * left out or moved. It goes by brackets, separators and a few keywords rather than by a full grammar.
 * Code it doesn't understand is laid out less nicely, but is still all there.
 */
class ScriptLayout {
  /** How deep the line is that a token begins, or -1 where it goes on with the one before. */
  readonly breaks: Int32Array
  private readonly text: string
  private readonly tokens: ScriptTokens
  /** Where each token would start and end if everything were on a single line. */
  private readonly starts: Float64Array
  private readonly ends: Float64Array
  /** How many things that need a line break come before a token, and up to its end. */
  private readonly splitsBefore: Int32Array
  private readonly splitsThrough: Int32Array
  /** Whether a token wasn't on the line of the one before it. */
  private readonly wasBroken: Uint8Array
  private width = LINE_WIDTH
  private lineStart = 0
  private lineDepth: number

  constructor(text: string, tokens: ScriptTokens, depth: number) {
    const { count, partners, roles, starts, ends, lines } = tokens
    const { comments, commentStarts, commentEnds, commentLines } = tokens
    this.text = text
    this.tokens = tokens
    this.lineDepth = depth
    this.breaks = new Int32Array(count + 1).fill(-1)
    this.starts = new Float64Array(count + 1)
    this.ends = new Float64Array(count + 1)
    this.splitsBefore = new Int32Array(count + 1)
    this.splitsThrough = new Int32Array(count + 1)
    this.wasBroken = new Uint8Array(count + 1)

    let column = 0
    let splits = 0
    for (let i = 0; i <= count; i++) {
      let isBroken = lines[i]! > 0
      for (let c = comments[i]!; c < comments[i + 1]!; c++) {
        const isInline = isInlineComment(text, commentStarts[c]!, commentEnds[c]!)
        if (!isInline) splits++
        if (!isInline || commentLines[c]! > 0) isBroken = true
        column += commentEnds[c]! - commentStarts[c]! + 1
      }
      this.wasBroken[i] = Number(isBroken)
      this.splitsBefore[i] = splits
      if (needsSpace(text, tokens, i)) column++
      this.starts[i] = column
      column += ends[i]! - starts[i]!
      this.ends[i] = column
      const role = roles[i]
      if ((role === Role.block || role === Role.class || role === Role.cases) && partners[i]! > i + 1)
        splits++
      this.splitsThrough[i] = splits
    }
    this.statements(0, count, depth)
  }

  /* ─── Tokens ─── */

  private is(i: number, text: string): boolean {
    const { starts, ends } = this.tokens
    return ends[i]! - starts[i]! === text.length && this.text.startsWith(text, starts[i])
  }

  private keyword(i: number): string {
    const { kinds, starts, ends } = this.tokens
    return kinds[i] === Kind.keyword ? this.text.slice(starts[i], ends[i]) : ''
  }

  private opens(i: number): boolean {
    return this.tokens.partners[i]! > i
  }

  /** The token after the bracket that closes this one, or the end of what it is in if there is none. */
  private past(open: number): number {
    const close = this.tokens.partners[open]!
    return this.tokens.partners[close] === open ? close + 1 : close
  }

  /** The next token that isn't inside brackets. */
  private skip(i: number): number {
    return this.opens(i) ? Math.max(i + 1, this.past(i)) : i + 1
  }

  /* ─── Lines ─── */

  private breakAt(i: number, depth: number): void {
    this.breaks[i] = depth
    this.lineStart = i
    this.lineDepth = depth
  }

  private column(i: number): number {
    return this.lineDepth * INDENT_WIDTH + this.starts[i]! - this.starts[this.lineStart]!
  }

  private isSplit(from: number, to: number): boolean {
    return to > from && this.splitsThrough[to - 1]! > this.splitsBefore[from]!
  }

  /** Whether all of it can go on the current line. */
  private fits(from: number, to: number): boolean {
    if (to <= from) return true
    return (
      !this.isSplit(from, to) && this.column(from) + this.ends[to - 1]! - this.starts[from]! <= this.width
    )
  }

  /* ─── Statements ─── */

  private statements(from: number, to: number, depth: number): void {
    for (let i = from; i < to;) {
      if (!this.is(i, ';')) this.breakAt(i, depth)
      i = Math.max(i + 1, this.statement(i, to, depth))
    }
  }

  /** Lays out a statement of which the first token has its place. Returns the token after it. */
  private statement(i: number, to: number, depth: number): number {
    if (i >= to || this.is(i, ';')) return i + 1
    if (this.tokens.roles[i] === Role.block && this.opens(i)) return this.block(i, depth)
    if (this.tokens.roles[i + 1] === Role.label) return this.statement(i + 2, to, depth)
    switch (this.keyword(i)) {
      case 'if':
        return this.conditional(i, to, depth)
      case 'for':
      case 'while':
      case 'with':
        return this.body(this.head(i + 1, to, depth), to, depth)
      case 'switch':
        return this.bodyOf(this.head(i + 1, to, depth), to, depth)
      case 'do':
        return this.repeated(i, to, depth)
      case 'try':
        return this.guarded(i, to, depth)
      case 'function':
      case 'class':
        return this.definition(i, to, depth)
      case 'async':
        if (this.keyword(i + 1) === 'function') return this.definition(i, to, depth)
        break
      case 'export':
      case 'default':
        if (this.keyword(i + 1)) return this.statement(i + 1, to, depth)
    }
    return this.simple(i, to, depth)
  }

  /** The brackets that `if`, `for` and the like have. */
  private head(i: number, to: number, depth: number): number {
    while (i < to && !this.opens(i)) i++
    if (i >= to) return to
    this.group(i, depth)
    return this.past(i)
  }

  private block(open: number, depth: number): number {
    const close = this.tokens.partners[open]!
    if (close > open + 1 || this.hasComments(close)) {
      this.statements(open + 1, close, depth + 1)
      this.breakAt(close, depth)
    }
    return this.past(open)
  }

  private hasComments(i: number): boolean {
    return this.tokens.comments[i + 1]! > this.tokens.comments[i]!
  }

  /** What a condition or loop applies to: a block, or a statement on the same line or the next. */
  private body(i: number, to: number, depth: number): number {
    if (i >= to) return to
    if (this.tokens.roles[i] === Role.block || this.is(i, ';')) return this.statement(i, to, depth)
    const isSimple = !COMPOUND.has(this.keyword(i)) && this.tokens.roles[i + 1] !== Role.label
    if (isSimple && this.fits(i, this.end(i, to))) return this.end(i, to)
    this.breakAt(i, depth + 1)
    return this.statement(i, to, depth + 1)
  }

  /** Puts a word such as `else` on the line of the bracket before it, or on the next one. */
  private follow(i: number, depth: number): void {
    if (this.tokens.roles[i - 1] !== Role.block || this.hasComments(i)) this.breakAt(i, depth)
  }

  private conditional(i: number, to: number, depth: number): number {
    for (;;) {
      const next = this.body(this.head(i + 1, to, depth), to, depth)
      if (next >= to || this.keyword(next) !== 'else') return next
      this.follow(next, depth)
      if (this.keyword(next + 1) !== 'if') return this.body(next + 1, to, depth)
      i = next + 1
    }
  }

  private repeated(i: number, to: number, depth: number): number {
    const loop = this.body(i + 1, to, depth)
    if (loop >= to || this.keyword(loop) !== 'while') return loop
    this.follow(loop, depth)
    const next = this.head(loop + 1, to, depth)
    return next < to && this.is(next, ';') ? next + 1 : next
  }

  private guarded(i: number, to: number, depth: number): number {
    let next = this.body(i + 1, to, depth)
    while (next < to && (this.keyword(next) === 'catch' || this.keyword(next) === 'finally')) {
      this.follow(next, depth)
      const hasBinding = this.is(next + 1, '(')
      next = this.body(hasBinding ? this.head(next + 1, to, depth) : next + 1, to, depth)
    }
    return next
  }

  /** The braces that something ends with, laid out for what they hold. */
  private bodyOf(i: number, to: number, depth: number): number {
    if (i >= to || !this.opens(i)) return i
    this.group(i, depth)
    return this.past(i)
  }

  private definition(i: number, to: number, depth: number): number {
    for (; i < to; i = this.skip(i)) {
      const role = this.tokens.roles[i]
      if (role === Role.block || role === Role.class) return this.bodyOf(i, to, depth)
      if (this.opens(i)) this.group(i, depth)
    }
    return to
  }

  /** Where a statement without others in it ends: past its semicolon, or before what can't be part of it. */
  private end(i: number, to: number): number {
    for (let next = i; next < to; next = this.skip(next)) {
      if (this.is(next, ';')) return next + 1
      if (next > i && this.endsBefore(next)) return next
    }
    return to
  }

  /** Whether a semicolon is implied by the line break before a token. */
  private endsBefore(i: number): boolean {
    if (!this.wasBroken[i]) return false
    const { kinds, roles } = this.tokens
    const before = kinds[i - 1]
    const role = roles[i - 1]!
    const isComplete =
      before === Kind.punctuator
        ? role === Role.postfix || (role >= Role.block && !this.opens(i - 1))
        : before === Kind.keyword
          ? RESTRICTED.has(this.keyword(i - 1))
          : role !== Role.template
    if (!isComplete) return false
    if (kinds[i] === Kind.keyword) return !INFIX.has(this.keyword(i))
    if (kinds[i] === Kind.template) return false
    if (kinds[i] !== Kind.punctuator) return true
    return roles[i] === Role.prefix || roles[i] === Role.star || this.is(i, '{')
  }

  private simple(i: number, to: number, depth: number): number {
    const next = this.end(i, to)
    const last = this.is(next - 1, ';') ? next - 1 : next
    const keyword = this.keyword(i)
    if (DECLARATIONS.has(keyword)) this.expression(i + 1, last, depth, depth + 1)
    else if (keyword === 'return' || keyword === 'throw') this.expression(i + 1, last, depth, depth + 1)
    else this.expression(i, last, depth, depth)
    return next
  }

  private members(open: number, depth: number): void {
    const { partners, roles } = this.tokens
    const close = partners[open]!
    for (let i = open + 1; i < close;) {
      if (this.is(i, ';')) {
        i++
        continue
      }
      this.breakAt(i, depth + 1)
      const from = i
      let value = -1
      let next = i
      for (; next < close; next = this.skip(next)) {
        if (this.is(next, ';')) break
        if (next > from && this.endsBefore(next)) break
        if (value < 0 && roles[next] === Role.assign) value = next + 1
        if (value < 0 && roles[next] === Role.block) break
      }
      if (next < close && roles[next] === Role.block) {
        this.inPlace(from, next, depth + 1)
        i = Math.max(next + 1, this.block(next, depth + 1))
      } else {
        this.expression(from, next, depth + 1, depth + 2)
        i = next < close && this.is(next, ';') ? next + 1 : next
      }
    }
    this.breakAt(close, depth)
  }

  private cases(open: number, depth: number): void {
    const { partners, roles } = this.tokens
    const close = partners[open]!
    for (let i = open + 1; i < close;) {
      this.breakAt(i, depth + 1)
      while (i < close && roles[i] !== Role.label) {
        if (this.opens(i)) this.group(i, depth + 1)
        i = this.skip(i)
      }
      i++
      if (i < close && roles[i] === Role.block) i = this.block(i, depth + 1)
      while (i < close && this.keyword(i) !== 'case' && this.keyword(i) !== 'default') {
        if (!this.is(i, ';')) this.breakAt(i, depth + 2)
        i = Math.max(i + 1, this.statement(i, close, depth + 2))
      }
    }
    this.breakAt(close, depth)
  }

  /* ─── Expressions ─── */

  /** Splits at what separates, leaving out the separators. */
  private split(from: number, to: number, isSeparator: (i: number) => boolean): Span[] {
    const spans: Span[] = []
    let start = from
    for (let i = from; i < to; i = this.skip(i)) {
      if (!isSeparator(i)) continue
      spans.push({ from: start, to: i })
      start = i + 1
    }
    spans.push({ from: start, to })
    return spans
  }

  private readonly isComma = (i: number) =>
    this.tokens.kinds[i] === Kind.punctuator && this.text[this.tokens.starts[i]!] === ','

  private readonly byComma = (from: number, to: number) => this.split(from, to, this.isComma)

  /**
   * Splits what doesn't fit on the current line, at whatever binds the least. The lines it goes on
   * with are a level deeper, or as deep as asked for when it is a sequence of expressions.
   */
  private expression(from: number, to: number, depth: number, sequenceDepth = depth + 1): void {
    if (this.fits(from, to)) return
    const items = this.byComma(from, to)
    if (items.length > 1) {
      items.forEach((item, i) => {
        if (i && item.from < item.to) this.breakAt(item.from, sequenceDepth)
        this.expression(item.from, item.to, sequenceDepth)
      })
      return
    }

    const { roles } = this.tokens
    let binding = Infinity
    for (let i = from; i < to; i = this.skip(i)) {
      const role = roles[i]
      if (role === Role.assign || role === Role.arrow || role === Role.key) {
        this.inPlace(from, i, depth)
        if (role === Role.arrow) return this.expression(i + 1, to, depth)
        return this.assigned(i + 1, to, depth)
      }
      if (role === Role.question) return this.choice(from, to, depth)
      binding = Math.min(binding, this.precedence(i))
    }
    if (binding < Infinity) this.operation(from, to, depth, binding)
    else this.chain(from, to, depth)
  }

  /** What comes after `a =` or `a:`. */
  private assigned(from: number, to: number, depth: number): void {
    if (this.fits(from, to)) return
    const targets = this.targets(from, to)
    const value = targets.at(-1)
    if (value !== undefined) {
      // a = b = c
      if (this.fits(from, value) && !this.isSolid(value, to)) return this.expression(value, to, depth)
      for (const target of [from, ...targets]) this.breakAt(target, depth + 1)
      return this.expression(value, to, depth + 1)
    }
    const width = this.ends[to - 1]! - this.starts[from]! + (depth + 1) * INDENT_WIDTH
    if (width <= this.width && this.isSolid(from, to)) return this.breakAt(from, depth + 1)
    this.expression(from, to, depth)
  }

  /** What is assigned to at the start of an expression, by what comes after each `=`. */
  private targets(from: number, to: number): number[] {
    const targets: number[] = []
    for (let i = from; i < to && !this.separates(i); i = this.skip(i))
      if (this.tokens.roles[i] === Role.assign) targets.push(i + 1)
    return targets
  }

  /** Whether there is nowhere to split something, such as a long name or text. */
  private isSolid(from: number, to: number): boolean {
    for (let i = from; i < to; i++) if (this.opens(i) || this.separates(i)) return false
    return true
  }

  private separates(i: number): boolean {
    const role = this.tokens.roles[i]
    return role === Role.arrow || role === Role.question || this.precedence(i) < Infinity
  }

  private precedence(i: number): number {
    const { kinds, roles, starts, ends } = this.tokens
    if (roles[i] !== Role.binary && kinds[i] !== Kind.keyword) return Infinity
    return PRECEDENCE[this.text.slice(starts[i], ends[i])] ?? Infinity
  }

  /** Each outcome of `a ? b : c` on a line of its own. One after another isn't deeper than the first. */
  private choice(from: number, to: number, depth: number): void {
    const { roles } = this.tokens
    let level = 0
    let start = from
    let startDepth = depth
    for (let i = from; i < to; i = this.skip(i)) {
      if (roles[i] !== Role.question && roles[i] !== Role.alternative) continue
      this.expression(start, i, startDepth)
      if (roles[i] === Role.question) level++
      startDepth = depth + Math.max(1, level)
      this.breakAt(i, startDepth)
      if (roles[i] === Role.alternative) level--
      start = i + 1
    }
    this.expression(start, to, startDepth)
  }

  private operation(from: number, to: number, depth: number, binding: number): void {
    const parts = this.split(from, to, (i) => this.precedence(i) === binding)
    const last = parts.at(-1)!
    // Only the last part is long: a && b && (…)
    if (this.hugs(last) && this.fits(from, last.from)) return this.expression(last.from, last.to, depth)
    parts.forEach((part, i) => {
      if (i) this.breakAt(part.from, depth + 1)
      this.expression(part.from, part.to, i ? depth + 1 : depth)
    })
  }

  /** A value with everything that is called on it or taken from it. */
  private chain(from: number, to: number, depth: number): void {
    const { kinds, roles } = this.tokens
    const links: number[] = []
    let dot = -1
    for (let i = from; i < to; i = this.skip(i)) {
      if (kinds[i] === Kind.punctuator && (this.is(i, '.') || this.is(i, '?.'))) {
        if (dot < 0) dot = i
      } else if (roles[i] === Role.call && dot >= 0) {
        links.push(dot)
        dot = -1
      }
    }
    if (links.length < CHAINED_CALLS) return this.inPlace(from, to, depth)

    const [first = to] = links
    const isShort = first === from + 1 && this.ends[from]! - this.starts[from]! <= SHORT_NAME
    if (isShort) links.shift()
    this.inPlace(from, links[0]!, depth)
    links.forEach((link, i) => {
      this.breakAt(link, depth + 1)
      this.inPlace(link, links[i + 1] ?? to, depth + 1)
    })
  }

  /** Splits nothing but what is in brackets. */
  private inPlace(from: number, to: number, depth: number): void {
    for (let i = from; i < to; i = this.skip(i)) if (this.opens(i)) this.group(i, depth)
  }

  /** Whether something can start on the current line and still be easy to read when it is split. */
  private hugs({ from, to }: Span): boolean {
    if (to <= from) return false
    const { kinds, roles, partners } = this.tokens
    const last = to - 1
    const start = roles[last]! >= Role.block && partners[last]! < last ? partners[last]! : -1
    if (start >= from && (roles[start] === Role.block || roles[start] === Role.class)) return true
    const isWhole = start === from || (start === from + 1 && roles[from] === Role.prefix)
    if (isWhole) return true
    if (from === last && kinds[last] === Kind.template) return true
    for (let i = from; i < to; i = this.skip(i)) if (roles[i] === Role.arrow) return true
    return false
  }

  /** Whether something ends with a function body, possibly in brackets of its own. */
  private isFunction({ from, to }: Span): boolean {
    const { roles } = this.tokens
    while (roles[from] === Role.group && this.past(from) === to) {
      from++
      to--
    }
    return to > from && roles[to - 1] === Role.block
  }

  /** Code in a template string only starts new lines for the statements of a function. */
  private interpolation(from: number, to: number, depth: number): void {
    const { width } = this
    this.width = Infinity
    this.expression(from, to, depth)
    this.width = width
  }

  /** Lays out what is in brackets, up to and including the closing one. */
  private group(open: number, depth: number): void {
    const { partners, roles } = this.tokens
    const role = roles[open]
    const close = partners[open]!
    if (close <= open + 1 && !this.hasComments(close)) return
    if (role === Role.block) return void this.block(open, depth)
    if (role === Role.class) return this.members(open, depth)
    if (role === Role.cases) return this.cases(open, depth)
    if (this.fits(open, close + 1)) return
    if (role === Role.template) return this.interpolation(open + 1, close, depth)

    const clauses = role === Role.head ? this.split(open + 1, close, (i) => this.is(i, ';')) : []
    const items = clauses.length > 1 ? clauses : this.byComma(open + 1, close)
    const first = items[0]!
    const last = items.at(-1)!
    if (role !== Role.object) {
      if (items.length === 1 && this.hugs(first)) return this.expression(first.from, first.to, depth)
      if (role === Role.call && items.length > 1) {
        // foo(a, b, function () {…})
        if (this.hugs(last) && this.fits(open, last.from)) return this.expression(last.from, last.to, depth)
        // foo(function () {…}, a, b)
        const isShort = this.ends[close - 1]! - this.ends[first.to - 1]! < LINE_WIDTH / 2
        if (this.isFunction(first) && isShort && !this.isSplit(first.to, close))
          return this.expression(first.from, first.to, depth)
      }
    }

    const fills = role === Role.array && items.every((item) => this.isShortItem(item))
    items.forEach((item, i) => {
      if (item.from >= item.to) return
      // The comma that comes after it is on the same line.
      if (!fills || !i || !this.fits(item.from, item.to + 1)) this.breakAt(item.from, depth + 1)
      if (!fills) this.expression(item.from, item.to, depth + 1)
    })
    this.breakAt(close, depth)
  }

  private isShortItem({ from, to }: Span): boolean {
    return to <= from || (!this.isSplit(from, to) && this.ends[to - 1]! - this.starts[from]! <= SHORT_ITEM)
  }
}

const isInlineComment = (text: string, start: number, end: number) =>
  text.startsWith('/*', start) && !text.slice(start, end).includes('\n')

/** Whether there is a space between a token and the one before it when they are on the same line. */
function needsSpace(text: string, tokens: ScriptTokens, i: number): boolean {
  const { kinds, roles, starts, ends, partners } = tokens
  if (i === 0 || i === tokens.count) return false
  const last = i - 1
  const kind = kinds[i]
  const role = roles[i]
  const char = text[starts[i]!]
  const lastRole = roles[last]
  const lastChar = text[ends[last]! - 1]
  const word = (at: number) => (kinds[at] === Kind.keyword ? text.slice(starts[at], ends[at]) : '')

  // `- -a` isn't the same as `--a`.
  if (lastRole === Role.prefix) return (char === '+' || char === '-') && char === lastChar
  // Only braces have some room for what is in them.
  if (partners[last]! > last) return lastRole === Role.object && partners[last] !== i
  if (partners[i]! >= 0 && partners[i]! < i) return role === Role.object
  if (lastRole === Role.star) return /^(?:function|yield|import|export)$/.test(word(i - 2))
  if (kinds[last] === Kind.punctuator && lastRole === Role.none && lastChar === '.') return false
  if (kind === Kind.template) {
    const isTagged = kinds[last] === Kind.name || lastChar === ')' || lastChar === ']' || lastChar === '`'
    return char === '`' && !isTagged
  }
  if (kind !== Kind.punctuator) return true

  switch (role) {
    case Role.none:
      // `1 .toFixed()` isn't the same as `1.toFixed()`.
      return char === '.' && kinds[last] === Kind.number && starts[i]! > ends[last]!
    case Role.postfix:
    case Role.key:
    case Role.label:
    case Role.index:
      return false
    case Role.call:
      return word(last) === 'async'
    case Role.group:
    case Role.array:
      return lastChar !== '}'
    case Role.star:
      return !/^(?:function|yield)$/.test(word(last))
    default:
      return true
  }
}

/** The lines of a comment such as this one move along with its first line. */
function alignComment(comment: string, depth: number): string {
  if (!/^\/\*[^\n]*(?:\n\s*\*[^\n]*)+$/.test(comment)) return comment
  return comment.replace(/\n\s*\*/g, `\n${indentation(depth)} *`)
}

function print(text: string, tokens: ScriptTokens, breaks: Int32Array, firstDepth: number): string {
  const { count, starts, ends, lines, partners } = tokens
  const { comments, commentStarts, commentEnds, commentLines } = tokens
  let out = ''
  let depth = firstDepth
  /** Starts a line, below an empty one if there was one in that place. */
  const newLine = (sourceLines: number, isFirst = false) => {
    if (out) out += (sourceLines > 1 && !isFirst ? '\n\n' : '\n') + indentation(depth)
  }

  for (let i = 0; i <= count; i++) {
    const isFirst = i > 0 && partners[i - 1]! > i - 1
    const isLast = partners[i]! >= 0 && partners[i]! < i
    const startsLine = breaks[i]! >= 0
    if (startsLine) depth = breaks[i]!
    let mustBreak = false

    for (let c = comments[i]!; c < comments[i + 1]!; c++) {
      const comment = text.slice(commentStarts[c], commentEnds[c])
      const isInline = isInlineComment(text, commentStarts[c]!, commentEnds[c]!)
      // What is before a closing bracket belongs to what is in it.
      if (startsLine && isLast) depth = breaks[i]! + 1
      // With code after it on the same line, a comment is about that, not about what is before it.
      const linesAfter = c + 1 < comments[i + 1]! ? commentLines[c + 1]! : lines[i]!
      const isLeading = startsLine && i < count && linesAfter === 0 && comment.startsWith('/*')
      if (commentLines[c]! > 0 || mustBreak || isLeading)
        newLine(commentLines[c]!, isFirst && c === comments[i])
      else if (out) out += ' '
      out += alignComment(comment, depth)
      mustBreak = !isInline
      if (startsLine) depth = breaks[i]!
    }

    if (i === count) break
    if (startsLine || mustBreak) newLine(lines[i]!, isFirst || isLast)
    else if (comments[i + 1]! > comments[i]! || needsSpace(text, tokens, i)) out += ' '
    out += text.slice(starts[i], ends[i])
  }
  return out
}

/**
 * Spreads a script over lines, the first of which isn't indented yet. Only the space between tokens
 * changes, so what it does stays the same.
 */
export function formatScript(text: string, { from = 0, to = text.length, depth = 0 } = {}): string {
  const tokens = lexScript(text, from, to)
  return print(text, tokens, new ScriptLayout(text, tokens, depth).breaks, depth)
}
