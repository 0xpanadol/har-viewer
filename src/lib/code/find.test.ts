import { describe, expect, it } from 'vitest'
import { findMatches, splitAtMatches } from './find'

const found = (text: string, query: string, loose = false) => {
  const { starts, ends } = findMatches(text, query, { loose })
  return starts.map((start, i) => text.slice(start, ends[i]))
}

describe('findMatches', () => {
  it('ignores case, and takes special characters as they are', () => {
    expect(found('Price a.b [x] PRICE a+b', 'price')).toEqual(['Price', 'PRICE'])
    expect(found('a.b axb a[0] a+b', 'a.b')).toEqual(['a.b'])
    expect(found('a[0]\\d', '[0]\\D')).toEqual(['[0]\\d'])
    expect(found('aaaa', 'aa')).toHaveLength(2)
    expect(found('abc', '')).toEqual([])
  })

  it('finds code that was laid out anew by what it was before', () => {
    const code = 'if (a) {\n  b(c, 1);\n  return d;\n}'
    expect(found(code, 'if(a){b(c,1);return d}', true)).toEqual([])
    expect(found(code, 'if(a){b(c,1);return d;}', true)).toEqual([code])
    expect(found(code, 'a) {', true)).toEqual(['a) {'])
    expect(found(code, 'returnd', true)).toEqual([])
    expect(found(code, 'return  d', true)).toEqual(['return d'])
    expect(found(code, 'if(a)')).toEqual([])
  })
})

describe('splitAtMatches', () => {
  const split = (starts: number[], ends: number[], start: number, end: number) =>
    splitAtMatches({ starts, ends }, start, end).map((part) => [part.start, part.end, part.match])

  it('cuts where matches start and end', () => {
    expect(split([2, 6], [4, 7], 0, 9)).toEqual([
      [0, 2, -1],
      [2, 4, 0],
      [4, 6, -1],
      [6, 7, 1],
      [7, 9, -1],
    ])
    expect(split([], [], 3, 5)).toEqual([[3, 5, -1]])
    expect(split([0], [0], 0, 0)).toEqual([])
  })

  it('keeps to the part that was asked for', () => {
    expect(split([1, 3, 8], [2, 6, 9], 4, 8)).toEqual([
      [4, 6, 1],
      [6, 8, -1],
    ])
    expect(split([0], [20], 5, 9)).toEqual([[5, 9, 0]])
  })
})
