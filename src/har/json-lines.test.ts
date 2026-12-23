import { describe, expect, it } from 'vitest'
import { childCount, formatPath, pathAround, pathTo, valueAt } from './json-lines'
import { prepareSource } from './source'

const format = (text: string) => prepareSource({ text, language: 'json', layout: 'formatted' })

const source = format(
  JSON.stringify({
    a: 1,
    'b c': [{ x: 1 }, [2, 3], { y: { z: [4], empty: [] } }],
    text: 'two\nlines, "quoted": yes',
    'odd "key": ': false,
  }),
)
const lines = source.text.split('\n')
const lineOf = (text: string) => lines.findIndex((line) => line.includes(text))

describe('pathAround', () => {
  it('leads to the object that a line is in, or to its place in a list', () => {
    expect(pathAround(source, lineOf('"a"'))).toEqual([])
    expect(pathAround(source, lineOf('"x"'))).toEqual(['b c', 0])
    expect(pathAround(source, lineOf('3'))).toEqual(['b c', 1, 1])
    expect(pathAround(source, lineOf('"y"'))).toEqual(['b c', 2])
    expect(pathAround(source, lineOf('4'))).toEqual(['b c', 2, 'y', 'z', 0])
  })
})

describe('pathTo', () => {
  it('leads to the value of a line', () => {
    expect(pathTo(source, 0)).toEqual([])
    expect(pathTo(source, lineOf('"a"'))).toEqual(['a'])
    expect(pathTo(source, lineOf('"b c"'))).toEqual(['b c'])
    expect(pathTo(source, lineOf('3'))).toEqual(['b c', 1, 1])
    expect(pathTo(source, lineOf('"empty"'))).toEqual(['b c', 2, 'y', 'empty'])
    expect(pathTo(source, lineOf('odd'))).toEqual(['odd "key": '])
  })

  it('leads to the value that a line has the end of', () => {
    expect(pathTo(source, lines.length - 1)).toEqual([])
    expect(pathTo(source, lineOf('3') + 1)).toEqual(['b c', 1])
    expect(pathTo(source, lineOf('4') + 1)).toEqual(['b c', 2, 'y', 'z'])
  })
})

describe('formatPath', () => {
  it('has brackets where it needs them', () => {
    expect(formatPath([])).toBe('$')
    expect(formatPath(['a', 0, 'content-type', '$ref', '0'])).toBe('$.a[0]["content-type"].$ref["0"]')
  })
})

describe('valueAt', () => {
  it('has all of an object or list, as if it was on its own', () => {
    expect(valueAt(source, 0)).toBe(source.text)
    expect(valueAt(source, lineOf('2,') - 1)).toBe('[\n  2,\n  3\n]')
    expect(valueAt(source, lineOf('3') + 1)).toBe('[\n  2,\n  3\n]')
    expect(valueAt(source, lineOf('"y"'))).toBe('{\n  "z": [\n    4\n  ],\n  "empty": []\n}')
    expect(valueAt(source, lineOf('"empty"'))).toBe('[]')
  })

  it('has text without the quotes, and anything else as it is', () => {
    expect(valueAt(source, lineOf('"a"'))).toBe('1')
    expect(valueAt(source, lineOf('"text"'))).toBe('two\nlines, "quoted": yes')
    expect(valueAt(source, lineOf('odd'))).toBe('false')
    expect(valueAt(format('"x"'), 0)).toBe('x')
    expect(valueAt(format('{"id":12345678901234567890}'), 1)).toBe('12345678901234567890')
  })

  it('has what there is of a value that was cut off', () => {
    const cut = format('{"a":["x","y')
    expect(valueAt(cut, 1)).toBe('[\n  "x",\n  "y')
    expect(valueAt(cut, 3)).toBe('"y')
  })
})

describe('childCount', () => {
  it('counts the keys or items, but not what is in them', () => {
    const count = (line: number) => childCount(source, line, source.folds.ends[line]!)
    expect(count(0)).toBe(4)
    expect(count(lineOf('"b c"'))).toBe(3)
    expect(count(lineOf('"y"'))).toBe(2)
  })
})
