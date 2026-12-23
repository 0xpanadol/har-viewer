import { lastUpTo } from '../search-sorted'

/** Where each match starts and ends, in order. */
export interface Matches {
  starts: number[]
  ends: number[]
}

export const NO_MATCHES: Matches = { starts: [], ends: [] }

const escape = (text: string) => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')

const WORD = /[\p{L}\p{N}_$]/u
const PARTS = /[\p{L}\p{N}_$]+|\S/gu

/**
 * A pattern for a text with other white space, wherever code can have it: `if(a)` also finds `if (a)`,
 * and code copied from a single line finds itself spread over several.
 */
function loosely(query: string): string {
  const parts = query.match(PARTS)
  if (!parts) return String.raw`\s+`
  return parts
    .map((part, i) => {
      const last = parts[i - 1]
      const space = !last ? '' : WORD.test(last) && WORD.test(part) ? String.raw`\s+` : String.raw`\s*`
      return space + escape(part)
    })
    .join('')
}

/** Finds a text regardless of case. `loose` is for code that was laid out anew. */
export function findMatches(text: string, query: string, { loose = false } = {}): Matches {
  if (!query) return NO_MATCHES
  const starts: number[] = []
  const ends: number[] = []
  for (const match of text.matchAll(new RegExp(loose ? loosely(query) : escape(query), 'gi'))) {
    starts.push(match.index)
    ends.push(match.index + match[0].length)
  }
  return { starts, ends }
}

/** Part of a text that is all in one match, or in none, for which `match` is -1. */
export interface Part {
  start: number
  end: number
  match: number
}

/** Cuts part of a text where matches start and end. Matches can go on outside of it. */
export function splitAtMatches({ starts, ends }: Matches, start: number, end: number): Part[] {
  const parts: Part[] = []
  let at = start
  const add = (to: number, match: number) => {
    if (to > at) parts.push({ start: at, end: to, match })
    at = Math.max(at, to)
  }
  // Matches don't overlap, so of those that start before this part only the last can reach into it.
  for (let i = Math.max(0, lastUpTo(starts, start)); i < starts.length && starts[i]! < end; i++) {
    if (ends[i]! <= start) continue
    add(starts[i]!, -1)
    add(Math.min(end, ends[i]!), i)
  }
  add(end, -1)
  return parts
}
