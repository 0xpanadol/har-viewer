import { describe, expect, it } from 'vitest'
import { diffItems, diffLines, diffWords, formatPatch, type Change } from './diff'

/** Small, repeatable pseudo-random numbers, so a failure can be reproduced. */
function randomizer(seed: number) {
  return (limit: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
    return Math.floor((seed / 2_147_483_648) * limit)
  }
}

function apply(a: readonly string[], b: readonly string[], changes: readonly Change[]): string[] {
  const out: string[] = []
  let at = 0
  for (const c of changes) {
    out.push(...a.slice(at, c.aStart), ...b.slice(c.bStart, c.bEnd))
    at = c.aEnd
  }
  return [...out, ...a.slice(at)]
}

/** Length of the longest common subsequence, the slow and simple way. */
function common(a: readonly string[], b: readonly string[]): number {
  let row = new Array<number>(b.length + 1).fill(0)
  for (const x of a) {
    const next = [0]
    b.forEach((y, j) => next.push(x === y ? row[j]! + 1 : Math.max(row[j + 1]!, next[j]!)))
    row = next
  }
  return row[b.length]!
}

const removed = (changes: readonly Change[]) => changes.reduce((n, c) => n + c.aEnd - c.aStart, 0)

/** The diff as text: context lines, and changed ones marked with - and +. */
function show(before: string, after: string, keyOf?: (line: string) => string): string[] {
  const a = before.split('\n')
  const b = after.split('\n')
  const out: string[] = []
  let at = 0
  for (const c of diffLines(a, b, keyOf)) {
    out.push(...a.slice(at, c.aStart).map((l) => `  ${l}`))
    out.push(...a.slice(c.aStart, c.aEnd).map((l) => `- ${l}`))
    out.push(...b.slice(c.bStart, c.bEnd).map((l) => `+ ${l}`))
    at = c.aEnd
  }
  return [...out, ...a.slice(at).map((l) => `  ${l}`)]
}

describe('diffItems', () => {
  it('finds nothing between equal lists', () => {
    expect(diffItems([], [])).toEqual([])
    expect(diffItems(['a', 'b'], ['a', 'b'])).toEqual([])
  })

  it('reports what was added, removed and replaced', () => {
    expect(diffItems([], ['a'])).toEqual([{ aStart: 0, aEnd: 0, bStart: 0, bEnd: 1 }])
    expect(diffItems(['a'], [])).toEqual([{ aStart: 0, aEnd: 1, bStart: 0, bEnd: 0 }])
    expect(diffItems(['a', 'b', 'c'], ['a', 'x', 'c', 'd'])).toEqual([
      { aStart: 1, aEnd: 2, bStart: 1, bEnd: 2 },
      { aStart: 3, aEnd: 3, bStart: 3, bEnd: 4 },
    ])
  })

  it('always leads from one list to the other', () => {
    const random = randomizer(7)
    for (let round = 0; round < 3000; round++) {
      const alphabet = 1 + random(12)
      const list = () => Array.from({ length: random(14) }, () => String(random(alphabet)))
      const a = list()
      const b = list()
      const changes = diffItems(a, b)
      expect(apply(a, b, changes)).toEqual(b)
      changes.slice(1).forEach((c, i) => {
        expect(c.aStart).toBeGreaterThan(changes[i]!.aEnd)
        expect(c.bStart).toBeGreaterThan(changes[i]!.bEnd)
      })
    }
  })

  it('keeps nearly as much as possible when items repeat', () => {
    const random = randomizer(11)
    let kept = 0
    let possible = 0
    for (let round = 0; round < 1000; round++) {
      const list = () => Array.from({ length: 10 + random(30) }, () => String(random(3)))
      const a = list()
      const b = list()
      kept += a.length - removed(diffItems(a, b))
      possible += common(a, b)
    }
    expect(kept / possible).toBeGreaterThan(0.95)
  })

  it('stays quick when large lists have little or nothing in common', () => {
    const random = randomizer(3)
    const list = (length: number, distinct: number, prefix = '') =>
      Array.from({ length }, () => prefix + random(distinct))
    const start = performance.now()
    for (const [a, b] of [
      [list(40_000, 1e9, 'a'), list(40_000, 1e9, 'b')],
      [list(40_000, 4), list(40_000, 4)],
      [list(40_000, 200), list(40_000, 200)],
    ] as const) {
      const changes = diffItems(a, b)
      expect(apply(a, b, changes)).toEqual(b)
    }
    expect(performance.now() - start).toBeLessThan(3000)
  })
})

describe('diffLines', () => {
  const json = (value: unknown) => JSON.stringify(value, null, 2)
  const withoutComma = (line: string) => line.replace(/,$/, '')

  it('marks a whole object when one is added to a list', () => {
    const [one, two, three] = [{ id: 1 }, { id: 2 }, { id: 3 }]
    const added = ['+   {', '+     "id": 3', '+   },']
    expect(show(json([one, two]), json([one, three, two]))).toEqual([
      '  [',
      '    {',
      '      "id": 1',
      '    },',
      ...added,
      '    {',
      '      "id": 2',
      '    }',
      '  ]',
    ])
  })

  it('marks a whole object when one is removed from a list', () => {
    const list = [{ id: 1 }, { id: 2 }, { id: 3 }]
    expect(show(json(list), json([list[0], list[2]])).filter((l) => !l.startsWith(' '))).toEqual([
      '-   {',
      '-     "id": 2',
      '-   },',
    ])
  })

  it('can ignore the comma a line gets when something follows it', () => {
    const before = json([{ id: 1 }])
    const after = json([{ id: 1 }, { id: 2 }])
    expect(show(before, after, withoutComma).filter((l) => !l.startsWith(' '))).toEqual([
      '+   {',
      '+     "id": 2',
      '+   }',
    ])
  })

  it('does not match the braces of unrelated objects', () => {
    const before = json({ user: { id: 1, name: 'Ann' }, tags: ['a'] })
    const after = json({ cart: { id: 7, total: 3 }, user: { id: 1, name: 'Ann' }, tags: ['a'] })
    expect(show(before, after).filter((l) => l.startsWith('-'))).toEqual([])
  })

  it('still leads from one text to the other after moving changes', () => {
    const random = randomizer(5)
    const lines = ['{', '  {', '    1', '    2', '  },', '  }', '}', '']
    for (let round = 0; round < 2000; round++) {
      const text = () => Array.from({ length: random(16) }, () => lines[random(lines.length)]!)
      const a = text()
      const b = text()
      expect(apply(a, b, diffLines(a, b))).toEqual(b)
    }
  })
})

describe('diffWords', () => {
  const marked = (a: string, b: string) => {
    const diff = diffWords(a, b)
    return [diff.a.map(([s, e]) => a.slice(s, e)), diff.b.map(([s, e]) => b.slice(s, e))]
  }

  it('marks the words that changed', () => {
    expect(marked('"status": "active",', '"status": "closed",')).toEqual([['active'], ['closed']])
    expect(marked('max-age=60', 'public, max-age=600')).toEqual([['60'], ['public, ', '600']])
    expect(marked('same', 'same')).toEqual([[], []])
  })

  it('marks numbers and dates as one', () => {
    expect(marked('"price": 12.50', '"price": 13.75')).toEqual([['12.50'], ['13.75']])
    expect(marked('2026-01-02', '2026-03-04')).toEqual([['01-02'], ['03-04']])
  })

  it('handles letters and symbols of any script', () => {
    expect(marked('مرحبا بك 👋', 'مرحبا بكم 🎉')).toEqual([['بك 👋'], ['بكم 🎉']])
  })

  it('says how much the texts have in common', () => {
    expect(diffWords('a b c d', 'a b c d').similarity).toBe(1)
    expect(diffWords('one two', 'three four').similarity).toBe(0)
    expect(diffWords('aa bb', 'aa cc').similarity).toBe(0.5)
    expect(diffWords('', '').similarity).toBe(1)
    expect(diffWords('{', '[').similarity).toBe(0)
  })
})

describe('formatPatch', () => {
  const patch = (a: string[], b: string[]) => formatPatch(a, b, diffLines(a, b), ['old', 'new']).split('\n')
  const numbered = (count: number) => Array.from({ length: count }, (_, i) => `${i + 1}`)

  it('writes changes with a little context, close ones together', () => {
    const a = numbered(30)
    const b = a.with(9, 'ten').with(13, 'fourteen').with(29, 'thirty')
    expect(patch(a, b)).toEqual([
      '--- old',
      '+++ new',
      '@@ -7,11 +7,11 @@',
      ...[' 7', ' 8', ' 9', '-10', '+ten', ' 11', ' 12', ' 13', '-14', '+fourteen', ' 15', ' 16', ' 17'],
      '@@ -27,4 +27,4 @@',
      ...[' 27', ' 28', ' 29', '-30', '+thirty'],
      '',
    ])
  })

  it('counts from the line before when a side is empty', () => {
    expect(patch([], ['a', 'b']).slice(2, -1)).toEqual(['@@ -0,0 +1,2 @@', '+a', '+b'])
    expect(patch(['a'], []).slice(2, -1)).toEqual(['@@ -1,1 +0,0 @@', '-a'])
  })
})
