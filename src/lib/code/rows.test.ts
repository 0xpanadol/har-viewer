import { describe, expect, it } from 'vitest'
import { createRuler, unevenParts } from './rows'

const rulerFor = (text: string, wide?: number) => createRuler({ text, uneven: unevenParts(text) }, wide)

/** The rows that a line is cut into, all of them as wide. */
function rows(line: string, columns: number, wide?: number): string[] {
  const ruler = rulerFor(line, wide)
  const parts: string[] = []
  let at = 0
  do {
    const end = ruler.rowEnd(at, line.length, columns)
    parts.push(line.slice(at, end))
    at = end
  } while (at < line.length)
  return parts
}

describe('unevenParts', () => {
  it('has a part for each 256 characters', () => {
    expect([...unevenParts('a'.repeat(600))]).toEqual([0, 0, 0])
    expect([...unevenParts(`${'a'.repeat(256)}\t`)]).toEqual([0, 1])
    expect([...unevenParts(`“é” – …${'a'.repeat(250)}😀`)]).toEqual([0, 1])
    expect([...unevenParts('')]).toEqual([0])
  })
})

describe('createRuler', () => {
  it('goes on in the next row between words', () => {
    expect(rows('the quick brown fox', 10)).toEqual(['the quick ', 'brown fox'])
    expect(rows('', 10)).toEqual([''])
  })

  it('lets a space go over the edge', () => {
    expect(rows('0123456789 abc', 10)).toEqual(['0123456789 ', 'abc'])
    expect(rows('0123456789 ', 10)).toEqual(['0123456789 '])
  })

  it('goes on after punctuation when there is no white space nearby', () => {
    expect(rows('a/path/that/is/long?and=more', 12)).toEqual(['a/path/that/', 'is/long?and=', 'more'])
    expect(rows('first&&second&&third', 14)).toEqual(['first&&', 'second&&third'])
    expect(rows('if(a){b();c()}', 11)).toEqual(['if(a){b();', 'c()}'])
  })

  it('cuts words that are longer than a row, but no characters', () => {
    expect(rows('a 0123456789012345', 6)).toEqual(['a 0123', '456789', '012345'])
    expect(rows('((((((((', 5)).toEqual(['(((((', '((('])
    expect(rows('abc😀😀', 4, 1)).toEqual(['abc😀', '😀'])
    expect(rows('😀😀😀', 1)).toEqual(['😀', '😀', '😀'])
  })

  it('counts the columns that tabs and wide characters take up', () => {
    expect(rows('\t\tabcd efg', 12)).toEqual(['\t\tabcd ', 'efg'])
    expect(rows('ab\tcd', 6)).toEqual(['ab\tcd'])
    expect(rows('ab\tcde', 6)).toEqual(['ab\t', 'cde'])
    expect(rows('漢字漢字漢字', 4)).toEqual(['漢字', '漢字', '漢字'])
    expect(rows('漢字漢字漢字', 5, 1.6)).toEqual(['漢字漢', '字漢字'])
    const ruler = rulerFor('ab\tcd漢')
    ruler.rowEnd(0, 6, 80)
    expect(ruler.used()).toBe(8)
  })

  it('counts them wherever they are in a long text', () => {
    const text = `${'a'.repeat(1000)}漢漢漢${'b'.repeat(1000)}`
    expect(rows(text, 500).map((row) => row.length)).toEqual([500, 500, 497, 500, 6])
  })

  it('indents the rows below by more than the line, but not by more than half', () => {
    expect(rulerFor('    a').indentBelow(0, 40)).toBe(6)
    expect(rulerFor('\ta').indentBelow(0, 40)).toBe(6)
    expect(rulerFor('                    a').indentBelow(0, 20)).toBe(10)
    expect(rulerFor('a').indentBelow(0, 40)).toBe(0)
    expect(rulerFor('    ').indentBelow(0, 40)).toBe(6)
  })
})
