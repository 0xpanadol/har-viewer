import { describe, expect, it } from 'vitest'
import { blockAt, layoutBlocks, linesOf, rowInBlock, rowsOf, type Layout } from './blocks'
import { foldAll } from './folds'
import { createRuler } from './rows'
import { scanCode } from './scan'

const layOut = (text: string, columns: number, options?: Parameters<typeof layoutBlocks>[3]) =>
  layoutBlocks(linesOf(text), createRuler(linesOf(text)), columns, options)
const blocksIn = ({ starts }: Layout) => starts.length - 1

/** The text of each block, in rows as they are drawn. */
function draw(...[text, columns, options]: Parameters<typeof layOut>): string[][] {
  const layout = layOut(text, columns, options)
  return Array.from({ length: blocksIn(layout) }, (_, block) =>
    rowsOf(layout, linesOf(text), block).map(
      ({ start, end, indent }) => ' '.repeat(indent) + text.slice(start, end),
    ),
  )
}

describe('linesOf', () => {
  it('has the start of each line, and of the one that would come next', () => {
    expect([...linesOf('ab\n\nc').lines]).toEqual([0, 3, 4, 6])
    expect([...linesOf('a\n').lines]).toEqual([0, 2, 3])
    expect([...linesOf('').lines]).toEqual([0, 1])
  })
})

describe('layoutBlocks', () => {
  it('puts what is left of a long line in the rows below it, a bit further in', () => {
    expect(draw('0123456789ab\n  34567890123\nx\n', 6)).toEqual([
      ['012345', '6789ab', '  3456', '   789', '   012', '   3', 'x', ''],
    ])
  })

  it('starts another block after 40 rows, also in the middle of a line', () => {
    const blocks = draw('a\n' + 'x'.repeat(10 * 95) + '\nb', 10)
    expect(blocks.map((rows) => rows.length)).toEqual([40, 40, 17])
    expect(blocks.at(-1)!.at(-1)).toBe('b')
  })

  it('starts another block when the rows are long', () => {
    expect(draw('x'.repeat(20_000), 2000).map((rows) => rows.length)).toEqual([4, 4, 2])
  })

  it('knows how wide the widest row is', () => {
    expect(layOut('ab\n\tabc\na', 80).widest).toBe(7)
    expect(layOut('  aaaa bbbb cccc dddd', 12).widest).toBe(12)
  })

  it('leaves out the lines below the last row', () => {
    expect(draw('a\nb\nc\nd', 10, { maxRows: 2 })).toEqual([['a', 'b']])
    expect(draw('0123456789\nb', 4, { maxRows: 2 })).toEqual([['0123', '4567', '89']])
  })

  it('leaves out the lines that are folded away', () => {
    const text = 'a {\n  b\n  c\n}\nd\n' + 'e {\n  f\n}\n'.repeat(50)
    const folded = foldAll(scanCode(linesOf(text), 'js').folds)
    const blocks = draw(text, 10, { folded })
    expect(blocks.map((rows) => rows.length)).toEqual([40, 13])
    expect(blocks[0]!.slice(0, 3)).toEqual(['a {', 'd', 'e {'])
    const layout = layOut(text, 10, { folded })
    expect(layout.starts.at(-1)).toBe(text.length + 1)
    // What is hidden is where it was folded away.
    expect(rowInBlock(layout, linesOf(text), text.indexOf('c'))).toBe(0)
    expect(rowInBlock(layout, linesOf(text), text.indexOf('d'))).toBe(1)
  })

  it('has every character once, and finds the row of each', () => {
    const text = [
      '',
      '  a',
      'b'.repeat(777),
      `    ${'c'.repeat(300)}`,
      `\t${'some words, '.repeat(60)}`,
      '漢字😀'.repeat(200),
      ...Array(100).fill('d e'),
      '',
    ].join('\n')
    const source = linesOf(text)
    for (const columns of [7, 20, 61, 2000]) {
      const layout = layOut(text, columns)
      const { starts, rows } = layout
      expect(starts.at(-1)).toBe(text.length + 1)
      let next = 0
      for (let block = 0; block < blocksIn(layout); block++) {
        const inBlock = rowsOf(layout, source, block)
        expect(inBlock.length).toBe(rows[block + 1]! - rows[block]!)
        for (const [i, { start, end }] of inBlock.entries()) {
          expect(start).toBe(next)
          expect([blockAt(layout, start), rowInBlock(layout, source, start)]).toEqual([block, i])
          expect(rowInBlock(layout, source, Math.max(start, end - 1))).toBe(i)
          next = text[end] === '\n' ? end + 1 : end
        }
      }
      expect(next).toBe(text.length)
    }
  })
})
