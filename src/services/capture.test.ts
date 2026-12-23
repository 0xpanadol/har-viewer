import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { harEntry } from '@/har/test-utils'
import { useAppStore } from '@/store'
import { selectIsDirty } from '@/store/selectors'
import { persistSession } from './capture'
import { clearSession, writeSession } from './session'

vi.hoisted(() => {
  // The app store binds to localStorage on import; Node has no usable one.
  const items = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  })
})

vi.mock(import('./session'), async (original) => ({
  ...(await original()),
  writeSession: vi.fn(),
  clearSession: vi.fn(),
}))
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
