import { toast } from 'sonner'
import { toEntries, withEntries } from '@/har/parse'
import type { HarLog } from '@/har/types'
import { baseName } from '@/lib/download'
import { formatBytes, pluralize } from '@/lib/format'
import { useAppStore, type AppState } from '@/store'
import { selectAnnotations } from '@/store/selectors'
import { disconnectStream } from './stream'
import { parseHarFile } from './parser'
import * as session from './session'
import { applyCriteriaFromHash, clearHash } from './url-state'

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

/* ─── Opening, merging and closing ─── */

/** The notes and pins of a session copied from another tab, which still has them. */
let copied: Pick<AppState, 'notes' | 'pinnedIds'> | null = null

function wouldLoseAnnotations(): boolean {
  const { notes, pinnedIds } = store()
  if (notes === copied?.notes && pinnedIds === copied.pinnedIds) return false
  const count = selectAnnotations(store())
  return count.notes + count.pins > 0
}

/** Replaces or closes the capture, asking first when that would delete the user's notes or pins. */
function discardCapture(
  question: { title: string; confirmLabel: string; alternative?: string },
  discard: () => Promise<unknown>,
): void {
  if (wouldLoseAnnotations()) {
    store().openDialog({ type: 'discard', ...question, onConfirm: () => void discard() })
  } else {
    void discard()
  }
}

/** First capture of the visit keeps filters from a shared link; later opens start clean. */
async function open(log: HarLog, fileName: string): Promise<void> {
  disconnectStream()
  const firstCapture = store().log === null
  store().openCapture({ log, fileName })
  if (firstCapture) applyCriteriaFromHash()
  await persistSession()
}

/** Tells whether the file could be read. */
async function openFile(file: File): Promise<boolean> {
  try {
    await open(await parseWithProgress(file), file.name)
    return true
  } catch (error) {
    store().setLoading(null)
    toast.error(`Couldn’t open ${file.name}`, { description: messageOf(error) })
    return false
  }
}

/** One file opens; several are merged into a single chronological capture. */
export function openFiles(files: readonly File[]): void {
  const [first] = files
  if (!first) return
  const several = files.length > 1
  const question = {
    title: several ? `Open these ${files.length} files?` : `Open ${first.name}?`,
    confirmLabel: 'Delete and open',
    alternative: `To keep them, use “Merge another HAR”, or open the ${several ? 'files' : 'file'} in another tab.`,
  }
  discardCapture(question, async () => {
    let opened = false
    for (const file of files) {
      if (opened) await mergeFile(file)
      else opened = await openFile(file)
    }
  })
}

export function openSample(): void {
  discardCapture({ title: 'Load the sample capture?', confirmLabel: 'Delete and load' }, async () => {
    const { createSampleLog } = await import('@/har/sample')
    await open(createSampleLog(), 'sample-shop.har')
  })
}

export async function mergeFile(file: File): Promise<void> {
  try {
    const added = await parseWithProgress(file)
    // The capture may have been closed while the file was being read.
    if (!store().log) return await open(added, file.name)
    disconnectStream()
    store().mergeCapture({ log: added, fileName: `${baseName(store().fileName)} + ${file.name}` })
    await persistSession()
    toast.success(`Merged ${pluralize(added.entries.length, 'request')} from ${file.name}`)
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

export function closeCapture(): void {
  discardCapture({ title: 'Close this capture?', confirmLabel: 'Delete and close' }, async () => {
    const wasLive = store().source === 'live'
    disconnectStream()
    store().closeCapture()
    clearHash()
    if (!wasLive) await session.clearSession()
  })
}

async function restore(): Promise<void> {
  const saved = await session.restoreSession()
  // A file dropped in the meantime wins.
  if (!saved || store().log) return
  store().openCapture(saved)
  applyCriteriaFromHash()
  if (!saved.copied) return
  const { notes, pinnedIds } = store()
  copied = { notes, pinnedIds }
  store().markSaved([])
  void persistSession()
}

let restoring: Promise<void> | null = null

/** Brings back this tab's session, once per page: asking again would find it already taken. */
export const restoreSession = (): Promise<void> => (restoring ??= restore())
