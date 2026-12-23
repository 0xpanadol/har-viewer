import { beforeEach, expect, it } from 'vitest'
import { harEntry } from '@/har/test-utils'
import { useAppStore } from './index'
import { selectFollowedSide, selectSeenSet } from './selectors'

const store = useAppStore.getState
const START = Date.UTC(2026, 0, 1)

const arrive = (...ids: number[]) =>
  store().upsertLiveEntries(ids.map((id) => ({ id, entry: harEntry({ start: id * 1000, time: 0 }) })))
const followed = () => selectFollowedSide(store())

beforeEach(() => {
  store().closeCapture()
  store().setSort({ column: null, direction: 'asc' })
  store().openLive({ label: 'proxy' })
  arrive(0, 1, 2)
})

it('follows a live capture until a request is selected', () => {
  expect(followed()).toBe('end')
  store().inspect(1)
  arrive(3)
  expect(followed()).toBeNull()
  expect([...selectSeenSet(store())]).toEqual([0, 1, 2])

  // Another request doesn't make those that came in since look seen.
  store().select(3)
  expect(selectSeenSet(store()).has(3)).toBe(false)
  store().setFollowing(true)
  expect(followed()).toBe('end')
})

it('knows where the newest requests are', () => {
  store().setSort({ column: 'start', direction: 'desc' })
  expect(followed()).toBe('start')
  store().setSort({ column: 'size', direction: 'desc' })
  expect(followed()).toBeNull()
  store().setFollowing(true)
  expect(followed()).toBe('end')
  expect(store().sort.column).toBeNull()
})

it('keeps a closer look at the end there, but not one at what was before', () => {
  store().setZoom('shared', { start: START + 1500, end: START + 2000 })
  arrive(3)
  expect(store().zooms.shared).toEqual({ start: START + 2500, end: START + 3000 })
  store().setZoom('shared', { start: START + 1000, end: START + 1500 })
  arrive(4)
  expect(followed()).toBeNull()
  expect(store().zooms.shared).toEqual({ start: START + 1000, end: START + 1500 })
  store().setFollowing(true)
  expect(store().zooms.shared).toEqual({ start: START + 3500, end: START + 4000 })
})

it('has nothing to follow in a file', () => {
  store().openCapture({ log: { version: '1.2', pages: [], entries: [harEntry()] }, fileName: 'a.har' })
  store().select(0)
  expect(store().seenEntries).toBeNull()
  store().setFollowing(true)
  expect(followed()).toBeNull()
})
