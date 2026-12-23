import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
// Loaded up front, because the service only does when it is needed.
import '@/har/sample'
import { harEntry } from '@/har/test-utils'
import type { HarLog } from '@/har/types'
import { useAppStore } from '@/store'
import { selectIsDirty } from '@/store/selectors'
import { closeCapture, mergeFile, openFiles, openSample, persistSession } from './capture'
import { parseHarFile } from './parser'
import { clearSession, writeSession } from './session'

vi.hoisted(() => {
  // The app store binds to localStorage on import; Node has no usable one.
  const items = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  })
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => setTimeout(callback, 0))
  const location = { pathname: '/', search: '', hash: '' }
  const replaceState = (_state: unknown, _title: string, url: string) => {
    location.hash = new URL(url, 'https://x.com').hash
  }
  vi.stubGlobal('window', { location, history: { replaceState } })
})

vi.mock(import('./session'), async (original) => ({
  ...(await original()),
  writeSession: vi.fn(),
  clearSession: vi.fn(),
}))
vi.mock('./parser', () => ({ parseHarFile: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const store = useAppStore.getState
const isDirty = () => selectIsDirty(store())
const openCapture = (fileName: string) =>
  store().openCapture({ log: { entries: [harEntry(), harEntry(), harEntry()] }, fileName })

/** Holds the IndexedDB write open so the test can act while it is in flight. */
function holdWrite() {
  let finish = () => {}
  vi.mocked(writeSession).mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)))
  return finish
}

describe('persistSession', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(writeSession).mockReset().mockResolvedValue()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    openCapture('first.har')
  })

  it('saves the remaining entries with their ids and clears the unsaved state', async () => {
    store().removeEntries([0], null)
    await persistSession()
    expect(vi.mocked(writeSession).mock.lastCall?.[0].ids).toEqual([1, 2])
    expect(isDirty()).toBe(false)
  })

  it('keeps a deletion made during the write unsaved', async () => {
    store().removeEntries([0], null)
    const finishWrite = holdWrite()
    const saving = persistSession()
    store().removeEntries([1], null)
    finishWrite()
    await saving
    expect(isDirty()).toBe(true)
  })

  it('does not mark a capture opened during the write', async () => {
    const finishWrite = holdWrite()
    const saving = persistSession()
    openCapture('second.har')
    finishWrite()
    await saving
    expect(store().savedEntries).toBeNull()
  })

  it('replaces the previous capture, but keeps its own last save while saving again', async () => {
    await persistSession()
    expect(clearSession).toHaveBeenCalledOnce()
    expect(vi.mocked(clearSession).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(writeSession).mock.invocationCallOrder[0]!,
    )
    store().removeEntries([0], null)
    await persistSession()
    expect(clearSession).toHaveBeenCalledOnce()
  })

  it('reports a failed save and leaves the changes unsaved until a retry works', async () => {
    await persistSession()
    store().removeEntries([0], null)
    vi.mocked(writeSession).mockRejectedValueOnce(new DOMException('', 'QuotaExceededError'))
    await persistSession({ notify: true })
    expect(toast.success).not.toHaveBeenCalled()
    expect(vi.mocked(toast.error).mock.lastCall?.[1]?.description).toMatch(/out of browser storage/)
    expect(isDirty()).toBe(true)

    await persistSession({ notify: true })
    expect(toast.success).toHaveBeenCalledOnce()
    expect(isDirty()).toBe(false)
  })

  it('reports a capture that could not be saved when it was opened', async () => {
    // IndexedDB rejects with null when a transaction aborts without a cause.
    vi.mocked(writeSession).mockRejectedValueOnce(null)
    await persistSession()
    expect(toast.error).toHaveBeenCalledOnce()
    expect(isDirty()).toBe(true)
  })

  it('stays quiet about a failed save of a capture that is no longer open', async () => {
    let fail = () => {}
    vi.mocked(writeSession).mockReturnValueOnce(new Promise<void>((_, reject) => (fail = () => reject(null))))
    const saving = persistSession()
    openCapture('second.har')
    fail()
    await saving
    expect(toast.error).not.toHaveBeenCalled()
    expect(store().savedEntries).toBeNull()
  })
})

/** A file whose requests start at the given times. */
const harFile = (name: string, ...starts: number[]) => {
  files.set(name, { entries: starts.map((start) => harEntry({ start })) })
  return new File([], name)
}
const files = new Map<string, HarLog>()
/** Counts turns of the event loop rather than time, which a busy computer runs out of. */
async function settle() {
  for (let turn = 0; turn < 20; turn++) await new Promise((resolve) => setTimeout(resolve, 0))
}

describe('with notes and pins', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(writeSession).mockReset().mockResolvedValue()
    vi.mocked(parseHarFile).mockImplementation(async (file) => {
      const log = files.get(file.name)
      if (!log) throw new Error('This is not a HAR file.')
      return log
    })
    store().closeDialog()
    const starts = [100, 200, 300]
    store().openCapture({
      log: { entries: starts.map((start) => harEntry({ start })) },
      fileName: 'first.har',
    })
  })

  const dialog = () => {
    const { dialog } = store()
    return dialog.type === 'discard' ? dialog : null
  }

  it('keeps them on the same requests when another file is merged in', async () => {
    store().setNote(1, 'slow')
    store().togglePinned(2)
    store().select(1)
    store().setQuery('example')
    store().setTimeWindow([0, 50])
    await mergeFile(harFile('second.har', 0, 150))

    const { entries, notes, range } = store()
    expect(entries.map((e) => [e.id, e.startTime - range.start])).toEqual([
      [3, 0],
      [0, 100],
      [4, 150],
      [1, 200],
      [2, 300],
    ])
    expect(notes[1]?.text).toBe('slow')
    expect(store()).toMatchObject({ pinnedIds: [2], selectedId: 1, query: 'example', timeWindow: [100, 150] })
    expect(store().fileName).toBe('first + second.har')
    expect(vi.mocked(writeSession).mock.lastCall?.[0].ids).toEqual([3, 0, 4, 1, 2])
    expect(isDirty()).toBe(false)
  })

  it('does not hand the note of a deleted request to a merged one', async () => {
    store().setNote(2, 'about the deleted one')
    store().togglePinned(2)
    store().removeEntries([2], null)
    await mergeFile(harFile('second.har', 400))
    expect(store().entries.map((e) => e.id)).toEqual([0, 1, 2])
    expect(store()).toMatchObject({ notes: {}, pinnedIds: [] })
  })

  it('keeps the last save of the capture when the merged one does not fit', async () => {
    await persistSession()
    vi.mocked(clearSession).mockClear()
    vi.mocked(writeSession).mockRejectedValueOnce(new DOMException('', 'QuotaExceededError'))
    await mergeFile(harFile('second.har', 400))
    expect(clearSession).not.toHaveBeenCalled()
    expect(isDirty()).toBe(true)
  })

  it.each([
    ['opening a file', () => openFiles([harFile('second.har', 0)]), 'second.har'],
    ['loading the sample', openSample, 'sample-shop.har'],
    ['closing the capture', closeCapture, ''],
  ])('asks before %s deletes them', async (_, act, next) => {
    store().setNote(1, 'slow')
    act()
    await settle()
    expect(store().fileName).toBe('first.har')

    dialog()!.onConfirm()
    await settle()
    expect(store()).toMatchObject({ fileName: next, notes: {} })
  })

  it('does not ask without any, or when only deleted requests had them', async () => {
    store().setNote(1, 'slow')
    store().removeEntries([1], null)
    openFiles([harFile('second.har', 0)])
    await settle()
    expect(dialog()).toBeNull()
    expect(store().fileName).toBe('second.har')
  })

  it('applies the filters of a shared link to the first capture, but not to one opened after closing it', async () => {
    closeCapture()
    await settle()
    window.location.hash = '#q=graphql'
    openFiles([harFile('a.har', 0)])
    await settle()
    expect(store().query).toBe('graphql')

    closeCapture()
    await settle()
    openFiles([harFile('b.har', 0)])
    await settle()
    expect(store()).toMatchObject({ fileName: 'b.har', query: '' })
  })

  it('opens the first file that can be read and merges the rest into it', async () => {
    openFiles([new File([], 'broken.har'), harFile('a.har', 0), harFile('b.har', 10)])
    await settle()
    expect(vi.mocked(toast.error).mock.lastCall?.[0]).toContain('broken.har')
    expect(store().fileName).toBe('a + b.har')
    expect(store().entries).toHaveLength(2)
  })

  it('leaves the capture as it is when no file can be read', async () => {
    openFiles([new File([], 'broken.har')])
    await settle()
    expect(store()).toMatchObject({ fileName: 'first.har', loading: null })
  })
})
