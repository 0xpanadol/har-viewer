export type TokenKind = 'comment' | 'string' | 'number' | 'name' | 'variable' | 'directive' | 'punctuator'

export interface Token {
  kind: TokenKind
  text: string
  start: number
  end: number
}

const TOKEN =
  /#.*|"""(?:\\"""|[^])*?(?:"""|$)|"(?:[^"\\\n]|\\.)*"?|-?\d+(?:\.\d+)?(?:e[-+]?\d+)?|[$@]?[a-z_]\w*|\.\.\.|[^\s,\uFEFF]/gi

const KINDS: Record<string, TokenKind> = { '#': 'comment', '"': 'string', $: 'variable', '@': 'directive' }

function kindOf(token: string): TokenKind {
  if (/^[a-z_]/i.test(token)) return 'name'
  if (/^-?\d/.test(token)) return 'number'
  return KINDS[token[0]!] ?? 'punctuator'
}

/** Goes through a GraphQL document. Commas mean as little there as white space, so they are left out. */
export function* readGraphQl(text: string): Generator<Token, void> {
  for (const { 0: token, index } of text.matchAll(TOKEN)) {
    yield { kind: kindOf(token), text: token, start: index, end: index + token.length }
  }
}
