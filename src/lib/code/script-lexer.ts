/** What a token is. */
export const Kind = {
  name: 0,
  keyword: 1,
  /** `true`, `null`, `this` and the like. */
  literal: 2,
  number: 3,
  string: 4,
  regex: 5,
  /** A stretch of a template string up to a `${`, from a `}`, or both. Includes those delimiters. */
  template: 6,
  punctuator: 7,
} as const

/** What a punctuator does where it stands. */
export const Role = {
  none: 0,

  /** Belongs to what follows: `!a`, `-a`, `++a`, `...a`, `@a`. */
  prefix: 1,
  /** Belongs to what it follows: `a++`. */
  postfix: 2,
  binary: 3,
  assign: 4,
  arrow: 5,
  question: 6,
  /** The colon of `a ? b : c`. */
  alternative: 7,
  /** The colon of `{ a: b }`. */
  key: 8,
  /** The colon of `case a:`, `default:` and `label:`. */
  label: 9,
  /** Marks a generator, or stands for everything there is to import or export. */
  star: 10,

  // Brackets have the same role on both sides.
  /** Statements: a function body, or what an `if` applies to. */
  block: 11,
  /** An object, a destructuring pattern or a list of imports. */
  object: 12,
  class: 13,
  /** The body of a `switch`. */
  cases: 14,
  /** What an `if`, `for`, `while`, `switch` or `with` is about. */
  head: 15,
  call: 16,
  group: 17,
  array: 18,
  index: 19,
  /** A stretch of a template string that ends with `${`. */
  template: 20,
} as const

/**
 * The tokens of a script, one list per property. An empty token marks the end. Comments are kept
 * apart, since they can be anywhere without changing the meaning of what is around them.
 */
export interface ScriptTokens {
  /** Without the one that marks the end. */
  count: number
  kinds: number[]
  roles: number[]
  starts: number[]
  ends: number[]
  /** How many line breaks come right before it, so after any comment. */
  lines: number[]
  /**
   * Where the other bracket is, so that of an opening one is further on. What is never closed has
   * the token that its content ends before, which doesn't point back. Everything else has -1.
   */
  partners: number[]
  /** Which comment is the first one before it. They go on until the first one of the next token. */
  comments: number[]
  commentStarts: number[]
  commentEnds: number[]
  commentLines: number[]
}

const KEYWORDS = new Set(
  (
    'await break case catch class const continue debugger default delete do else enum export extends ' +
    'finally for function if import in instanceof let new return switch throw try typeof var void while ' +
    'with yield'
  ).split(' '),
)
const LITERALS = new Set('true false null undefined this super NaN Infinity'.split(' '))
/** Words that are only special before the name of a member. */
const MODIFIERS = new Set(['async', 'get', 'set', 'static', 'accessor'])
const HEADED = new Set(['if', 'for', 'while', 'switch', 'with'])
/** Words with a statement or block right after them. */
const LEADS_TO_STATEMENT = new Set(['else', 'do', 'try', 'finally', 'catch', 'static'])
const COMPARISONS = new Set(['==', '===', '!=', '!==', '<=', '>='])
const OPENING: Record<string, string> = { ')': '(', ']': '[', '}': '{' }

// All of these only match right where they are asked to.
const SPACE = /[\s\uFEFF]+/y
const COMMENT = /\/\/.*|\/\*[^]*?(?:\*\/|$)|<!--.*/y
/** Only comments at the start of a line, for the sake of very old pages and of command-line tools. */
const LINE_COMMENT = /-->.*|#!.*/y
const NAME =
  /(?:[\p{ID_Start}$_#]|\\u(?:[\da-f]{4}|\{[\da-f]+\}))(?:[\p{ID_Continue}$\u200C\u200D]|\\u(?:[\da-f]{4}|\{[\da-f]+\}))*/iuy
const NUMBER = /0[xob][\da-f_]+n?|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:e[+-]?[\d_]+)?n?/iy
/** A string without its closing quote stops at the end of the line. */
const STRING = /"(?:[^"\\\n\r]|\\(?:\r\n|[^]))*"?|'(?:[^'\\\n\r]|\\(?:\r\n|[^]))*'?/y
const TEMPLATE = /[`}](?:[^`\\$]|\\[^]|\$(?!\{))*(?:`|\$\{|$)/y
const REGEX = /\/(?:[^\\/[\n\r]|\\.|\[(?:[^\]\\\n\r]|\\.)*\])+\/[\w$]*/y
const PUNCTUATOR =
  />>>=|\.{3}|[=!]==|\*\*=|<<=|>>>|>>=|&&=|\|\|=|\?\?=|=>|\?\.(?!\d)|\+\+|--|&&|\|\||\?\?|<<|>>|\*\*|[-+*/%&|^=!<>]=|[^]/uy

const KEY_ENDS = /\s*[:(,}=;]/y
const KEY_FOLLOWS = /[ \t]*[\w$#"'[*\\\u0080-\uFFFF]/y
const BRACE_FOLLOWS = /\s*\{/y
const STRING_FOLLOWS = /\s*["']/y
const FUNCTION_FOLLOWS = /[ \t]+(?!of\b)[\w$\\\u0080-\uFFFF]/y

const LINE_BREAK = /\r\n|[\n\r\u2028\u2029]/g

/** An open bracket, with what is known about the code directly inside. */
interface Scope {
  start: number
  bracket: string
  role: number
  /** How many question marks still wait for their colon. */
  questions: number
  /** How many times `class` still waits for its body. */
  classes: number
}

const scopeOf = (start: number, bracket: string, role: number): Scope => ({
  start,
  bracket,
  role,
  questions: 0,
  classes: 0,
})

class ScriptLexer {
  readonly tokens: ScriptTokens = {
    count: 0,
    kinds: [],
    roles: [],
    starts: [],
    ends: [],
    lines: [],
    partners: [],
    comments: [],
    commentStarts: [],
    commentEnds: [],
    commentLines: [],
  }
  private readonly text: string
  private readonly to: number
  private at: number
  private lineBreaks = 0
  /** How many comments belong to tokens that are already there. */
  private placedComments = 0
  private scope = scopeOf(-1, '', Role.block)
  private readonly outer: Scope[] = []

  // What the last token was, and what it says about the next one.
  private last = ''
  private lastKind = -1
  private lastRole: number = Role.none
  /** Whether a value has to come next. If not, there is one that can be used or followed by another. */
  private expectsValue = true
  private startsStatement = true

  constructor(text: string, from: number, to: number) {
    this.text = text
    this.at = from
    this.to = to
  }

  run(): ScriptTokens {
    while (this.at < this.to) this.next()
    const { tokens } = this
    tokens.count = tokens.kinds.length
    this.add(Kind.punctuator, Role.none, this.to)
    tokens.comments.push(this.placedComments)
    for (const { start } of [...this.outer, this.scope]) if (start >= 0) tokens.partners[start] = tokens.count
    return tokens
  }

  private match(pattern: RegExp, at = this.at): number {
    pattern.lastIndex = at
    return pattern.test(this.text) ? Math.min(this.to, pattern.lastIndex) : -1
  }

  private add(kind: number, role: number, end: number): void {
    const { tokens } = this
    tokens.kinds.push(kind)
    tokens.roles.push(role)
    tokens.starts.push(this.at)
    tokens.ends.push(end)
    tokens.lines.push(this.lineBreaks)
    tokens.partners.push(-1)
    tokens.comments.push(this.placedComments)
    this.placedComments = tokens.commentStarts.length
    this.last = this.text.slice(this.at, end)
    this.lastKind = kind
    this.lastRole = role
    this.lineBreaks = 0
    this.at = end
  }

  private value(kind: number, end: number): void {
    this.add(kind, Role.none, end)
    this.expectsValue = false
    this.startsStatement = false
  }

  private next(): void {
    const { text, at } = this
    const space = this.match(SPACE)
    if (space > 0) {
      this.lineBreaks += text.slice(at, space).match(LINE_BREAK)?.length ?? 0
      this.at = space
      return
    }
    const char = text[at]!
    if (char === '/' || char === '<' || char === '-' || char === '#') {
      const startsLine = this.lineBreaks > 0 || !this.last
      const comment = Math.max(this.match(COMMENT), startsLine ? this.match(LINE_COMMENT) : -1)
      if (comment > 0) return this.comment(comment)
    }
    if (char === '`' || (char === '}' && this.scope.role === Role.template)) return this.template()
    if (char === '"' || char === "'") return this.value(Kind.string, this.match(STRING))

    const number = /[\d.]/.test(char) ? this.match(NUMBER) : -1
    if (number > 0) return this.value(Kind.number, number)
    const name = this.match(NAME)
    if (name > 0) return this.name(name)
    const regex = char === '/' && this.expectsValue ? this.match(REGEX) : -1
    if (regex > 0) return this.value(Kind.regex, regex)
    this.punctuator(this.match(PUNCTUATOR))
  }

  private comment(end: number): void {
    const { tokens } = this
    tokens.commentStarts.push(this.at)
    tokens.commentEnds.push(end)
    tokens.commentLines.push(this.lineBreaks)
    this.lineBreaks = 0
    this.at = end
  }

  private open(bracket: string, role: number): void {
    this.outer.push(this.scope)
    this.scope = scopeOf(this.tokens.kinds.length, bracket, role)
  }

  /** Closes the innermost bracket of this type, along with any inside it that were left open. */
  private close(bracket: string): Scope | undefined {
    if (this.scope.bracket !== bracket && !this.outer.some((scope) => scope.bracket === bracket)) return
    for (;;) {
      const closed = this.scope
      this.tokens.partners[closed.start] = this.tokens.kinds.length
      this.scope = this.outer.pop()!
      if (closed.bracket === bracket) return closed
    }
  }

  private template(): void {
    if (this.text[this.at] === '}') this.close('${')
    const end = this.match(TEMPLATE)
    const goesOn = end - this.at > 2 && this.text.startsWith('${', end - 2)
    if (goesOn) this.open('${', Role.template)
    this.add(Kind.template, goesOn ? Role.template : Role.none, end)
    this.expectsValue = goesOn
    this.startsStatement = false
  }

  private get followsModifier(): boolean {
    return this.lastRole === Role.star || (this.lastKind === Kind.keyword && MODIFIERS.has(this.last))
  }

  /** Whether the next word is the name of a member, or a modifier in front of it. */
  private get startsMember(): boolean {
    const { last } = this
    switch (this.scope.role) {
      case Role.object:
        return last === '{' || last === ',' || this.followsModifier
      case Role.class:
        return last === '{' || last === ';' || last === '}' || this.lineBreaks > 0 || this.followsModifier
      default:
        return false
    }
  }

  private nameKind(word: string, end: number): number {
    if (this.last === '.' || this.last === '?.') return Kind.name
    const isMember = this.startsMember
    if (isMember && this.match(KEY_ENDS, end) > 0) return Kind.name
    if (KEYWORDS.has(word)) return Kind.keyword
    if (LITERALS.has(word)) return Kind.literal
    const isKeyword =
      (isMember && MODIFIERS.has(word) && this.match(KEY_FOLLOWS, end) > 0) ||
      (word === 'static' && this.scope.role === Role.class && this.match(BRACE_FOLLOWS, end) > 0) ||
      (word === 'async' && this.match(FUNCTION_FOLLOWS, end) > 0) ||
      (word === 'of' && this.scope.role === Role.head && !this.expectsValue) ||
      (word === 'as' && (!this.expectsValue || this.lastRole === Role.star)) ||
      (word === 'from' && !this.expectsValue && this.match(STRING_FOLLOWS, end) > 0)
    return isKeyword ? Kind.keyword : Kind.name
  }

  private name(end: number): void {
    const word = this.text.slice(this.at, end)
    const kind = this.nameKind(word, end)
    if (kind !== Kind.keyword) return this.value(kind, end)
    if (word === 'class') this.scope.classes++
    this.add(kind, Role.none, end)
    this.expectsValue = true
    this.startsStatement = LEADS_TO_STATEMENT.has(word)
  }

  /** What an operator leads to: another value, unless it says otherwise. */
  private operator(role: number, end: number, expectsValue = true): void {
    this.add(Kind.punctuator, role, end)
    this.expectsValue = expectsValue
    this.startsStatement = role === Role.label
  }

  private openingRole(bracket: string): number {
    const { tokens, last } = this
    const followsValue = !this.expectsValue || last === '?.' || last === 'import'
    if (bracket === '[') return followsValue ? Role.index : Role.array
    if (bracket === '(') {
      const isHead = HEADED.has(last) || (last === 'await' && this.isToken(tokens.kinds.length - 2, 'for'))
      if (isHead && this.lastKind === Kind.keyword) return Role.head
      return followsValue ? Role.call : Role.group
    }
    if (this.scope.classes > 0) {
      this.scope.classes--
      return Role.class
    }
    if (this.lastRole === Role.head && this.isToken(tokens.partners.at(-1)! - 1, 'switch')) return Role.cases
    return this.startsStatement || !this.expectsValue || last === '=>' ? Role.block : Role.object
  }

  private isToken(index: number, text: string): boolean {
    const { starts, ends } = this.tokens
    return index >= 0 && this.text.slice(starts[index], ends[index]) === text
  }

  private closing(bracket: string, end: number): void {
    const { tokens } = this
    const scope = this.close(bracket)
    const role = scope?.role ?? Role.none
    this.add(Kind.punctuator, role, end)
    if (scope) tokens.partners[tokens.kinds.length - 1] = scope.start
    // A function or class is as good as over as well: nobody divides one.
    this.startsStatement =
      role === Role.block || role === Role.class || role === Role.cases || role === Role.head
    this.expectsValue = this.startsStatement
  }

  private punctuator(end: number): void {
    const { expectsValue, scope } = this
    const text = this.text.slice(this.at, end)
    switch (text) {
      case '{':
      case '(':
      case '[': {
        const role = this.openingRole(text)
        this.open(text, role)
        this.operator(role, end)
        this.startsStatement = role === Role.block
        return
      }
      case '}':
      case ')':
      case ']':
        return this.closing(OPENING[text]!, end)
      case ';':
        scope.questions = 0
        this.operator(Role.none, end)
        this.startsStatement = scope.role !== Role.head
        return
      case ',':
      case '.':
      case '?.':
        return this.operator(Role.none, end)
      case '?':
        scope.questions++
        return this.operator(Role.question, end)
      case ':':
        if (scope.questions > 0) {
          scope.questions--
          return this.operator(Role.alternative, end)
        }
        return this.operator(
          scope.role === Role.block || scope.role === Role.cases ? Role.label : Role.key,
          end,
        )
      case '=>': {
        const { kinds, partners } = this.tokens
        const before = this.last === ')' ? partners.at(-1)! - 1 : -1
        if (this.isToken(before, 'async')) kinds[before] = Kind.keyword
        return this.operator(Role.arrow, end)
      }
      case '!':
      case '~':
      case '@':
      case '...':
        return this.operator(Role.prefix, end)
      case '+':
      case '-':
        return this.operator(expectsValue ? Role.prefix : Role.binary, end)
      case '++':
      case '--':
        return expectsValue || this.lineBreaks > 0
          ? this.operator(Role.prefix, end)
          : this.operator(Role.postfix, end, false)
      case '*':
        if (!expectsValue) return this.operator(Role.binary, end)
        return this.operator(Role.star, end, this.last !== 'import' && this.last !== 'export')
      default:
        this.operator(text.endsWith('=') && !COMPARISONS.has(text) ? Role.assign : Role.binary, end)
    }
  }
}

/**
 * Splits a script into tokens. Nothing is ever rejected: what is wrong or missing, such as the rest
 * of a body that was cut off, still ends up in a token.
 */
export function lexScript(text: string, from = 0, to = text.length): ScriptTokens {
  return new ScriptLexer(text, from, to).run()
}
