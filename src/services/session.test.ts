import { beforeEach, describe, expect, it, vi } from 'vitest'
import { harEntry } from '@/har/test-utils'
import { nextTurn, settle } from './test-utils'

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
/** Files have a character for each of their requests, which is the note on it unless it is an x. */
vi.mock('./parser', () => ({
  parseHarFile: async (file: File) => ({
    entries: [...(await file.text())].map((note) =>
      harEntry({ extra: note === 'x' ? {} : { comment: note } }),
    ),
  }),
}))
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
    while (browser.locks.has(name)) {
      if (options.ifAvailable) return callback(null)
      if (options.signal?.aborted) throw new DOMException('', 'TimeoutError')
      await nextTurn()
    }
    browser.locks.add(name)
    mine.add(name)
    await callback({ name })
    browser.locks.delete(name)
    mine.delete(name)
  }
  const query = async () => ({ held: [...browser.locks].map((name) => ({ name })) })
  return { request, query }
}

/** Loads a fresh copy of the app's modules, which is what a page load in a tab amounts to. */
async function openTab({
  sessionStorage = new FakeStorage(),
  supportsLocks = true,
  hash = '',
}: { sessionStorage?: FakeStorage; supportsLocks?: boolean; hash?: string } = {}) {
  vi.resetModules()
  const mine = new Set<string>()
  const focus = () => {
    vi.stubGlobal('sessionStorage', sessionStorage)
    vi.stubGlobal('navigator', supportsLocks ? { locks: locksOfTab(mine) } : {})
  }
  focus()
  window.location.hash = hash
  const { useAppStore } = await import('@/store')
  const { trackSessionState } = await import('./session')
  const capture = await import('./capture')
  const library = await import('./library')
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
    saved: () => store().savedCaptures!.map((c) => c.fileName),
    /** What is saved with a name, which has to be there. */
    find: (fileName: string) => store().savedCaptures!.find((c) => c.fileName === fileName)!,
    async open(fileName: string, requests = 2) {
      focus()
      capture.openFiles([new File(['x'.repeat(requests)], fileName, { lastModified: 1 })])
      await settle()
    },
    /** Does something with the capture or the saved ones, and waits for it. */
    async act(action: (services: typeof capture & typeof library) => unknown) {
      focus()
      action({ ...capture, ...library })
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

beforeEach(() => {
  browser = { captures: new Map(), storage: new FakeStorage(), locks: new Set(), room: Infinity }
  vi.clearAllMocks()
  vi.stubGlobal('localStorage', browser.storage)
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => void nextTurn().then(callback))
  vi.stubGlobal('window', {
    location: { pathname: '/', search: '', hash: '' },
    history: {
      replaceState: (_state: unknown, _title: string, url: string) =>
        (window.location.hash = new URL(url, 'https://x.com').hash),
    },
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
    const controller = new AbortController()
    void nextTurn().then(() => controller.abort())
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

  it('leaves a new tab empty while the last session is still open, and lists it', async () => {
    const first = await openTab()
    await first.open('a.har')
    const second = await openTab()
    expect(second.store().log).toBeNull()
    expect(second.find('a.har')).toMatchObject({ requests: 2, isOpen: false, isOpenElsewhere: true })
  })

  it('gives a duplicated tab a copy, which is saved as one', async () => {
    const first = await openTab()
    await first.open('a.har')
    first.store().setNote(0, 'original')
    const second = await first.duplicate()
    expect([second.fileName(), second.notes()]).toEqual(['a.har', ['original']])

    second.store().setNote(0, 'changed in the copy')
    first.focus()
    expect((await first.reload()).notes()).toEqual(['original'])
    second.focus()
    expect((await second.reload()).notes()).toEqual(['changed in the copy'])
  })

  it('stays empty on reload once the capture is closed, and so does a new tab', async () => {
    const tab = await openTab()
    await tab.open('a.har')
    await tab.closeCapture()
    expect((await tab.reload()).store().log).toBeNull()
    tab.close()
    const another = await openTab()
    expect(another.store().log).toBeNull()
    expect(another.saved()).toEqual(['a.har'])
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

  it('keeps the latest 20, those with notes or pins, and those that are open', async () => {
    const other = await openTab()
    await other.open('open.har')
    const tab = await openTab()
    await tab.open('noted.har')
    tab.store().setNote(0, 'mine')
    for (let i = 1; i <= 23; i++) await tab.open(`${i}.har`)
    const latest = Array.from({ length: 21 }, (_, i) => `${23 - i}.har`)
    expect(tab.saved()).toEqual([...latest, 'noted.har', 'open.har'])
    const records = Object.keys(browser.storage).filter((key) => key.startsWith('har-viewer:session:'))
    expect(records).toHaveLength(browser.captures.size)
  })

  it('makes room by removing the oldest, but never what has notes or is open', async () => {
    const other = await openTab()
    await other.open('other.har')
    const tab = await openTab()
    for (const name of ['noted.har', 'old.har', 'older.har', 'last.har']) await tab.open(name)
    await tab.act(({ openSaved }) => openSaved(tab.find('noted.har')))
    tab.store().setNote(0, 'mine')
    browser.room = 5
    await tab.open('new.har')
    expect(tab.saved()).toEqual(['new.har', 'noted.har', 'last.har', 'older.har', 'other.har'])
    expect(tab.store().savedEntries).toBe(tab.store().entries)

    browser.room = 2
    await tab.open('newest.har')
    expect(tab.saved()).toEqual(['noted.har', 'other.har'])
    expect(tab.store().savedEntries).toEqual([])
    expect(toast.error).toHaveBeenCalledOnce()
  })

  it('works without locks: a reload keeps its session and a new tab can open any', async () => {
    const first = await openTab({ supportsLocks: false })
    await first.open('a.har')
    const second = await openTab({ supportsLocks: false })
    expect(second.store().log).toBeNull()
    await second.act(({ openSaved }) => openSaved(second.find('a.har')))
    expect(second.fileName()).toBe('a.har')
    await second.open('b.har')
    first.focus()
    expect((await first.reload()).fileName()).toBe('a.har')
    second.focus()
    expect((await second.reload()).fileName()).toBe('b.har')
  })
})

describe('saved captures', () => {
  it('are what was opened before, and go on where the user left them', async () => {
    const tab = await openTab()
    await tab.open('a.har', 3)
    tab.store().setNote(2, 'slow')
    tab.store().setQuery('api')
    tab.store().removeEntries([0], null)
    await tab.open('b.har', 1)
    expect(tab.store()).toMatchObject({ fileName: 'b.har', query: '', notes: {} })
    expect(tab.saved()).toEqual(['b.har', 'a.har'])
    expect(tab.find('a.har')).toMatchObject({ requests: 2, host: 'example.com', notes: 1, pins: 0 })

    await tab.act(({ openSaved }) => openSaved(tab.find('a.har')))
    expect(tab.store()).toMatchObject({ fileName: 'a.har', query: 'api', loading: null })
    expect(tab.store().entries.map((e) => e.id)).toEqual([1, 2])
    expect(tab.notes()).toEqual(['slow'])
    expect(tab.saved()).toEqual(['a.har', 'b.har'])
    expect((await tab.reload()).fileName()).toBe('a.har')
  })

  it('can be opened in a tab of their own by a link', async () => {
    const tab = await openTab()
    await tab.open('a.har')
    await tab.open('b.har')
    const second = await openTab({ hash: `#capture=${tab.find('a.har').id}` })
    expect(second.fileName()).toBe('a.har')
    expect(window.location.hash).toBe('')
    expect(second.store().query).toBe('')

    await openTab({ hash: '#capture=gone' })
    expect(toast.error).toHaveBeenCalledOnce()
  })

  it('stay with the tab that has them open', async () => {
    const first = await openTab()
    await first.open('a.har')
    const second = await openTab()
    await second.open('b.har')
    await second.act(({ openSaved }) => openSaved(second.find('a.har')))
    await settle()
    expect(toast.error).toHaveBeenCalledOnce()
    expect(second.store()).toMatchObject({ fileName: 'b.har', loading: null })
  })

  it('can be deleted, which can be undone', async () => {
    const tab = await openTab()
    await tab.open('a.har')
    tab.store().setNote(0, 'mine')
    await tab.open('b.har')
    const [a, b] = [tab.find('a.har'), tab.find('b.har')]
    await tab.act(({ deleteCaptures }) => deleteCaptures([a]))
    expect(tab.saved()).toEqual(['b.har'])
    const undo = () => toast.mock.lastCall![1] as { action: { onClick: () => void }; onAutoClose: () => void }
    await tab.act(() => undo().action.onClick())
    expect(tab.saved()).toEqual(['b.har', 'a.har'])

    await tab.act(({ deleteOpenCapture }) => deleteOpenCapture())
    expect(tab.store().log).toBeNull()
    expect(tab.saved()).toEqual(['a.har'])
    await tab.act(() => undo().action.onClick())
    expect(tab.fileName()).toBe('b.har')

    await tab.act(({ deleteCaptures }) => deleteCaptures([a]))
    await tab.act(() => undo().onAutoClose())
    expect([...browser.captures.keys()]).toEqual([b.id])
  })

  it('can be renamed, whether they are open or not', async () => {
    const tab = await openTab()
    await tab.open('a.har')
    await tab.open('b.har')
    await tab.act(({ renameCapture }) => renameCapture(tab.find('a.har'), 'before'))
    await tab.act(({ renameCapture }) => renameCapture(tab.find('b.har'), 'after'))
    expect(tab.saved()).toEqual(['after', 'before'])
    const reloaded = await tab.reload()
    expect(reloaded.fileName()).toBe('after')
    await reloaded.act(({ openSaved }) => openSaved(reloaded.find('before')))
    expect(reloaded.fileName()).toBe('before')
  })

  it('are replaced when the same file is opened again, unless they have notes or pins', async () => {
    const tab = await openTab()
    await tab.open('a.har')
    await tab.open('a.har', 3)
    expect(tab.saved()).toEqual(['a.har', 'a.har'])
    await tab.open('a.har', 3)
    expect(tab.store().savedCaptures!.map((c) => c.requests)).toEqual([3, 2])
    expect(toast).not.toHaveBeenCalled()

    tab.store().togglePinned(1)
    await tab.open('a.har', 3)
    expect(tab.store().savedCaptures!.map((c) => c.pins)).toEqual([0, 1, 0])
    expect(toast.mock.lastCall![1]).toMatchObject({ description: 'That one has your 1 pin.' })
  })

  it('are replaced as well when all their notes are those of the file', async () => {
    const tab = await openTab()
    const noted = new File(['abx'], 'noted.har', { lastModified: 1 })
    const openNoted = () => tab.act(({ openFiles }) => openFiles([noted]))
    await openNoted()
    await openNoted()
    expect(tab.saved()).toEqual(['noted.har'])
    expect(toast.mock.calls.map(([message]) => message as string)).toEqual(
      Array(2).fill('noted.har came with 2 notes'),
    )

    tab.store().setNote(0, 'mine')
    await openNoted()
    expect(tab.saved()).toEqual(['noted.har', 'noted.har'])
    expect(toast.mock.lastCall![0]).toBe('You opened noted.har before')
  })

  it('include those from before they were listed', async () => {
    const log = { entries: [harEntry({ url: 'https://old.com/' }), harEntry()] }
    browser.captures.set('old', { fileName: 'old.har', log, ids: [0, 1], savedAt: 1 })
    browser.storage.setItem(
      'har-viewer:session:old',
      JSON.stringify({ usedAt: 1, state: { pinnedIds: [1] } }),
    )
    const other = await openTab()
    await other.open('a.har')
    expect(other.saved()).toEqual(['a.har', 'old.har'])
    expect(other.find('old.har')).toMatchObject({ requests: 2, notes: 0, pins: 1, files: [] })
  })

  it('are not touched by a live capture, even when a file is merged into that', async () => {
    const tab = await openTab()
    await tab.open('a.har')
    tab.store().openLive({ label: 'proxy' })
    await tab.act(({ mergeFile }) => mergeFile(new File(['x'], 'b.har')))
    await tab.act(({ refreshCaptures }) => refreshCaptures())
    expect(tab.saved()).toEqual(['proxy + b.har', 'a.har'])
    expect(tab.find('a.har').requests).toBe(2)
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
