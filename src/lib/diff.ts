/**
 * Compares texts for people to read. Items that occur once on both sides anchor the comparison (a
 * "patience diff"), so braces and other repeated lines aren't matched with unrelated ones. What
 * remains between anchors goes through Myers' algorithm with a cap on the effort, which keeps two
 * large texts with nothing in common from taking forever.
 */

/** Items `aStart` to `aEnd` were replaced by `bStart` to `bEnd`. Ends are exclusive; either can be empty. */
export interface Change {
  aStart: number
  aEnd: number
  bStart: number
  bEnd: number
}

/** Edits to look through before settling for a good match instead of the best one. */
const MAX_EFFORT = 400

type Pair = readonly [a: number, b: number]

/** Gives equal items equal numbers, which are quicker to compare than strings. */
function intern(a: readonly string[], b: readonly string[]) {
  const ids = new Map<string, number>()
  const idOf = (item: string) => {
    let id = ids.get(item)
    if (id === undefined) ids.set(item, (id = ids.size))
    return id
  }
  return { a: Int32Array.from(a, idOf), b: Int32Array.from(b, idOf), distinct: ids.size }
}

/** The most pairs that rise on both sides, out of pairs sorted by `a`. */
function longestRising(pairs: readonly Pair[]): Pair[] {
  const previous = new Int32Array(pairs.length)
  /** For every length, the pair that ends a run of that length earliest. */
  const ends: number[] = []
  pairs.forEach(([, position], i) => {
    let low = 0
    let high = ends.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (pairs[ends[middle]!]![1] < position) low = middle + 1
      else high = middle
    }
    previous[i] = ends[low - 1] ?? -1
    ends[low] = i
  })
  const run: Pair[] = []
  for (let i = ends.at(-1) ?? -1; i >= 0; i = previous[i]!) run.push(pairs[i]!)
  return run.reverse()
}

/** For each item of `a`, the position of its match in `b`, or -1. Matches rise on both sides. */
function match({ a, b, distinct }: ReturnType<typeof intern>): Int32Array {
  const matches = new Int32Array(a.length).fill(-1)
  const countA = new Int32Array(distinct)
  const countB = new Int32Array(distinct)
  const positionB = new Int32Array(distinct)
  const reach = Math.min(MAX_EFFORT, a.length + b.length) + 1
  const forward = new Int32Array(2 * reach + 1)
  const backward = new Int32Array(2 * reach + 1)

  /** Items that occur exactly once on both sides, as far as their order agrees. */
  const anchors = (aStart: number, aEnd: number, bStart: number, bEnd: number): Pair[] => {
    for (let i = aStart; i < aEnd; i++) countA[a[i]!]!++
    for (let j = bStart; j < bEnd; j++) {
      countB[b[j]!]!++
      positionB[b[j]!] = j
    }
    const pairs: Pair[] = []
    for (let i = aStart; i < aEnd; i++) {
      const item = a[i]!
      if (countA[item] === 1 && countB[item] === 1) pairs.push([i, positionB[item]!])
    }
    for (let i = aStart; i < aEnd; i++) countA[a[i]!] = 0
    for (let j = bStart; j < bEnd; j++) countB[b[j]!] = 0
    return longestRising(pairs)
  }

  /**
   * A point on a shortest path of edits through the range, found by searching from both ends until
   * they meet; past the effort limit, the furthest point reached from the start. Neither side is
   * empty and they share no first or last item, so the point always leaves two smaller ranges.
   */
  const halfway = (aStart: number, aEnd: number, bStart: number, bEnd: number): Pair => {
    const width = aEnd - aStart
    const height = bEnd - bStart
    const delta = width - height
    const odd = delta % 2 !== 0
    const limit = Math.min(MAX_EFFORT, Math.ceil((width + height) / 2))
    const zero = limit + 1
    forward.fill(-1, 0, 2 * zero + 1)
    backward.fill(-1, 0, 2 * zero + 1)
    forward[zero] = 0
    backward[zero] = 0

    /** The furthest `x` on a diagonal after one more edit, or -1 when that leaves the range. */
    const step = (reached: Int32Array, diagonal: number) => {
      const right = reached[zero + diagonal - 1]!
      const down = reached[zero + diagonal + 1]!
      return Math.max(right >= 0 && right < width ? right + 1 : -1, down - diagonal <= height ? down : -1)
    }

    let furthest = 0
    let best: Pair = [aStart, bStart]
    for (let edits = 1; edits <= limit; edits++) {
      for (let diagonal = -edits; diagonal <= edits; diagonal += 2) {
        let x = step(forward, diagonal)
        if (x >= 0) {
          let y = x - diagonal
          while (x < width && y < height && a[aStart + x] === b[bStart + y]) {
            x++
            y++
          }
          const opposite = delta - diagonal
          const met = odd && Math.abs(opposite) < edits ? backward[zero + opposite]! : -1
          if (met >= 0 && x + met >= width) return [aStart + x, bStart + y]
          if (x + y > furthest) {
            furthest = x + y
            best = [aStart + x, bStart + y]
          }
        }
        forward[zero + diagonal] = x
      }
      for (let diagonal = -edits; diagonal <= edits; diagonal += 2) {
        let x = step(backward, diagonal)
        if (x >= 0) {
          let y = x - diagonal
          while (x < width && y < height && a[aEnd - 1 - x] === b[bEnd - 1 - y]) {
            x++
            y++
          }
          const opposite = delta - diagonal
          const met = !odd && Math.abs(opposite) <= edits ? forward[zero + opposite]! : -1
          if (met >= 0 && x + met >= width) return [aEnd - x, bEnd - y]
        }
        backward[zero + diagonal] = x
      }
    }
    return best
  }

  const pending: Array<readonly [number, number, number, number]> = [[0, a.length, 0, b.length]]
  for (let range = pending.pop(); range; range = pending.pop()) {
    let [aStart, aEnd, bStart, bEnd] = range
    while (aStart < aEnd && bStart < bEnd && a[aStart] === b[bStart]) matches[aStart++] = bStart++
    while (aStart < aEnd && bStart < bEnd && a[aEnd - 1] === b[bEnd - 1]) matches[--aEnd] = --bEnd
    if (aStart === aEnd || bStart === bEnd) continue

    const splits = anchors(aStart, aEnd, bStart, bEnd)
    if (!splits.length) splits.push(halfway(aStart, aEnd, bStart, bEnd))
    // Every part starts at an anchor, which its shared start then matches.
    for (const [aSplit, bSplit] of splits) {
      pending.push([aStart, aSplit, bStart, bSplit])
      aStart = aSplit
      bStart = bSplit
    }
    pending.push([aStart, aEnd, bStart, bEnd])
  }
  return matches
}

/** Where two lists differ, in order. */
export function diffItems(a: readonly string[], b: readonly string[]): Change[] {
  const matches = match(intern(a, b))
  const changes: Change[] = []
  let aStart = 0
  let bStart = 0
  for (let i = 0; i <= a.length; i++) {
    const j = i < a.length ? matches[i]! : b.length
    if (j < 0) continue
    if (i > aStart || j > bStart) changes.push({ aStart, aEnd: i, bStart, bEnd: j })
    aStart = i + 1
    bStart = j + 1
  }
  return changes
}

const indentOf = (line: string) => line.length - line.trimStart().length

/** How awkward it is for a change to start or end before this line. */
function splitCost(lines: readonly string[], at: number): number {
  const indent = at < lines.length ? indentOf(lines[at]!) : 0
  const closing = at > 0 && indentOf(lines[at - 1]!) > indent
  return 2 * indent + Number(closing)
}

/**
 * When something is only added or only removed there can be several ways to mark it: `}, {…` reads
 * the same as `{…}, `. Moves the change to where it lines up with the indentation.
 */
function settle(change: Change, room: { up: number; down: number }, lines: readonly string[], key: string[]) {
  const added = change.aStart === change.aEnd
  const start = added ? change.bStart : change.aStart
  const end = added ? change.bEnd : change.aEnd

  let up = 0
  while (up < room.up && key[start - up - 1] === key[end - up - 1]) up++
  let down = 0
  while (down < room.down && key[start + down] === key[end + down]) down++

  let shift = 0
  let lowest = Infinity
  for (let by = -up; by <= down; by++) {
    const cost = splitCost(lines, start + by) + splitCost(lines, end + by)
    if (cost <= lowest) {
      lowest = cost
      shift = by
    }
  }
  change.aStart += shift
  change.aEnd += shift
  change.bStart += shift
  change.bEnd += shift
}

/** Where two texts differ, by line and in order. Lines with the same `keyOf` count as equal. */
export function diffLines(
  a: readonly string[],
  b: readonly string[],
  keyOf: (line: string) => string = (line) => line,
): Change[] {
  const keysA = a.map(keyOf)
  const keysB = b.map(keyOf)
  const changes = diffItems(keysA, keysB)
  changes.forEach((change, i) => {
    const room = {
      up: change.aStart - (changes[i - 1]?.aEnd ?? 0),
      down: (changes[i + 1]?.aStart ?? a.length) - change.aEnd,
    }
    if (change.aStart === change.aEnd) settle(change, room, b, keysB)
    else if (change.bStart === change.bEnd) settle(change, room, a, keysA)
  })
  return changes
}

export type TextRange = readonly [start: number, end: number]

export interface WordDiff {
  /** The parts of each text that the other doesn't have. */
  a: TextRange[]
  b: TextRange[]
  /** Which part of the words both texts share, from 0 to 1. */
  similarity: number
}

const TOKENS = /[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu
const WORD = /[\p{L}\p{N}_]/u
/** Changes with this much punctuation between them, such as the point in 1.25, are marked as one. */
const MAX_GAP = 2

const wordLength = (tokens: readonly string[]) =>
  tokens.reduce((sum, token) => (WORD.test(token) ? sum + token.length : sum), 0)

function rangesOf(text: string, tokens: readonly string[], spans: readonly TextRange[]): TextRange[] {
  const ranges: TextRange[] = []
  let token = 0
  let at = 0
  const moveTo = (target: number) => {
    while (token < target) at += tokens[token++]!.length
    return at
  }
  for (const [first, last] of spans) {
    if (first === last) continue
    const start = moveTo(first)
    const end = moveTo(last)
    const previous = ranges.at(-1)
    if (previous && start - previous[1] <= MAX_GAP && !WORD.test(text.slice(previous[1], start))) {
      ranges[ranges.length - 1] = [previous[0], end]
    } else ranges.push([start, end])
  }
  return ranges
}

/** Where two short texts differ, by word. */
export function diffWords(a: string, b: string): WordDiff {
  const tokensA = a.match(TOKENS) ?? []
  const tokensB = b.match(TOKENS) ?? []
  const changes = diffItems(tokensA, tokensB)
  const total = Math.max(wordLength(tokensA), wordLength(tokensB))
  const changed = changes.reduce((sum, c) => sum + wordLength(tokensA.slice(c.aStart, c.aEnd)), 0)
  return {
    a: rangesOf(
      a,
      tokensA,
      changes.map((c) => [c.aStart, c.aEnd]),
    ),
    b: rangesOf(
      b,
      tokensB,
      changes.map((c) => [c.bStart, c.bEnd]),
    ),
    similarity: total ? (wordLength(tokensA) - changed) / total : Number(a === b),
  }
}

const PATCH_CONTEXT = 3

/** Changes as a unified diff, the format that `git diff` prints and that code reviews understand. */
export function formatPatch(
  a: readonly string[],
  b: readonly string[],
  changes: readonly Change[],
  names: readonly [before: string, after: string],
): string {
  const hunks: Change[][] = []
  for (const change of changes) {
    const hunk = hunks.at(-1)
    if (hunk && change.aStart - hunk.at(-1)!.aEnd <= 2 * PATCH_CONTEXT) hunk.push(change)
    else hunks.push([change])
  }

  const out = [`--- ${names[0]}`, `+++ ${names[1]}`]
  for (const hunk of hunks) {
    const first = hunk[0]!
    const last = hunk.at(-1)!
    const before = Math.min(PATCH_CONTEXT, first.aStart)
    const after = Math.min(PATCH_CONTEXT, a.length - last.aEnd)
    const range = (start: number, end: number) => `${end > start ? start + 1 : start},${end - start}`
    out.push(
      `@@ -${range(first.aStart - before, last.aEnd + after)} +${range(first.bStart - before, last.bEnd + after)} @@`,
    )
    const add = (sign: string, lines: readonly string[]) => out.push(...lines.map((line) => sign + line))
    let at = first.aStart - before
    for (const { aStart, aEnd, bStart, bEnd } of hunk) {
      add(' ', a.slice(at, aStart))
      add('-', a.slice(aStart, aEnd))
      add('+', b.slice(bStart, bEnd))
      at = aEnd
    }
    add(' ', a.slice(at, at + after))
  }
  return `${out.join('\n')}\n`
}
