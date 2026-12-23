import { describe, expect, it } from 'vitest'
import { linesOf } from './blocks'
import { foldAll, foldsAround, NO_FOLDS } from './folds'
import { scanCode, type Language } from './scan'

/**
 * What can be folded in a text, such as `1-3 }`: the line that stays, the last one below it, and what
 * that one starts with if it closes the rest. Lines count from 1.
 */
function folds(language: Language, text: string): string[] {
  const source = linesOf(text)
  const { ends, closed } = scanCode(source, language).folds
  return [...ends].flatMap((end, line) => {
    if (!end) return []
    const closer = closed[line] ? ` ${text.slice(source.lines[end]).trimStart()[0]}` : ''
    return `${line + 1}-${end + 1}${closer}`
  })
}

describe('what can be folded', () => {
  it('goes by the brackets in JSON', () => {
    expect(folds('json', '{\n  "a": [\n    1\n  ],\n  "b{": {}\n}')).toEqual(['1-6 }', '2-4 ]'])
    expect(folds('json', '[{\n"a": 1\n}, {\n"b": 2\n}]\n')).toEqual(['1-2', '3-5 }'])
  })

  it('goes on to the end when the rest is missing', () => {
    expect(folds('json', '{\n  "a": [\n    1,\n    2\n\n')).toEqual(['1-4', '2-4'])
    expect(folds('js', 'a(\nb {\n')).toEqual(['1-2'])
  })

  it('goes by the brackets and comments in scripts', () => {
    const text =
      '/*\n a\n */\nif (a) {\n  "}"\n} else {\n  // }\n}\n/* a\n b\n c */\nd(function () {\n  e\n})'
    expect(folds('js', text)).toEqual(['1-3 *', '4-5', '6-8 }', '9-10', '12-14 }'])
  })

  it('goes by the blocks and comments in styles', () => {
    const text = '@media print {\n  a::before,\n  b {\n    content: "}";\n  }\n}\n/*\n{\n*/'
    expect(folds('css', text)).toEqual(['1-6 }', '3-5 }', '7-9 *'])
  })

  it('goes by the elements in markup, whatever the indentation', () => {
    expect(folds('html', '<ul>\n<LI>a\n<li>\nb\n</li>\n<br>\n</UL>\n<p>\nc')).toEqual(['1-7 <', '3-5 <'])
    expect(folds('html', '<div>\n<pre>\na\n  b</pre>\n<!--\nc\n-->\n</div>')).toEqual([
      '1-8 <',
      '2-3',
      '5-7 -',
    ])
    expect(folds('xml', '<a>\n  <b\n    c="d"\n    e="f"\n  />\n  <![CDATA[\nd\n]]>\n</a>')).toEqual([
      '1-9 <',
      '2-5 /',
      '6-8 ]',
    ])
  })

  it('has the attributes of an element together with what is in it', () => {
    expect(folds('html', '<a\n  b="c"\n>\n  d\n</a>\n<img\n  e="f"\n>\n<img\n>')).toEqual(['1-5 <', '6-8 >'])
  })

  it('goes on in the scripts and styles of a page', () => {
    const text = '<style>\n  a {\n    b: c\n  }\n</style>\n<script>\n  d = {\n    e\n  }\n</script>'
    expect(folds('html', text)).toEqual(['1-5 <', '2-4 }', '6-10 <', '7-9 }'])
  })

  it('takes brackets that do not match as they come', () => {
    expect(folds('js', '}\na {\n  (\n  b\n}\n)')).toEqual(['2-5 }'])
    expect(folds('html', '</b>\n<a>\n<b>\nc\n</a>\n</b>')).toEqual(['2-5 <'])
  })

  it('is nothing when there is nothing to hide', () => {
    expect(scanCode(linesOf('a {\n}'), 'js').folds).toBe(NO_FOLDS)
    expect(scanCode(linesOf('a {\n\n  b }'), 'js').folds).toBe(NO_FOLDS)
    expect(scanCode(linesOf(''), 'json').folds).toBe(NO_FOLDS)
    expect(scanCode(linesOf('{\n  a\n}'), 'text').folds).toBe(NO_FOLDS)
  })
})

describe('foldAll', () => {
  const all = (text: string) =>
    [...foldAll(scanCode(linesOf(text), 'js').folds).keys()].map((line) => line + 1)

  it('folds everything but what all of it is in', () => {
    expect(all('{\n  "a": [\n    [\n      1\n    ]\n  ],\n  "b": {\n    "c": 1\n  }\n}')).toEqual([2, 3, 7])
    expect(all('a {\n  b\n}\nc {\n  d\n}')).toEqual([1, 4])
  })
})

describe('foldsAround', () => {
  it('has the folds that hide a line, not those that start at it', () => {
    const folded = new Map([
      [1, 9],
      [3, 5],
      [7, 8],
    ])
    expect(foldsAround(folded, 4)).toEqual([1, 3])
    expect(foldsAround(folded, 5)).toEqual([1, 3])
    expect(foldsAround(folded, 3)).toEqual([1])
    expect(foldsAround(folded, 1)).toEqual([])
    expect(foldsAround(folded, 10)).toEqual([])
  })
})
