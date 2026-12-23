import { describe, expect, it } from 'vitest'
import { linesOf } from './blocks'
import { Color, colorRuns, scanCode, type Language } from './scan'

const colorize = (text: string, language: Language) => scanCode(linesOf(text), language).colors

const NAMES = Object.keys(Color)

/** The colored parts of a text, such as `key "a"`. */
function colored(text: string, language: Language): string[] {
  const runs = colorRuns(colorize(text, language), 0, text.length)
  expect(runs.map(({ start, end }) => text.slice(start, end)).join('')).toBe(text)
  return runs.flatMap(({ start, end, color }) =>
    color === Color.plain ? [] : `${NAMES[color]} ${text.slice(start, end)}`,
  )
}

describe('colorize', () => {
  it('knows JSON, also when it is cut off', () => {
    expect(colored('{"a": [-1.5e3, true, "b\\"\nc"], "d', 'json')).toEqual([
      'punct {',
      'key "a"',
      'punct :',
      'punct [',
      'number -1.5e3',
      'punct ,',
      'literal true',
      'punct ,',
      'string "b\\"\nc"',
      'punct ],',
      'string "d',
    ])
  })

  it('knows scripts', () => {
    expect(colored('const a = b(1) // c', 'js')).toEqual([
      'literal const',
      'key b',
      'number 1',
      'comment // c',
    ])
    expect(colored('/* a\nb */ `c${null}d` / /e/g', 'js')).toEqual([
      'comment /* a\nb */',
      'string `c${',
      'literal null',
      'string }d`',
      'attr /e/g',
    ])
  })

  it('knows styles', () => {
    expect(
      colored('/* a */ @media (min-width: 1px) { b:hover { --c: "d" !important; color: #fff } }', 'css'),
    ).toEqual([
      'comment /* a */',
      'literal @media',
      'number 1px',
      'tag b:hover',
      'key --c',
      'string "d"',
      'literal !important',
      'key color',
      'number #fff',
    ])
  })

  it('knows markup, with the scripts and styles in it', () => {
    expect(colored('<!-- a --><p class="b" hidden>c &amp; d</p>', 'html')).toEqual([
      'comment <!-- a -->',
      'tag <p',
      'attr class',
      'punct =',
      'string "b"',
      'attr hidden',
      'tag >',
      'literal &amp;',
      'tag </p>',
    ])
    expect(colored('<script>let a</script><style>b{c:1}</style>', 'html')).toEqual([
      'tag <script>',
      'literal let',
      'tag </script><style>b',
      'key c',
      'number 1',
      'tag </style>',
    ])
  })

  it('knows GraphQL', () => {
    expect(
      colored('query Q($a: [In!] = NONE) { b: c(d: RED, e: $a) @f { ... on G { h } } } # i', 'graphql'),
    ).toEqual([
      'literal query',
      'key Q',
      'punct (',
      'attr $a',
      'punct :',
      'punct [',
      'tag In',
      'punct !]',
      'punct =',
      'literal NONE',
      'punct )',
      'punct {',
      'key b',
      'punct :',
      'punct (',
      'key d',
      'punct :',
      'literal RED',
      'key e',
      'punct :',
      'attr $a',
      'punct )',
      'attr @f',
      'punct {',
      'punct ...',
      'literal on',
      'tag G',
      'punct {',
      'punct }',
      'punct }',
      'punct }',
      'comment # i',
    ])
    expect(colored('type A implements B {}', 'graphql')).toEqual([
      'literal type',
      'key A',
      'literal implements',
      'tag B',
      'punct {}',
    ])
  })

  it('leaves other text plain', () => {
    expect(colored('const a = "b"', 'text')).toEqual([])
    expect(colored('', 'js')).toEqual([])
  })
})

describe('colorRuns', () => {
  it('has the colors of part of a text', () => {
    const colors = colorize('{"abc": 1}', 'json')
    expect(colorRuns(colors, 3, 8)).toEqual([
      { start: 3, end: 6, color: Color.key },
      { start: 6, end: 7, color: Color.punct },
      { start: 7, end: 8, color: Color.plain },
    ])
    expect(colorRuns(colors, 4, 4)).toEqual([])
  })
})
