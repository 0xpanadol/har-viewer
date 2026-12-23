import type { Lines } from '@/lib/code/blocks'
import { textStart } from '@/lib/code/folds'
import type { Source } from './source'

/** Finds its way in formatted JSON going by its lines, which works without having to parse it again. */

export type JsonPath = Array<string | number>

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/
const KEY = /"(?:[^"\\\n]|\\.)*(?=": )/y

const indentOf = (source: Lines, line: number) => textStart(source, line) - source.lines[line]!
const closesValue = (source: Lines, line: number) => /[}\]]/.test(source.text[textStart(source, line)] ?? '')

/** The key at a place in the text as it is written there, but without its last quote. */
function keyAt({ text }: Lines, at: number): string | undefined {
  KEY.lastIndex = at
  return KEY.exec(text)?.[0]
}

/** The line that has the start of a value, for the one with its end. Any other line has both. */
function firstLineOf(source: Lines, line: number): number {
  if (!closesValue(source, line)) return line
  const indent = indentOf(source, line)
  let first = line - 1
  while (first > 0 && indentOf(source, first) > indent) first--
  return Math.max(0, first)
}

/** The keys and positions that lead to the object that a line is in, or to its place in a list. */
export function pathAround(source: Lines, line: number): JsonPath {
  const path: JsonPath = []
  let indent = indentOf(source, line)
  let position = 0
  for (let above = line - 1; above >= 0 && indent > 0; above--) {
    const own = indentOf(source, above)
    if (own > indent) continue
    if (own === indent) {
      if (!closesValue(source, above)) position++
      continue
    }
    if (source.text[source.lines[above + 1]! - 2] === '[') path.push(position)
    const key = keyAt(source, textStart(source, above))
    if (key !== undefined) path.push(JSON.parse(`${key}"`) as string)
    indent = own
    position = 0
  }
  return path.reverse()
}

/** The path of the value that a line has, or has the start or the end of. */
export function pathTo(source: Lines, line: number): JsonPath {
  const first = firstLineOf(source, line)
  const key = keyAt(source, textStart(source, first))
  const around = pathAround(source, first)
  return key === undefined ? around : [...around, JSON.parse(`${key}"`) as string]
}

/** For example `$.data[0]["content-type"]`. */
export const formatPath = (path: JsonPath): string =>
  path.reduce<string>(
    (parent, key) =>
      typeof key === 'number'
        ? `${parent}[${key}]`
        : IDENTIFIER.test(key)
          ? `${parent}.${key}`
          : `${parent}[${JSON.stringify(key)}]`,
    '$',
  )

/** The value that a line has, or has the start or the end of. Text is as it is without the quotes. */
export function valueAt(source: Source, line: number): string {
  const { text, lines, folds } = source
  const first = firstLineOf(source, line)
  const start = textStart(source, first)
  const key = keyAt(source, start)
  const last = folds.ends[first] || first
  const value = text
    .slice(start + (key === undefined ? 0 : key.length + 3), lines[last + 1]! - 1)
    .replace(/,$/, '')
    .replaceAll(`\n${' '.repeat(indentOf(source, first))}`, '\n')
  if (!value.startsWith('"')) return value
  try {
    return JSON.parse(value) as string
  } catch {
    // The end of it is missing.
    return value
  }
}

/** How many keys or items the value has that starts in a line, going by the lines down to `last`. */
export function childCount(source: Lines, line: number, last: number): number {
  let count = 0
  let indent = -1
  for (let below = line + 1; below <= last; below++) {
    const own = indentOf(source, below)
    if (indent < 0) indent = own
    if (own === indent && !closesValue(source, below)) count++
  }
  return count
}
