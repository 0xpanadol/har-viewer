import { toast } from 'sonner'
import { mergeLogs } from '@/har/export/har'
import { toEntries, withEntries } from '@/har/parse'
import type { HarLog } from '@/har/types'
import { baseName } from '@/lib/download'
import { formatBytes, pluralize } from '@/lib/format'
import { useAppStore } from '@/store'
import { disconnectStream } from './stream'
import { parseHarFile } from './parser'
import * as session from './session'
import { applyCriteriaFromHash } from './url-state'

const store = () => useAppStore.getState()
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** Shared by success and failure, so a retry replaces the earlier outcome instead of stacking. */
const SAVE_TOAST_ID = 'session-save'

async function parseWithProgress(file: File): Promise<HarLog> {
  const detail = formatBytes(file.size)
  store().setLoading({ label: `Reading ${file.name}`, detail, progress: 0 })
  const log = await parseHarFile(file, ({ stage, progress }) =>
    store().setLoading({
      label: stage === 'reading' ? `Reading ${file.name}` : 'Parsing JSON',
      detail,
      progress,
    }),
  )
  store().setLoading({
    label: `Indexing ${pluralize(log.entries.length, 'request')}`,
    detail,
    progress: null,
  })
  await nextFrame()
  return log
}

function reportFailedSave(error: unknown): void {
  // Nothing of this capture is stored yet, so all of it counts as unsaved.
  if (store().savedEntries === null) store().markSaved([])
  const reason = session.isQuotaError(error)
    ? 'This site is out of browser storage.'
    : 'The browser refused to store it.'
  toast.error('Couldn’t save the session', {
    id: SAVE_TOAST_ID,
    description: `${reason} Anything unsaved is lost on reload.`,
    duration: 8000,
  })
}

/** Commits the current capture (including deletions) so a reload restores it. */
export async function persistSession({ notify = false } = {}): Promise<void> {
  const { log, entries, fileName, source, savedEntries } = store()
  if (!log || source === 'live') return
  // First save of this capture: drop the previous one, or a failed write would restore it on reload.
  // Both run in the order they are asked for, so there is no need to wait.
  if (savedEntries === null) void session.clearSession()
  try {
    await session.writeSession({
      fileName,
      log: withEntries(log, entries),
      ids: entries.map((e) => e.id),
      savedAt: Date.now(),
    })
  } catch (error) {
    console.warn('Could not persist session to IndexedDB', error)
    if (store().log === log) reportFailedSave(error)
    return
  }
  // Another capture may have been opened while this one was being written.
  if (store().log !== log) return
  store().markSaved(entries)
  if (notify) {
    toast.success('Session saved', {
      id: SAVE_TOAST_ID,
      description: 'Deletions are kept across reloads.',
      duration: 3200,
    })
  }
}

/** First capture of the visit keeps filters from a shared link; later opens start clean. */
function open(log: HarLog, fileName: string) {
  const firstCapture = store().log === null
  store().openCapture({ log, fileName })
  if (firstCapture) applyCriteriaFromHash()
}

export async function openFile(file: File): Promise<void> {
  try {
    const log = await parseWithProgress(file)
    disconnectStream()
    open(log, file.name)
    await persistSession()
  } catch (error) {
    store().setLoading(null)
    toast.error(`Couldn’t open ${file.name}`, { description: messageOf(error) })
  }
}

export async function openSample(): Promise<void> {
  disconnectStream()
  const { createSampleLog } = await import('@/har/sample')
  open(createSampleLog(), 'sample-shop.har')
  await persistSession()
}

/** One file opens; several are merged into a single chronological capture. */
export async function openFiles(files: readonly File[]): Promise<void> {
  const [first, ...rest] = files
  if (!first) return
  await openFile(first)
  for (const file of rest) await mergeFile(file)
}

export async function mergeFile(file: File): Promise<void> {
  if (!store().log) return openFile(file)
  try {
    const incoming = await parseWithProgress(file)
    disconnectStream()
    const { log, entries, fileName } = store()
    if (!log) {
      open(incoming, file.name)
      await persistSession()
      return
    }
    const merged = mergeLogs([withEntries(log, entries), incoming])
    store().openCapture({ log: merged, fileName: `${baseName(fileName)} + ${file.name}` })
    await persistSession()
    toast.success(`Merged ${pluralize(incoming.entries.length, 'request')} from ${file.name}`)
  } catch (error) {
    store().setLoading(null)
    toast.error(`Couldn’t merge ${file.name}`, { description: messageOf(error) })
  }
}

export async function loadComparison(file: File): Promise<void> {
  try {
    const log = await parseHarFile(file)
    store().setComparison({ fileName: file.name, entries: toEntries(log) })
    store().setView('compare')
  } catch (error) {
    toast.error(`Couldn’t load ${file.name}`, { description: messageOf(error) })
  }
}

export async function closeCapture(): Promise<void> {
  const wasLive = store().source === 'live'
  disconnectStream()
  store().closeCapture()
  if (!wasLive) await session.clearSession()
}

async function restore(): Promise<void> {
  const saved = await session.restoreSession()
  // A file dropped in the meantime wins.
  if (!saved || store().log) return
  const { log, fileName, ids, state, copied } = saved
  store().openCapture({ log, fileName, ids, state })
  applyCriteriaFromHash()
  if (!copied) return
  store().markSaved([])
  void persistSession()
}

let restoring: Promise<void> | null = null

/** Brings back this tab's session, once per page: asking again would find it already taken. */
export const restoreSession = (): Promise<void> => (restoring ??= restore())
