import { toast } from 'sonner'
import { annotationsText, MARKS, sameAnnotations } from '@/har/annotations'
import { sameFiles, type SourceFile } from '@/har/capture-info'
import { toEntries, withEntries } from '@/har/parse'
import type { HarLog } from '@/har/types'
import { baseName } from '@/lib/download'
import { formatBytes, pluralize } from '@/lib/format'
import { useAppStore } from '@/store'
import type { SavedCapture } from '@/store/library-slice'
import { selectAnnotations, selectIsDirty } from '@/store/selectors'
import { launchedFiles } from './launch'
import { deleteCaptures, refreshCaptures, removeCaptures } from './library'
import { parseHarFile } from './parser'
import * as session from './session'
import { disconnectStream } from './stream'
import { applyCriteriaFromHash, clearHash, takeCaptureFromHash } from './url-state'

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
  const isFull = session.isQuotaError(error)
  const reason = isFull ? 'This site is out of browser storage.' : 'The browser refused to store it.'
  toast.error('Couldn’t save the session', {
    id: SAVE_TOAST_ID,
    description: `${reason} Anything unsaved is lost on reload.`,
    action: isFull
      ? { label: 'Make room', onClick: () => store().openDialog({ type: 'captures' }) }
      : undefined,
    duration: 8000,
  })
}

/** Commits the current capture (including deletions) so a reload restores it. */
export async function persistSession({ notify = false } = {}): Promise<void> {
  const { log, entries, fileName, source } = store()
  if (!log || source === 'live') return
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
  } finally {
    // Others may have made room for it.
    void refreshCaptures()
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

/** Saves what has changed since the last time. Tells whether a reload would bring all of it back. */
export async function saveChanges(): Promise<boolean> {
  if (selectIsDirty(store())) await persistSession()
  return !selectIsDirty(store())
}

/* ─── Opening, merging and closing ─── */

/** Whether the open capture can be opened again later. A live one can't, nor one that isn't saved. */
function isKept(): boolean {
  const { source, savedEntries } = store()
  return source === 'file' && savedEntries?.length !== 0
}

/** Replaces or closes the capture, asking first when that would lose the user's notes or pins. */
function discardCapture(
  question: { title: string; confirmLabel: string; alternative?: string },
  discard: () => Promise<unknown>,
): void {
  const { notes, pins } = selectAnnotations(store())
  if (notes + pins > 0 && !isKept()) {
    store().openDialog({ type: 'discard', ...question, onConfirm: () => void discard() })
  } else {
    void discard()
  }
}

/** What was deleted from the open capture stays deleted once it is no longer open. */
function saveDeletions(): void {
  if (selectIsDirty(store())) void persistSession()
}

function leaveCapture(): void {
  saveDeletions()
  disconnectStream()
  session.leaveSession()
  dismissAnnotationsToast()
}

const describeFile = ({ name, size, lastModified }: File): SourceFile => ({ name, size, lastModified })

/** First capture of the visit keeps filters from a shared link; later opens start clean. */
async function open(log: HarLog, file: SourceFile): Promise<void> {
  const firstCapture = store().log === null
  leaveCapture()
  store().openCapture({ log, fileName: file.name, files: [file] })
  if (firstCapture) applyCriteriaFromHash()
  await persistSession()
}

let annotationsToast: string | number | undefined

/** Notes and pins that came with a file could be anywhere in it. */
function pointOutAnnotations(): void {
  const included = annotationsText(selectAnnotations(store()))
  if (!included) return
  annotationsToast = toast(`${store().fileName} came with ${included}`, {
    action: { label: 'Show', onClick: () => store().setMarks([...MARKS]) },
    duration: 8000,
  })
}

/** It is about the capture that was opened with it. */
function dismissAnnotationsToast(): void {
  if (annotationsToast !== undefined) toast.dismiss(annotationsToast)
  annotationsToast = undefined
}

/**
 * Opening a file again takes the place of what was kept of it before. When that has notes or pins which
 * the file doesn't have, both stay, and the user is told about it.
 */
async function replaceEarlier(): Promise<void> {
  const { files, fileName, notes, pinnedIds } = store()
  const captures = await session.savedCaptures().catch(() => [])
  const earlier = captures.filter((c) => !c.isOpen && !c.isOpenElsewhere && sameFiles(c.files, files))
  const hasOwn = (c: SavedCapture) =>
    c.notes + c.pins > 0 && !sameAnnotations(session.savedAnnotations(c.id), { notes, pinnedIds })
  // Looked up first, because removing the others takes away what this compares.
  const annotated = earlier.find(hasOwn)
  await removeCaptures(earlier.filter((c) => !hasOwn(c)).map((c) => c.id))
  if (!annotated) return
  toast(`You opened ${fileName} before`, {
    description: `That one has your ${annotationsText(annotated)}.`,
    action: { label: 'Go to it', onClick: () => openSaved(annotated) },
    duration: 8000,
  })
}

/** Tells whether the file could be read. */
async function openFile(file: File): Promise<boolean> {
  try {
    await open(await parseWithProgress(file), describeFile(file))
    pointOutAnnotations()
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
    if (opened) await replaceEarlier()
  })
}

export function openSample(): void {
  discardCapture({ title: 'Load the sample capture?', confirmLabel: 'Delete and load' }, async () => {
    const { createSampleLog } = await import('@/har/sample')
    await open(createSampleLog(), { name: 'sample-shop.har', size: 0, lastModified: 0 })
    await replaceEarlier()
  })
}

export async function mergeFile(file: File): Promise<void> {
  try {
    const added = await parseWithProgress(file)
    // The capture may have been closed while the file was being read.
    if (!store().log) return await open(added, describeFile(file))
    disconnectStream()
    const before = selectAnnotations(store())
    store().mergeCapture({
      log: added,
      fileName: `${baseName(store().fileName)} + ${file.name}`,
      files: [describeFile(file)],
    })
    await persistSession()
    const after = selectAnnotations(store())
    const included = annotationsText({ notes: after.notes - before.notes, pins: after.pins - before.pins })
    toast.success(`Merged ${pluralize(added.entries.length, 'request')} from ${file.name}`, {
      description: included ? `With ${included}.` : undefined,
    })
  } catch (error) {
    store().setLoading(null)
    toast.error(`Couldn’t merge ${file.name}`, { description: messageOf(error) })
  }
}

function showComparison(log: HarLog, fileName: string): void {
  store().setComparison({ fileName, entries: toEntries(log) })
  store().setView('compare')
}

export async function loadComparison(file: File): Promise<void> {
  try {
    showComparison(await parseHarFile(file), file.name)
  } catch (error) {
    toast.error(`Couldn’t load ${file.name}`, { description: messageOf(error) })
  }
}

function close(): void {
  leaveCapture()
  store().closeCapture()
  clearHash()
  void refreshCaptures()
}

/** The capture stays in the list of saved ones, unless it is a live one. */
export function closeCapture(): void {
  discardCapture({ title: 'Close this capture?', confirmLabel: 'Delete and close' }, async () => close())
}

/* ─── Saved captures ─── */

type Saved = Pick<SavedCapture, 'id' | 'fileName'>

/** Goes on with a saved capture where the user left it. */
export function openSaved({ id, fileName }: Saved): void {
  const question = { title: `Open ${fileName}?`, confirmLabel: 'Delete and open' }
  discardCapture(question, async () => {
    saveDeletions()
    store().setLoading({ label: `Opening ${fileName}`, progress: null })
    const saved = await session.openSession(id).catch(() => null)
    if (saved) {
      const firstCapture = store().log === null
      disconnectStream()
      dismissAnnotationsToast()
      store().openCapture(saved)
      if (firstCapture) applyCriteriaFromHash()
    } else {
      store().setLoading(null)
      toast.error(`Couldn’t open ${fileName}`, {
        description: 'It is open in another tab, or was deleted there.',
      })
    }
    void refreshCaptures()
  })
}

export async function compareWithSaved({ id, fileName }: Saved): Promise<void> {
  const saved = await session.readSession(id).catch(() => null)
  if (saved) showComparison(saved.log, fileName)
  else toast.error(`Couldn’t load ${fileName}`, { description: 'It is no longer saved.' })
}

/** Deletes the open capture along with what is saved of it. */
export function deleteOpenCapture(): void {
  const id = session.currentSession()
  if (id === null) return closeCapture()
  const open = { id, fileName: store().fileName }
  close()
  deleteCaptures([open], () => {
    if (!store().log) openSaved(open)
  })
}

/** Files that can no longer be read are no reason not to start. */
async function filesToOpen(): Promise<File[]> {
  try {
    return await launchedFiles()
  } catch (error) {
    toast.error('Couldn’t open the file', { description: messageOf(error) })
    return []
  }
}

async function start(): Promise<void> {
  const files = await filesToOpen()
  if (files.length) return openFiles(files)
  const wanted = takeCaptureFromHash()
  const saved = await session.restoreSession(wanted)
  void refreshCaptures()
  if (!saved) {
    if (wanted) toast.error('This capture is no longer saved in this browser')
    return
  }
  store().openCapture(saved)
  applyCriteriaFromHash()
  if (!saved.copied) return
  store().markSaved(null)
  void persistSession()
}

let starting: Promise<void> | null = null

/**
 * Opens the files that the app was started with, or else brings back this tab's session. Once per page:
 * asking again would find it already taken.
 */
export const startSession = (): Promise<void> => (starting ??= start())
