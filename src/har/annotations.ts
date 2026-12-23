import { pluralize } from '@/lib/format'
import type { Entry, HarEntry } from './types'

/** What people add to requests, by the ids of the requests. */
export interface Annotations {
  notes: Notes
  pinnedIds: number[]
}

export type Notes = Record<number, Note>

export interface Note {
  text: string
}

/** What a request can be marked with. */
export type Mark = 'note' | 'pin'
export const MARK_LABELS: Record<Mark, string> = { note: 'With a note', pin: 'Pinned' }
export const MARKS = Object.keys(MARK_LABELS) as Mark[]

/** Which requests are marked. */
export interface Marks {
  notes: Notes
  pinned: ReadonlySet<number>
}
export const NO_MARKS: Marks = { notes: {}, pinned: new Set() }

export const hasMark = ({ id }: Entry, mark: Mark, { notes, pinned }: Marks): boolean =>
  mark === 'note' ? id in notes : pinned.has(id)

export interface AnnotationCount {
  notes: number
  pins: number
}

export function countAnnotations(entries: readonly Entry[], marks: Marks): AnnotationCount {
  const count = (mark: Mark) => entries.reduce((total, e) => total + Number(hasMark(e, mark, marks)), 0)
  return { notes: count('note'), pins: count('pin') }
}

/** "2 notes and 1 pin", or nothing when there are none. */
export const annotationsText = ({ notes, pins }: AnnotationCount): string =>
  [notes && pluralize(notes, 'note'), pins && pluralize(pins, 'pin')].filter(Boolean).join(' and ')

/*
 * In a file, notes are the comments that HAR has a field for, and pins the `_pinned` of HTTP Toolkit.
 * So they go along with a capture that is handed on, and tools that know these fields show them too.
 */

/** Without the number of the request that Fiddler puts in front. */
export const noteIn = (raw: HarEntry): string => raw.comment?.replace(/^\s*\[#\d+\]/, '').trim() ?? ''

export const isPinnedIn = (raw: HarEntry): boolean => raw._pinned === true

/**
 * What came with requests. When some of them were there before, only what has changed since, so that
 * what the user made of it stays.
 */
export function annotationsIn(entries: readonly Entry[], before?: ReadonlyMap<number, Entry>): Annotations {
  const notes: Notes = {}
  const pinnedIds: number[] = []
  for (const { id, raw } of entries) {
    const known = before?.get(id)?.raw
    const text = noteIn(raw)
    if (text && !(known && noteIn(known) === text)) notes[id] = { text }
    if (isPinnedIn(raw) && !(known && isPinnedIn(known))) pinnedIds.push(id)
  }
  return { notes, pinnedIds }
}

/** The request with this note and pin instead of those that it came with. */
export function withAnnotations(raw: HarEntry, note = '', pinned = false): HarEntry {
  if (noteIn(raw) === note && isPinnedIn(raw) === pinned) return raw
  const { comment, _pinned, ...rest } = raw
  const kept = noteIn(raw) === note ? comment : note
  return { ...rest, ...(kept ? { comment: kept } : {}), ...(pinned ? { _pinned: true } : {}) }
}

export function sameAnnotations(a: Partial<Annotations>, b: Annotations): boolean {
  const { notes = {}, pinnedIds = [] } = a
  const ids = Object.keys(notes).map(Number)
  return (
    ids.length === Object.keys(b.notes).length &&
    ids.every((id) => notes[id]?.text === b.notes[id]?.text) &&
    pinnedIds.length === b.pinnedIds.length &&
    pinnedIds.every((id) => b.pinnedIds.includes(id))
  )
}
