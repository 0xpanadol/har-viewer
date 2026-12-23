import { describe, expect, it } from 'vitest'
import type { Language } from '@/lib/code/scan'
import { isMinified, needsFormatting, prepareSource, type SourceLayout } from './source'

const prepare = (text: string, language: Language, layout: SourceLayout = 'formatted') =>
  prepareSource({ text, language, layout })

describe('isMinified', () => {
  it('goes by how long lines are on average', () => {
    expect(isMinified('a();'.repeat(100))).toBe(true)
    expect(isMinified(`/* a\nb\nc */\n${'a();'.repeat(1000)}`)).toBe(true)
    expect(isMinified('a();\n'.repeat(1000))).toBe(false)
    expect(isMinified(`${'a();\n'.repeat(99)}x = "${'y'.repeat(5000)}"`)).toBe(false)
    expect(isMinified('a()')).toBe(false)
    expect(isMinified('')).toBe(false)
  })
})

describe('needsFormatting', () => {
  it('is true for any JSON, for minified code, and never for plain text', () => {
    const long = 'a '.repeat(200)
    expect(needsFormatting('{}', 'json')).toBe(true)
    expect(needsFormatting(long, 'js')).toBe(true)
    expect(needsFormatting('a()', 'js')).toBe(false)
    expect(needsFormatting(long, 'text')).toBe(false)
  })
})

describe('prepareSource', () => {
  it('lays out code by its language', () => {
    expect(prepare('a();b()', 'js')).toMatchObject({ text: 'a();\nb()', formatted: true, cut: false })
    expect(prepare('a{b:c}', 'css').text).toBe('a {\n  b: c\n}')
    expect(prepare('<ul><li>a</li></ul>', 'html').text).toBe('<ul>\n  <li>a</li>\n</ul>')
    expect(prepare('<a><b/></a>', 'xml').text).toBe('<a>\n  <b />\n</a>')
    expect(prepare('{a{b}}', 'graphql').text).toBe('{\n  a {\n    b\n  }\n}')
    expect(prepare('a();b()', 'text')).toMatchObject({ text: 'a();b()', formatted: false })
  })

  it('spreads JSON out, in order and with text as lines if it is to be compared', () => {
    const json = '{"b":1.10,"a":"x\\ny"}'
    expect(prepare(json, 'json').text).toBe('{\n  "b": 1.10,\n  "a": "x\\ny"\n}')
    expect(prepare(json, 'json', 'comparable').text).toBe('{\n  "b": 1.10,\n  "a": "x\n    y"\n}')
    expect(prepare(json, 'json', 'sorted').text).toBe('{\n  "a": "x\n    y",\n  "b": 1.10\n}')
    expect(prepare('{"a":[1', 'json').text).toBe('{\n  "a": [\n    1')
  })

  it('has one kind of line break in text as it was sent', () => {
    const { text, lines, formatted } = prepare('a\r\nb\nc\rd', 'js', 'original')
    expect([text, [...lines], formatted]).toEqual(['a\nb\nc\nd', [0, 2, 4, 6, 8], false])
  })

  it('leaves queries as they are when they aren’t valid', () => {
    expect(prepare('{a{b}', 'graphql')).toMatchObject({ text: '{a{b}', formatted: false })
  })

  it('leaves text as it is when it is nested too deeply', () => {
    const nested = (open: string, close: string) => open.repeat(50_000) + close.repeat(50_000)
    const texts: Array<[string, Language]> = [
      [nested('[', ']'), 'json'],
      [nested('{"a":', '}'), 'json'],
      [nested('(', ')'), 'js'],
      [nested('a{', '}'), 'css'],
      [nested('<a>', '</a>'), 'xml'],
      [nested('<div>', '</div>'), 'html'],
      [nested('{a', '}'), 'graphql'],
    ]
    for (const [text, language] of texts)
      expect(prepare(text, language).formatted, `${language} ${text.slice(0, 5)}`).toBe(false)
  })
})
