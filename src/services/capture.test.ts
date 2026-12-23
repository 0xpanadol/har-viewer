import { beforeEach, describe, expect, it, vi } from 'vitest'
import { harEntry } from '@/har/test-utils'
import { useAppStore } from '@/store'
import { selectIsDirty } from '@/store/selectors'
import { persistSession } from './capture'
import { writeSession } from './session'

vi.hoisted(() => {
  // The app store binds to localStorage on import; Node has no usable one.
  const items = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  })
})

vi.mock('./session', () => ({ writeSession: vi.fn(), readSession: vi.fn(), clearSession: vi.fn() }))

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
    vi.mocked(writeSession).mockReset().mockResolvedValue()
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
    expect(isDirty()).toBe(false)
  })
})
