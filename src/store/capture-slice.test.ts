import { describe, expect, it } from 'vitest'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { harEntry } from '@/har/test-utils'
import type { HarEntry } from '@/har/types'
import { createAppSlice } from './app-slice'
import { createCaptureSlice } from './capture-slice'
import { createFilterSlice } from './filter-slice'
import { createLibrarySlice } from './library-slice'
import { createLiveSlice } from './live-slice'
import { createSelectionSlice } from './selection-slice'
import { selectIsDirty, selectValidation } from './selectors'
import type { AppState } from './types'
import { createUiSlice } from './ui-slice'

function createMemoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    removeItem: (key: string) => {
      map.delete(key)
    },
  }
}

function createTestStore() {
  return create<AppState>()(
    persist(
      (...a) => ({
        ...createAppSlice(...a),
        ...createCaptureSlice(...a),
        ...createFilterSlice(...a),
        ...createLibrarySlice(...a),
        ...createLiveSlice(...a),
        ...createSelectionSlice(...a),
        ...createUiSlice(...a),
      }),
      {
        name: 'test-store',
        storage: createJSONStorage(createMemoryStorage),
      },
    ),
  )
}

function openTestCapture(entries: HarEntry[], ids?: number[]) {
  const useTestStore = createTestStore()
  const log = { version: '1.2', creator: { name: 'test', version: '1.0' }, entries }
  useTestStore.getState().openCapture({ log, fileName: 'test.har', ids, state: ids && {} })
  return useTestStore
}

describe('unsaved changes', () => {
  const open = () => {
    const useTestStore = openTestCapture([harEntry(), harEntry(), harEntry()])
    useTestStore.getState().markSaved(useTestStore.getState().entries)
    return {
      isDirty: () => selectIsDirty(useTestStore.getState()),
      remove: (id: number) => useTestStore.getState().removeEntries([id], null),
      undo: () => useTestStore.getState().undoRemove(),
      save: () => useTestStore.getState().markSaved(useTestStore.getState().entries),
      store: useTestStore,
    }
  }

  it('tracks a deletion until it is undone', () => {
    const { isDirty, remove, undo } = open()
    expect(isDirty()).toBe(false)
    remove(0)
    expect(isDirty()).toBe(true)
    undo()
    expect(isDirty()).toBe(false)
  })

  it('flags an undo of a deletion that was already saved', () => {
    const { isDirty, remove, undo, save } = open()
    remove(0)
    save()
    expect(isDirty()).toBe(false)
    undo()
    expect(isDirty()).toBe(true)
    save()
    expect(isDirty()).toBe(false)
  })

  it('is clean again once undo returns to the saved state', () => {
    const { isDirty, remove, undo, save } = open()
    remove(0)
    save()
    remove(1)
    expect(isDirty()).toBe(true)
    undo()
    expect(isDirty()).toBe(false)
  })

  it('never applies without a capture or to live streams, which are not saved', () => {
    const { isDirty, remove, store } = open()
    store.getState().closeCapture()
    expect(isDirty()).toBe(false)
    store.getState().openLive({ label: 'Live Test' })
    store.getState().upsertLiveEntries([{ id: 1, entry: harEntry() }])
    expect(isDirty()).toBe(false)
    remove(1)
    expect(isDirty()).toBe(false)
  })
})

describe('validation', () => {
  const flaggedIds = (store: ReturnType<typeof openTestCapture>) =>
    selectValidation(store.getState()).map((issue) => issue.entryId)

  it('points at the right request after a session with deletions is restored', () => {
    const store = openTestCapture([harEntry(), harEntry({ url: '' })], [5, 9])
    expect(flaggedIds(store)).toEqual([9])
  })

  it('follows deletions and undo', () => {
    const store = openTestCapture([harEntry(), harEntry({ url: '' })])
    expect(flaggedIds(store)).toEqual([1])
    store.getState().removeEntries([1], null)
    expect(flaggedIds(store)).toEqual([])
    store.getState().undoRemove()
    expect(flaggedIds(store)).toEqual([1])
  })

  it('returns a stable reference and skips live streams', () => {
    const store = openTestCapture([harEntry({ url: '' })])
    expect(selectValidation(store.getState())).toBe(selectValidation(store.getState()))
    store.getState().openLive({ label: 'Live Test' })
    store.getState().upsertLiveEntries([{ id: 1, entry: harEntry({ url: '' }) }])
    expect(flaggedIds(store)).toEqual([])
    expect(selectValidation(store.getState())).toBe(selectValidation(store.getState()))
  })
})

describe('capture-slice live entry upserts', () => {
  it('preserves existing _webSocketMessages when updated entry omits them', () => {
    const useTestStore = createTestStore()

    const store = useTestStore.getState()
    store.openLive({ label: 'Live Test', creator: { name: 'test', version: '1.0' } })

    const raw1 = harEntry({ url: 'https://example.com/ws' })
    store.upsertLiveEntries([{ id: 1, entry: raw1 }])

    const wsMsg = { type: 'receive' as const, time: 100, opcode: 1, data: 'hello' }
    store.appendLiveWsMessages(1, [wsMsg])

    expect(useTestStore.getState().entries[0]?.raw._webSocketMessages).toEqual([wsMsg])

    // Incoming update without _webSocketMessages field
    const raw2 = harEntry({ url: 'https://example.com/ws', status: 200 })
    store.upsertLiveEntries([{ id: 1, entry: raw2 }])

    const updated = useTestStore.getState().entries[0]
    expect(updated?.raw._webSocketMessages).toEqual([wsMsg])
    expect(updated?.status).toBe(200)

    store.closeCapture()
  })

  it('keeps the rest of a batch when one entry is malformed', () => {
    const store = createTestStore()
    store.getState().openLive({ label: 'Live Test' })
    const broken = null as unknown as HarEntry
    store.getState().upsertLiveEntries([
      { id: 1, entry: broken },
      { id: 2, entry: harEntry() },
    ])
    expect(store.getState().entries.map((e) => e.status)).toEqual([0, 200])
  })

  it('preserves _webSocketMessages when the same id appears twice in one batch', () => {
    const useTestStore = createTestStore()
    const store = useTestStore.getState()
    store.openLive({ label: 'Live Test', creator: { name: 'test', version: '1.0' } })

    const wsMsg = { type: 'receive' as const, time: 100, opcode: 1, data: 'hello' }
    const raw1 = { ...harEntry({ url: 'https://example.com/ws' }), _webSocketMessages: [wsMsg] }
    const raw2 = harEntry({ url: 'https://example.com/ws', status: 200 })
    store.upsertLiveEntries([
      { id: 1, entry: raw1 },
      { id: 1, entry: raw2 },
    ])

    const updated = useTestStore.getState().entries[0]
    expect(updated?.raw._webSocketMessages).toEqual([wsMsg])
    expect(updated?.status).toBe(200)

    store.closeCapture()
  })
})

describe('notes and pins that requests come with', () => {
  const noted = (comment: string, _pinned?: boolean) => harEntry({ extra: { comment, _pinned } })

  it('do not come back after a saved capture was left without them', () => {
    const store = createTestStore()
    const log = { entries: [noted('theirs', true)] }
    store.getState().openCapture({ log, fileName: 'a.har', state: { notes: {}, pinnedIds: [] } })
    expect(store.getState()).toMatchObject({ notes: {}, pinnedIds: [] })
  })

  it('follow a live capture, but not over what the user did with them', () => {
    const store = createTestStore()
    const live = store.getState()
    live.openLive({ label: 'proxy' })
    live.snapshotLive([{ id: 1, entry: noted('one', true) }])
    live.upsertLiveEntries([{ id: 2, entry: noted('two') }])
    expect(store.getState()).toMatchObject({
      notes: { 1: { text: 'one' }, 2: { text: 'two' } },
      pinnedIds: [1],
    })

    live.setNote(1, 'mine')
    live.removeNote(2)
    live.togglePinned(1)
    live.upsertLiveEntries([{ id: 1, entry: noted('one', true) }])
    live.snapshotLive([1, 2].map((id) => ({ id, entry: noted(id === 1 ? 'one' : 'two', id === 1) })))
    expect(store.getState()).toMatchObject({ notes: { 1: { text: 'mine' } }, pinnedIds: [] })

    live.upsertLiveEntries([{ id: 1, entry: noted('changed there') }])
    expect(store.getState().notes[1]?.text).toBe('changed there')
  })
})
