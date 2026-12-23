import { createStore, del, delMany, get, keys, set } from 'idb-keyval'
import type { HarLog } from '@/har/types'
import { tryStorage } from '@/lib/web-storage'
import { useAppStore } from '@/store'
import {
  deleteSessionState,
  pickSessionState,
  readSessionState,
  sameSessionState,
  sessionStateIds,
  writeSessionState,
  type SessionState,
} from '@/store/session-state'

/*
 * Every tab saves its capture as a session of its own, so tabs can't overwrite each other. A tab
 * holds a lock on its session while it is open. The sessions of closed tabs stay for a while: the
 * next new tab continues with the latest one, and reopening a closed tab brings its own back.
 */

/** Capture payloads are too large for localStorage, so they live in IndexedDB, keyed by session. */
const store = createStore('har-viewer', 'session')
/** Names this tab's session. In sessionStorage, so it outlives reloads and closing the tab. */
const TAB_KEY = 'har-viewer:session'
const CLOSED_SESSIONS_KEPT = 5
/** A reload can ask for its session just before the page it replaces has let go of it. */
const RELOAD_GRACE_MS = 1000

export interface StoredSession {
  fileName: string
  log: HarLog
  /** Stable entry ids, aligned with log.entries, so pins/notes survive deletions + reloads. */
  ids: number[]
  savedAt: number
}

export interface RestoredSession extends StoredSession {
  state: Partial<SessionState>
  /** Another open tab has this session, so this tab goes on with a copy that isn't saved yet. */
  copied: boolean
}

let tabSession: string | null = null

function adoptSession(id: string): string {
  tabSession = id
  tryStorage(() => sessionStorage.setItem(TAB_KEY, id))
  return id
}

function startSession(): string {
  const id = Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join('')
  void claim(id)
  return adoptSession(id)
}

/* ─── Which sessions are open ─── */

/** Missing on insecure origins, such as a plain http:// address on the local network. */
const locks = () => (navigator as Partial<Navigator>).locks
const lockName = (id: string) => `har-viewer:session:${id}`

/** Takes a session for as long as this page lives; false when another tab has it. */
function claim(id: string, options: LockOptions = { ifAvailable: true }): Promise<boolean> {
  return new Promise((resolve) => {
    locks()
      ?.request(lockName(id), options, (lock) => {
        resolve(lock !== null)
        return lock && new Promise(() => {})
      })
      .catch(() => resolve(false))
    if (!locks()) resolve(false)
  })
}

const claimAfterReload = async (id: string) =>
  !locks() || (await claim(id, { signal: AbortSignal.timeout(RELOAD_GRACE_MS) }))

/** Latest first. */
async function savedSessions(): Promise<string[]> {
  const ids = await keys<string>(store)
  const usedAt = new Map(ids.map((id) => [id, readSessionState(id).usedAt]))
  return ids.toSorted((a, b) => usedAt.get(b)! - usedAt.get(a)!)
}

/** Removes what closed tabs left behind, except the latest few. Tells whether that freed any space. */
async function removeClosedSessions(keep: number): Promise<boolean> {
  const held = (await locks()?.query())?.held ?? []
  const open = new Set(held.map((lock) => lock.name))
  const isClosed = (id: string) => id !== tabSession && !open.has(lockName(id))
  const saved = await savedSessions()
  const doomed = saved.filter(isClosed).slice(keep)
  await delMany(doomed, store)
  const stateOnly = sessionStateIds().filter((id) => isClosed(id) && !saved.includes(id))
  for (const id of [...doomed, ...stateOnly]) deleteSessionState(id)
  return doomed.length > 0
}

/* ─── This tab's session ─── */

let queue: Promise<unknown> = Promise.resolve()

/** A write that needs a second try must still finish before anything asked for after it. */
function inOrder<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task)
  queue = result.catch(() => {})
  return result
}

export const isQuotaError = (error: unknown) => error instanceof Error && error.name === 'QuotaExceededError'

/** Rejects when the browser refuses the write, e.g. over quota, so callers can tell the user. */
export function writeSession(session: StoredSession): Promise<void> {
  const id = tabSession ?? startSession()
  return inOrder(async () => {
    try {
      await set(id, session, store)
    } catch (error) {
      // Without locks there is no telling which sessions are in use, so none can make room.
      if (!isQuotaError(error) || !locks() || !(await removeClosedSessions(0))) throw error
      await set(id, session, store)
    }
    void removeClosedSessions(CLOSED_SESSIONS_KEPT).catch((error: unknown) =>
      console.warn('Could not remove old sessions', error),
    )
  })
}

export function clearSession(): Promise<void> {
  const id = tabSession
  if (id === null) return Promise.resolve()
  return inOrder(() => del(id, store)).catch((error: unknown) =>
    console.warn('Could not clear session', error),
  )
}

/** Keeps the filters, selection, pins and notes of the open capture with its session. */
export function trackSessionState(): () => void {
  return useAppStore.subscribe((state, previous) => {
    if (state.log === null) {
      if (tabSession !== null && previous.log !== null && previous.source === 'file') {
        deleteSessionState(tabSession)
      }
      return
    }
    if (state.source === 'live') return
    if (state.log === previous.log && sameSessionState(state, previous)) return
    writeSessionState(tabSession ?? startSession(), pickSessionState(state))
  })
}

async function load(id: string): Promise<StoredSession | null> {
  const session = await get<StoredSession>(id, store)
  return session && Array.isArray(session.log?.entries) ? session : null
}

/** The session this tab had before a reload, or the one used last when the tab is new. */
async function findSession(): Promise<RestoredSession | null> {
  const previous = tryStorage(() => sessionStorage.getItem(TAB_KEY))
  const candidates = previous === null ? await savedSessions() : [previous]
  for (const id of candidates) {
    const claimed = previous === null ? await claim(id) : await claimAfterReload(id)
    const session = await load(id)
    // A tab that closed its capture keeps its place, so it doesn't pick up someone else's on reload.
    if (claimed && (session || previous !== null)) adoptSession(id)
    if (!session) continue
    const { state } = readSessionState(id)
    if (!claimed) startSession()
    return { ...session, state, copied: !claimed }
  }
  return null
}

export async function restoreSession(): Promise<RestoredSession | null> {
  try {
    return await findSession()
  } catch (error) {
    console.warn('Could not read session from IndexedDB', error)
    return null
  }
}
