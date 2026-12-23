import { createStore, delMany, get, keys, set } from 'idb-keyval'
import type { Annotations } from '@/har/annotations'
import { mainHost, type CaptureInfo, type SourceFile } from '@/har/capture-info'
import { captureRange, toEntries } from '@/har/parse'
import type { HarLog } from '@/har/types'
import { pick } from '@/lib/pick'
import { tryStorage } from '@/lib/web-storage'
import { useAppStore, type AppState } from '@/store'
import type { SavedCapture } from '@/store/library-slice'
import { selectCaptureInfo } from '@/store/selectors'
import {
  changeRecord,
  pickSessionState,
  readRecord,
  recordIds,
  removeRecord,
  sameSessionState,
  writeRecord,
  type SessionRecord,
  type SessionState,
} from '@/store/session-state'
import { claim, claimSoon, hasLocks, openElsewhere, release } from './session-locks'

/*
 * Every capture is saved as a session of its own, which a tab holds a lock on while it shows it. Two
 * tabs therefore can't overwrite each other's. A session stays when its capture or its tab is closed,
 * so that any tab can go on with it.
 */

/** Capture payloads are too large for localStorage, so they live in IndexedDB, keyed by session. */
const store = createStore('har-viewer', 'session')
/** Names this tab's session. In sessionStorage, so it outlives reloads and closing the tab. */
const TAB_KEY = 'har-viewer:session'
/** What a tab has there that shows none, after its capture was closed. */
const NONE = ''
/** Of those without notes or pins. The others stay until they are deleted. */
const SESSIONS_KEPT = 20
/** How long deleting something can be undone at least. */
const UNDO_MS = 60_000

export interface StoredSession {
  fileName: string
  log: HarLog
  /** Stable entry ids, aligned with log.entries, so pins/notes survive deletions + reloads. */
  ids: number[]
  savedAt: number
}

export interface RestoredSession extends StoredSession {
  files: SourceFile[]
  state: Partial<SessionState>
  /** Another open tab has this session, so this tab goes on with a copy that isn't saved yet. */
  copied: boolean
}

/* ─── This tab's session ─── */

let tabSession: string | null = null

export const currentSession = () => tabSession

const rememberTabSession = (id: string) => tryStorage(() => sessionStorage.setItem(TAB_KEY, id))

function adoptSession(id: string): string {
  tabSession = id
  rememberTabSession(id)
  return id
}

function startSession(): string {
  const id = Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join('')
  void claim(id)
  return adoptSession(id)
}

let queue: Promise<unknown> = Promise.resolve()

/** A write that needs a second try must still finish before anything asked for after it. */
function inOrder<T>(task: () => Promise<T> | T): Promise<T> {
  const result = queue.then(task)
  queue = result.catch(() => {})
  return result
}

/** The next capture gets a session of its own. This one stays as it was saved last, for any tab. */
export function leaveSession(): void {
  const id = tabSession
  if (id === null) return
  tabSession = null
  rememberTabSession(NONE)
  changeRecord(id, { isLeft: true })
  void inOrder(() => release(id))
}

const isSameCapture = (a: AppState, b: AppState) =>
  a.log === b.log && a.entries === b.entries && a.fileName === b.fileName && sameSessionState(a, b)

/** Keeps the name, filters, selection, pins and notes of the open capture with its session. */
export function trackSessionState(): () => void {
  return useAppStore.subscribe((state, previous) => {
    if (state.source === 'live') {
      if (previous.source === 'file') leaveSession()
      return
    }
    if (state.log === null || isSameCapture(state, previous)) return
    writeRecord(tabSession ?? startSession(), {
      usedAt: Date.now(),
      state: pickSessionState(state),
      info: selectCaptureInfo(state),
    })
  })
}

/* ─── Writing and making room ─── */

export const isQuotaError = (error: unknown) => error instanceof Error && error.name === 'QuotaExceededError'

const isAnnotated = ({ info, state }: SessionRecord) =>
  info
    ? info.notes + info.pins > 0
    : Boolean(state.pinnedIds?.length || Object.keys(state.notes ?? {}).length)

/** Those that no tab shows, in the order in which they can go. */
async function closedSessions(): Promise<Array<{ id: string; record: SessionRecord }>> {
  const [ids, isOpen] = await Promise.all([keys<string>(store), openElsewhere()])
  return ids
    .filter((id) => id !== tabSession && !isOpen(id))
    .map((id) => ({ id, record: readRecord(id) }))
    .toSorted(
      (a, b) =>
        Number(b.record.deletedAt !== undefined) - Number(a.record.deletedAt !== undefined) ||
        a.record.usedAt - b.record.usedAt,
    )
}

async function removeSessions(ids: string[]): Promise<void> {
  if (ids.length) await delMany(ids, store)
  ids.forEach(removeRecord)
}

/** Removes up to so many sessions that can go, and tells whether there were any. */
async function makeRoom(count: number): Promise<boolean> {
  // Without locks there is no telling which sessions are in use, so none can go.
  if (!hasLocks()) return false
  const closed = await closedSessions()
  const free = closed.filter(({ record }) => record.deletedAt !== undefined || !isAnnotated(record))
  await removeSessions(free.slice(0, count).map(({ id }) => id))
  return free.length > 0
}

/** Removes what was deleted for good, what nobody came back to, and what is left of failed writes. */
async function tidyUp(): Promise<void> {
  const closed = await closedSessions()
  const expired = closed.filter(
    ({ record }) => record.deletedAt !== undefined && Date.now() - record.deletedAt > UNDO_MS,
  )
  const kept = closed.filter(({ record }) => record.deletedAt === undefined && !isAnnotated(record))
  const old = hasLocks() ? kept.slice(0, Math.max(0, kept.length - SESSIONS_KEPT)) : []
  await removeSessions([...expired, ...old].map(({ id }) => id))

  const [saved, isOpen] = await Promise.all([keys<string>(store), openElsewhere()])
  if (!hasLocks()) return
  recordIds()
    .filter((id) => id !== tabSession && !saved.includes(id) && !isOpen(id))
    .forEach(removeRecord)
}

/** Rejects when the browser refuses the write, e.g. over quota, so callers can tell the user. */
export function writeSession(session: StoredSession): Promise<void> {
  const id = tabSession ?? startSession()
  return inOrder(async () => {
    for (let count = 1; ; count *= 2) {
      try {
        await set(id, session, store)
        break
      } catch (error) {
        if (!isQuotaError(error) || !(await makeRoom(count))) throw error
      }
    }
  }).then(() => {
    void inOrder(tidyUp).catch((error: unknown) => console.warn('Could not remove old sessions', error))
  })
}

/* ─── Reading ─── */

async function load(id: string): Promise<StoredSession | null> {
  if (readRecord(id).deletedAt !== undefined) return null
  const session = await get<StoredSession>(id, store)
  return session && Array.isArray(session.log?.entries) ? session : null
}

/** The capture of any session as it was saved last, without going on with it. */
export const readSession = (id: string): Promise<StoredSession | null> => inOrder(() => load(id))

function restored(id: string, session: StoredSession, copied = false): RestoredSession {
  const { info, state } = readRecord(id)
  return { ...session, fileName: info?.fileName ?? session.fileName, files: info?.files ?? [], state, copied }
}

/** Makes this tab go on with a session. Null when another tab has it, or when it is gone. */
export function openSession(id: string): Promise<RestoredSession | null> {
  return inOrder(async () => {
    if (!(await claimSoon(id))) return null
    const session = await load(id)
    if (!session) {
      release(id)
      return null
    }
    leaveSession()
    adoptSession(id)
    return restored(id, session)
  })
}

/** The session used last, unless it was left for another one or is still open. */
async function abandonedSession(): Promise<string | null> {
  if (!hasLocks()) return null
  const [ids, isOpen] = await Promise.all([keys<string>(store), openElsewhere()])
  const records = ids.map((id) => ({ id, record: readRecord(id) }))
  const last = records.toSorted((a, b) => b.record.usedAt - a.record.usedAt)[0]
  return last && !last.record.isLeft && !isOpen(last.id) ? last.id : null
}

/** The session that was asked for, the one this tab had before a reload, or for a new tab the last one. */
async function findSession(wanted: string | null): Promise<RestoredSession | null> {
  const id = wanted ?? tryStorage(() => sessionStorage.getItem(TAB_KEY)) ?? (await abandonedSession())
  if (!id) return null
  const claimed = await claimSoon(id)
  const session = await load(id)
  // Another capture may have been opened in the meantime.
  if (!session || tabSession !== null) {
    release(id)
    return null
  }
  if (claimed) adoptSession(id)
  else startSession()
  return restored(id, session, !claimed)
}

export async function restoreSession(wanted: string | null = null): Promise<RestoredSession | null> {
  try {
    return await findSession(wanted)
  } catch (error) {
    console.warn('Could not read session from IndexedDB', error)
    return null
  }
}

/* ─── All that is saved ─── */

/** For a session from before captures were listed, which has to be loaded for that. */
async function describe(id: string): Promise<CaptureInfo | null> {
  const session = await load(id)
  if (!session) return null
  const { state } = readRecord(id)
  const entries = toEntries(session.log, session.ids)
  const info: CaptureInfo = {
    fileName: session.fileName,
    files: [],
    requests: entries.length,
    host: mainHost(entries),
    startedAt: captureRange(entries).start,
    notes: Object.keys(state.notes ?? {}).length,
    pins: state.pinnedIds?.length ?? 0,
  }
  changeRecord(id, { info })
  return info
}

/** Used last first. */
export const savedCaptures = (): Promise<SavedCapture[]> => inOrder(listCaptures)

async function listCaptures(): Promise<SavedCapture[]> {
  const [ids, isOpen] = await Promise.all([keys<string>(store), openElsewhere()])
  const captures: SavedCapture[] = []
  for (const id of ids) {
    const { usedAt, deletedAt, info = await describe(id) } = readRecord(id)
    if (!info || deletedAt !== undefined) continue
    captures.push({ ...info, id, usedAt, isOpen: id === tabSession, isOpenElsewhere: isOpen(id) })
  }
  return captures.toSorted((a, b) => b.usedAt - a.usedAt)
}

/** The notes and pins of a saved capture. */
export const savedAnnotations = (id: string): Partial<Annotations> =>
  pick(readRecord(id).state, ['notes', 'pinnedIds'])

export function renameSession(id: string, fileName: string): void {
  const { info } = readRecord(id)
  if (info) changeRecord(id, { info: { ...info, fileName } })
}

/** Hides sessions until `removeDeleted` or `undelete` is called. Not for those that a tab shows. */
export function markDeleted(ids: readonly string[]): void {
  for (const id of ids) changeRecord(id, { deletedAt: Date.now() })
}

export function undelete(ids: readonly string[]): void {
  for (const id of ids) if (readRecord(id).usedAt) changeRecord(id, { deletedAt: undefined })
}

/** Removes those that are still marked as deleted. */
export const removeDeleted = (ids: readonly string[]): Promise<void> =>
  inOrder(() => removeSessions(ids.filter((id) => readRecord(id).deletedAt !== undefined)))
