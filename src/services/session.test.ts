import { beforeEach, describe, expect, it, vi } from 'vitest'
import { harEntry } from '@/har/test-utils'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('idb-keyval', () => ({
  createStore: vi.fn(),
  get: async (id: string) => browser.captures.get(id),
  set: async (id: string, value: unknown) => {
    if (browser.captures.size >= browser.room && !browser.captures.has(id)) {
      throw new DOMException('', 'QuotaExceededError')
    }
    browser.captures.set(id, structuredClone(value))
  },
  del: async (id: string) => browser.captures.delete(id),
  delMany: async (ids: string[]) => ids.forEach((id) => browser.captures.delete(id)),
  keys: async () => [...browser.captures.keys()],
}))

/** Like the real thing, its items are its own enumerable properties. */
class FakeStorage {
  [key: string]: unknown
  getItem(key: string) {
    return Object.hasOwn(this, key) ? this[key] : null
  }
  setItem(key: string, value: string) {
    this[key] = value
  }
  removeItem(key: string) {
    delete this[key]
  }
}

/** What all tabs share. */
let browser: { captures: Map<string, unknown>; storage: FakeStorage; locks: Set<string>; room: number }

function locksOfTab(mine: Set<string>) {
  const request = async (name: string, options: LockOptions, callback: (lock: object | null) => unknown) => {
    const deadline = options.signal && new Promise((resolve) => (options.signal!.onabort = resolve))
    if (browser.locks.has(name)) {
      if (options.ifAvailable) return callback(null)
      await deadline
      throw new DOMException('', 'TimeoutError')
    }
    browser.locks.add(name)
    mine.add(name)
    return callback({ name })
  }
  const query = async () => ({ held: [...browser.locks].map((name) => ({ name })) })
  return { request, query }
}

/** Loads a fresh copy of the app's modules, which is what a page load in a tab amounts to. */
async function openTab({
  sessionStorage = new FakeStorage(),
  supportsLocks = true,
}: { sessionStorage?: FakeStorage; supportsLocks?: boolean } = {}) {
  vi.resetModules()
  const mine = new Set<string>()
  const focus = () => {
    vi.stubGlobal('sessionStorage', sessionStorage)
    vi.stubGlobal('navigator', supportsLocks ? { locks: locksOfTab(mine) } : {})
  }
  focus()
  const { useAppStore } = await import('@/store')
  const { trackSessionState } = await import('./session')
  const capture = await import('./capture')
  trackSessionState()
  await capture.restoreSession()
  await settle()

  const store = useAppStore.getState
  const release = () => mine.forEach((name) => browser.locks.delete(name))
  return {
    store,
    sessionStorage,
    focus,
    fileName: () => store().fileName,
    notes: () => Object.values(store().notes).map((note) => note.text),
    async open(fileName: string, requests = 2) {
      focus()
      store().openCapture({ log: { entries: Array.from({ length: requests }, () => harEntry()) }, fileName })
      await capture.persistSession()
      await settle()
    },
    async closeCapture() {
      focus()
      capture.closeCapture()
      await settle()
    },
    save: async () => {
      focus()
      await capture.persistSession()
      await settle()
    },
    rehydrate: () => useAppStore.persist.rehydrate(),
    close: release,
    async reload() {
      release()
      return openTab({ sessionStorage, supportsLocks })
    },
    /** Chrome's "Duplicate tab" copies sessionStorage while the original stays open. */
    duplicate: () =>
      openTab({ sessionStorage: Object.assign(new FakeStorage(), sessionStorage), supportsLocks }),
  }
}

/** Lets work that nothing waits for, such as removing old sessions, finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

beforeEach(() => {
  browser = { captures: new Map(), storage: new FakeStorage(), locks: new Set(), room: Infinity }
  vi.stubGlobal('localStorage', browser.storage)
  vi.stubGlobal('window', {
    location: { pathname: '/', search: '', hash: '' },
    history: { replaceState: vi.fn() },
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
    const controller = new AbortController()
    setTimeout(() => controller.abort(), 5)
    return controller.signal
  })
  // Sessions are ordered by when they were last used.
  let now = 0
  vi.spyOn(Date, 'now').mockImplementation(() => ++now)
})

describe('sessions', () => {
  it('starts empty', async () => {
    expect((await openTab()).store().log).toBeNull()
  })

  it('brings the capture back after a reload with its notes, pins, filters and view', async () => {
    const tab = await openTab()
    await tab.open('a.har', 3)
    tab.store().removeEntries([0], null)
    await tab.save()
    tab.store().setNote(2, 'slow')
    tab.store().togglePinned(1)
    tab.store().setQuery('api')
    tab.store().setView('waterfall')

    const { store } = await tab.reload()
    expect(store().fileName).toBe('a.har')
    expect(store().entries.map((e) => e.id)).toEqual([1, 2])
    expect(store().notes[2]?.text).toBe('slow')
    expect(store()).toMatchObject({ pinnedIds: [1], query: 'api', view: 'waterfall' })
  })

  it('keeps the captures and notes of two tabs apart', async () => {
    const first = await openTab()
    await first.open('a.har')
    const second = await openTab()
    await second.open('b.har')
    first.store().setNote(0, 'about a')
    second.store().setNote(1, 'about b')
    await first.save()

    const a = await first.reload()
    const b = await second.reload()
    expect([a.fileName(), a.notes()]).toEqual(['a.har', ['about a']])
    expect([b.fileName(), b.notes()]).toEqual(['b.har', ['about b']])
  })

  it('continues in a new tab with the session used last, once its tab is closed', async () => {
    const first = await openTab()
    await first.open('a.har')
    const second = await openTab()
    await second.open('b.har')
    first.store().setNote(0, 'about a')
    first.close()
    second.close()

    const tab = await openTab()
    expect([tab.fileName(), tab.notes()]).toEqual(['a.har', ['about a']])
    expect(browser.captures.size).toBe(2)
  })

  it.each([
    ['a new tab', () => openTab()],
    ['a duplicated tab', (tab: Awaited<ReturnType<typeof openTab>>) => tab.duplicate()],
  ])('gives %s a copy of a session that is open elsewhere', async (_, openAnother) => {
    const first = await openTab()
    await first.open('a.har')
    first.store().setNote(0, 'original')
    const second = await openAnother(first)
    expect([second.fileName(), second.notes()]).toEqual(['a.har', ['original']])

    second.store().setNote(0, 'changed in the copy')
    const reloaded = await first.reload()
    expect([reloaded.fileName(), reloaded.notes()]).toEqual(['a.har', ['original']])
  })

  it('gives up an untouched copy without asking, but not one with changed notes', async () => {
    const first = await openTab()
    await first.open('a.har')
    first.store().setNote(0, 'original')
    const untouched = await openTab()
    await untouched.closeCapture()
    expect(untouched.store().log).toBeNull()

    const changed = await first.duplicate()
    changed.store().setNote(1, 'another')
    await changed.closeCapture()
    expect(changed.store().dialog.type).toBe('discard')
    expect(changed.fileName()).toBe('a.har')
  })

  it('saves the copy, so it survives a reload of its own', async () => {
    const first = await openTab()
    await first.open('a.har')
    const second = await openTab()
    second.store().setNote(1, 'in the copy')
    first.focus()
    await first.closeCapture()
    second.focus()
    expect((await second.reload()).notes()).toEqual(['in the copy'])
  })

  it('stays empty on reload once the capture is closed, whatever other tabs have open', async () => {
    const other = await openTab()
    await other.open('other.har')
    const tab = await openTab()
    await tab.open('a.har')
    await tab.closeCapture()
    expect((await tab.reload()).store().log).toBeNull()
    expect(browser.captures.size).toBe(1)
  })

  it('takes over the session saved before every tab had its own', async () => {
    browser.captures.set('current', {
      fileName: 'old.har',
      log: { entries: [harEntry(), harEntry()] },
      ids: [4, 7],
      savedAt: 1,
    })
    const state = {
      theme: 'dark',
      query: 'api',
      pinnedIds: [7],
      notes: { 7: { text: 'mine', updatedAt: 1 } },
    }
    browser.storage.setItem('har-viewer:state', JSON.stringify({ state, version: 2 }))

    const tab = await openTab()
    expect(tab.store()).toMatchObject({ fileName: 'old.har', theme: 'dark', query: 'api', pinnedIds: [7] })
    expect(tab.notes()).toEqual(['mine'])
    expect((await tab.reload()).notes()).toEqual(['mine'])
    expect(browser.captures.size).toBe(1)
  })

  it('keeps only the latest sessions of closed tabs, and those of every open tab', async () => {
    const oldest = await openTab()
    await oldest.open('oldest.har')
    const tabs = []
    for (let i = 0; i < 8; i++) {
      const tab = await openTab()
      await tab.open(`${i}.har`)
      tabs.push(tab)
    }
    tabs.forEach((tab) => tab.close())
    await oldest.save()
    const names = [...browser.captures.values()].map((value) => (value as { fileName: string }).fileName)
    expect(names.toSorted()).toEqual(['3.har', '4.har', '5.har', '6.har', '7.har', 'oldest.har'])
    expect(Object.keys(browser.storage).filter((key) => key.startsWith('har-viewer:session:'))).toHaveLength(
      6,
    )
  })

  it('makes room for a new capture by removing the sessions of closed tabs', async () => {
    const closed = await openTab()
    await closed.open('closed.har')
    const other = await openTab()
    await other.open('other.har')
    const tab = await openTab()
    closed.close()
    await tab.closeCapture()
    browser.room = 2
    await tab.open('new.har')
    expect(tab.store().savedEntries).toBe(tab.store().entries)
    expect((await other.reload()).fileName()).toBe('other.har')

    const last = await openTab()
    await last.open('too-much.har')
    expect(last.store().savedEntries).toEqual([])
  })

  it('works without locks: a reload keeps its session and a new tab gets a copy', async () => {
    const first = await openTab({ supportsLocks: false })
    await first.open('a.har')
    const second = await openTab({ supportsLocks: false })
    expect(second.fileName()).toBe('a.har')
    await second.open('b.har')
    expect((await first.reload()).fileName()).toBe('a.har')
    expect((await second.reload()).fileName()).toBe('b.har')
  })
})

describe('preferences', () => {
  it('are shared between tabs, and a busy tab does not put old ones back', async () => {
    const first = await openTab()
    const second = await openTab()
    first.store().setTheme('dark')
    second.store().setQuery('anything')
    await second.rehydrate()
    expect(second.store().theme).toBe('dark')
    expect((await openTab()).store().theme).toBe('dark')
  })

  it('leave the sidebar of other open tabs alone', async () => {
    const first = await openTab()
    const second = await openTab()
    first.store().setSidebarOpen(false)
    await second.rehydrate()
    expect(second.store().sidebarOpen).toBe(true)
    expect((await openTab()).store().sidebarOpen).toBe(false)
  })
})
