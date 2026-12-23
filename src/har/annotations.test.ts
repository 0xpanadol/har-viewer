import { describe, expect, it } from 'vitest'
import {
  annotationsIn,
  annotationsText,
  countAnnotations,
  isPinnedIn,
  noteIn,
  sameAnnotations,
  withAnnotations,
} from './annotations'
import { entry, harEntry } from './test-utils'

const commented = (comment: string) => harEntry({ extra: { comment } })

describe('noteIn', () => {
  it('reads the comment of a request', () => {
    expect(noteIn(harEntry())).toBe('')
    expect(noteIn(commented(' slow\nsince Monday '))).toBe('slow\nsince Monday')
    expect(noteIn(commented('  '))).toBe('')
  })

  it('leaves out the number that Fiddler puts in front', () => {
    expect(noteIn(commented('[#12]'))).toBe('')
    expect(noteIn(commented('[#12] look at this'))).toBe('look at this')
    expect(noteIn(commented('see [#12]'))).toBe('see [#12]')
  })
})

describe('withAnnotations', () => {
  it('writes what another viewer reads back', () => {
    const raw = withAnnotations(harEntry(), 'slow', true)
    expect(raw).toMatchObject({ comment: 'slow', _pinned: true })
    const file = JSON.parse(JSON.stringify(raw)) as typeof raw
    expect([noteIn(file), isPinnedIn(file)]).toEqual(['slow', true])
  })

  it('replaces or removes what the request came with', () => {
    const raw = harEntry({ extra: { comment: 'old', _pinned: true } })
    expect(withAnnotations(raw, 'new', true).comment).toBe('new')
    expect(withAnnotations(raw)).toStrictEqual(harEntry())
    expect(raw).toMatchObject({ comment: 'old', _pinned: true })
  })

  it('leaves the request alone when nothing changed', () => {
    const plain = harEntry()
    expect(withAnnotations(plain)).toBe(plain)
    const numbered = harEntry({ extra: { comment: '[#3] slow' } })
    expect(withAnnotations(numbered, 'slow')).toBe(numbered)
    expect(withAnnotations(numbered, 'slow', true).comment).toBe('[#3] slow')
    // No note, so there is none to remove.
    expect(withAnnotations(commented('[#3]')).comment).toBe('[#3]')
  })
})

describe('annotationsIn', () => {
  const noted = (id: number, comment: string, _pinned = false) => entry(id, { extra: { comment, _pinned } })

  it('collects notes and pins by request', () => {
    expect(annotationsIn([noted(3, 'a'), entry(4), noted(7, '', true)])).toEqual({
      notes: { 3: { text: 'a' } },
      pinnedIds: [7],
    })
  })

  it('takes only what is new for requests that were there before', () => {
    const before = new Map([noted(0, 'a', true), noted(1, 'b')].map((e) => [e.id, e]))
    expect(annotationsIn([noted(0, 'a', true), noted(1, 'c', true), noted(2, 'd')], before)).toEqual({
      notes: { 1: { text: 'c' }, 2: { text: 'd' } },
      pinnedIds: [1],
    })
  })
})

describe('countAnnotations', () => {
  it('counts those on the given requests only', () => {
    const marks = { notes: { 0: { text: 'a' }, 9: { text: 'gone' } }, pinned: new Set([0, 1, 8]) }
    const count = countAnnotations([entry(0), entry(1), entry(2)], marks)
    expect(count).toEqual({ notes: 1, pins: 2 })
    expect(annotationsText(count)).toBe('1 note and 2 pins')
    expect(annotationsText({ notes: 2, pins: 0 })).toBe('2 notes')
    expect(annotationsText({ notes: 0, pins: 0 })).toBe('')
  })
})

describe('sameAnnotations', () => {
  const some = { notes: { 1: { text: 'a' } }, pinnedIds: [1, 2] }

  it('compares what notes say and what is pinned, in any order', () => {
    expect(sameAnnotations({ notes: { 1: { text: 'a' } }, pinnedIds: [2, 1] }, some)).toBe(true)
    expect(sameAnnotations({ ...some, notes: { 1: { text: 'b' } } }, some)).toBe(false)
    expect(sameAnnotations({ ...some, notes: { 2: { text: 'a' } } }, some)).toBe(false)
    expect(sameAnnotations({ ...some, pinnedIds: [1] }, some)).toBe(false)
    expect(sameAnnotations({}, some)).toBe(false)
    expect(sameAnnotations({}, { notes: {}, pinnedIds: [] })).toBe(true)
  })
})
