import { describe, expect, it } from 'vitest'
import type { DiffLayout } from '@/store/ui-slice'
import { buildRows, changedWords, compareLines, markTokens, type DiffRow, type LineRow } from './diff-rows'

const numbered = (count: number) => Array.from({ length: count }, (_, i) => `line ${i}`)

function rowsOf(
  a: string[],
  b: string[],
  layout: DiffLayout = 'split',
  open: Set<number> | 'all' = new Set(),
) {
  return buildRows(compareLines(a, b), { layout, open })
}

/** `a | b` for lines, and how many are left out for folds. */
function draw(rows: readonly DiffRow[], a: string[], b: string[]): string[] {
  return rows.map((row) => {
    if (row.type === 'fold') return `… ${row.count}`
    const left = row.show === 'b' ? '' : (a[row.a] ?? '')
    const right = row.show === 'a' ? '' : (b[row.b] ?? '')
    return `${left} ${row.changed ? '|' : '='} ${right}`
  })
}

describe('buildRows', () => {
  it('folds unchanged lines away, except for a few around each change', () => {
    const a = numbered(20)
    const b = a.with(10, 'other')
    const { rows, starts } = rowsOf(a, b)
    expect(draw(rows, a, b)).toEqual([
      '… 7',
      ...[7, 8, 9].map((i) => `line ${i} = line ${i}`),
      'line 10 | other',
      ...[11, 12, 13].map((i) => `line ${i} = line ${i}`),
      '… 6',
    ])
    expect(starts).toEqual([4])
  })

  it('opens one fold or all of them', () => {
    const a = numbered(20)
    const b = a.with(10, 'other')
    const folds = (open: Set<number> | 'all') =>
      rowsOf(a, b, 'split', open).rows.flatMap((row) => (row.type === 'fold' ? [row.a] : []))
    expect(folds(new Set())).toEqual([0, 14])
    expect(folds(new Set([14]))).toEqual([0])
    expect(folds('all')).toEqual([])
    expect(rowsOf(a, b, 'split', 'all').rows).toHaveLength(20)
  })

  it('does not fold what would take the same room', () => {
    const a = numbered(11)
    const b = a.with(0, 'first').with(9, 'last')
    expect(rowsOf(a, b).rows.every((row) => row.type === 'line')).toBe(true)
  })

  it('puts lines about the same thing next to each other', () => {
    const a = ['{', '  "price": 10,', '  "stock": 4', '}']
    const b = ['{', '  "currency": "USD",', '  "price": 12,', '  "vat": 2', '}']
    expect(draw(rowsOf(a, b).rows, a, b)).toEqual([
      '{ = {',
      ' |   "currency": "USD",',
      '  "price": 10, |   "price": 12,',
      '  "stock": 4 |   "vat": 2',
      '} = }',
    ])
  })

  it('stacks removed lines above added ones, and still knows which belong together', () => {
    const a = ['x: 1', 'y: 1']
    const b = ['x: 2', 'y: 2']
    const { rows } = rowsOf(a, b, 'stacked')
    expect(draw(rows, a, b)).toEqual(['x: 1 | ', 'y: 1 | ', ' | x: 2', ' | y: 2'])
    expect(rows.map((row) => [row.a, row.b])).toEqual([
      [0, 0],
      [1, 1],
      [0, 0],
      [1, 1],
    ])
  })

  it.each(['split', 'stacked'] as const)('shows every line of both texts exactly once when %s', (layout) => {
    const a = ['a: 1', 'b: 1', 'c', 'c', 'd=1', 'e']
    const b = ['z', 'b: 2', 'a: 1', 'c', 'e', 'e', 'd=2']
    const cases: Array<[string[], string[]]> = [
      [a, b],
      [b, a],
      [a, []],
      [[], b],
      [a, a],
    ]
    for (const [x, y] of cases) {
      const lines = rowsOf(x, y, layout, 'all').rows.filter((row) => row.type === 'line')
      expect(lines.filter((r) => r.show !== 'b' && r.a >= 0).map((r) => r.a)).toEqual(x.map((_, i) => i))
      expect(lines.filter((r) => r.show !== 'a' && r.b >= 0).map((r) => r.b)).toEqual(y.map((_, i) => i))
    }
  })
})

describe('changedWords', () => {
  const words = (a: string, b: string, json = true) => {
    const comparison = compareLines([a], [b], { json })
    const diff = changedWords(
      comparison,
      buildRows(comparison, { layout: 'split', open: 'all' }).rows[0] as LineRow,
    )
    return diff && [diff.a.map(([s, e]) => a.slice(s, e)), diff.b.map(([s, e]) => b.slice(s, e))]
  }

  it('marks what differs between two versions of a line', () => {
    expect(words('"price": 10', '"price": 12,')).toEqual([['10'], ['12']])
    expect(words('"id": "a81f"', '"id": "77c0"')).toEqual([['a81f'], ['77c0']])
  })

  it('leaves unrelated lines alone', () => {
    expect(words('"price": 10,', '"currency": "USD",')).toBeNull()
    expect(words('return total', 'import React')).toBeNull()
  })

  it('counts commas only outside JSON', () => {
    expect(words('a', 'a,')).toBeNull()
    expect(words('a', 'a,', false)).toEqual([[], [',']])
  })
})

describe('markTokens', () => {
  const tokens = [
    { text: '"a"', className: 'key' },
    { text: ': ' },
    { text: '"one two"', className: 'string' },
  ]

  it('cuts tokens where a marked range starts or ends', () => {
    expect(
      markTokens(tokens, [
        [1, 4],
        [10, 13],
      ]).map((t) => (t.marked ? `[${t.text}]` : t.text)),
    ).toEqual(['"', '[a"]', '[:]', ' ', '"one ', '[two]', '"'])
  })

  it('keeps the text and colors when nothing is marked', () => {
    expect(markTokens(tokens, [])).toEqual(
      tokens.map((t) => ({ ...t, className: t.className, marked: false })),
    )
  })
})
