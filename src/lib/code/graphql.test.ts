import { describe, expect, it } from 'vitest'
import { formatGraphQl } from './graphql'
import { readGraphQl } from './graphql-lexer'

const tokens = (text: string) => Array.from(readGraphQl(text), (token) => token.text)

function format(query: string): string {
  const formatted = formatGraphQl(query)
  expect(tokens(formatted)).toEqual(tokens(query))
  expect(formatGraphQl(formatted)).toBe(formatted)
  return formatted
}

describe('formatGraphQl', () => {
  it('gives every field a line', () => {
    expect(
      format(
        'query Q($a:Int!=1,$b:[ID!]!){me:user(id:$a,in:{x:[1,"y,"],z:{}}){id,...F,...on Admin@include(if:$b){role}}}',
      ),
    ).toBe(`query Q($a: Int! = 1, $b: [ID!]!) {
  me: user(id: $a, in: { x: [1, "y,"], z: {} }) {
    id
    ...F
    ... on Admin @include(if: $b) {
      role
    }
  }
}`)
  })

  it('keeps definitions apart', () => {
    expect(format('{a}fragment F on T{b}mutation{c}')).toBe(
      '{\n  a\n}\n\nfragment F on T {\n  b\n}\n\nmutation {\n  c\n}',
    )
  })

  it('splits up long lists', () => {
    const name = 'n'.repeat(30)
    expect(format(`query Q($${name}:Int,$b${name}:Int){a(x:{${name}:1,b${name}:[2,3]},y:"${name}")}`)).toBe(
      `query Q(
  $${name}: Int
  $b${name}: Int
) {
  a(
    x: {
      ${name}: 1
      b${name}: [2, 3]
    }
    y: "${name}"
  )
}`,
    )
  })

  it('leaves comments where they were', () => {
    const query = `# One
# Two
query Q { # three
  a # four
  # five
  b
} # six

# Seven
{
  c
}`
    expect(format(query)).toBe(query)
  })

  it.each([
    'type A { b: C }',
    'schema { query: Q }',
    '{ a',
    '{ a( }',
    '{ a(b: # c\n 1) }',
    '{ a } }',
    'shoes',
    '{ app="foo" }',
  ])('refuses %j', (text) => {
    expect(() => formatGraphQl(text)).toThrow(SyntaxError)
  })

  it('refuses what is nested too deeply', () => {
    expect(() => formatGraphQl('{a'.repeat(5000) + '}'.repeat(5000))).toThrow(RangeError)
    expect(() => formatGraphQl(`{a(b:${'['.repeat(100_000)}`)).toThrow(RangeError)
  })
})
