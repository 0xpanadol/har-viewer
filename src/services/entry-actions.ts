import { toast } from 'sonner'
import { responseBytes, responseText } from '@/har/decode'
import type { SnippetFormat } from '@/har/export/snippets'
import { toCookieHeader } from '@/har/export/tabular'
import { responseFileName } from '@/har/file-name'
import type { Entry, HarEntry } from '@/har/types'
import { copyText } from '@/lib/clipboard'
import { downloadBlob } from '@/lib/download'
import { pluralize } from '@/lib/format'
import { useAppStore } from '@/store'
import { selectVisibleCheckedIds, selectVisibleEntries } from '@/store/selectors'
import { hostHooks, isStreamConnected, streamDelete } from './stream'

export const copyUrl = (entry: Entry) => copyText(entry.url, 'URL copied')

export const copySnippet = (raw: HarEntry, format: SnippetFormat) =>
  copyText(format.build(raw), `Copied as ${format.label}`)

export function copyResponseBody(entry: Entry) {
  const body = responseText(entry.raw.response?.content)
  if (!body) return toast.error('This response has no captured body')
  return copyText(body, 'Response body copied')
}

/** Saves the body byte for byte; the text on screen is a decoding that would corrupt binary files. */
export function downloadResponseBody(entry: Entry): void {
  const content = entry.raw.response?.content
  if (!content) return
  downloadBlob(new Blob([responseBytes(content)], { type: content.mimeType }), responseFileName(entry))
}

export const copyRequestHeaders = (entry: Entry) =>
  copyText(
    (entry.raw.request?.headers ?? []).map((h) => `${h.name}: ${h.value}`).join('\n'),
    'Request headers copied',
  )

export function copyCookieHeader(entries: readonly Entry[]) {
  const header = toCookieHeader(entries.map((e) => e.raw))
  if (!header) return toast.error('No request cookies to copy')
  return copyText(header, 'Cookie header copied')
}

export const copyUrls = (entries: readonly Entry[]) =>
  copyText(entries.map((e) => e.url).join('\n'), `${pluralize(entries.length, 'URL')} copied`)

/** Removes requests and moves the selection to the nearest surviving visible row. Undoable. */
export function deleteEntries(ids: readonly number[]): void {
  if (!ids.length) return
  const isLive = useAppStore.getState().source === 'live'
  if (isLive) {
    const onDelete = hostHooks()?.onDelete
    if (onDelete) {
      onDelete(ids)
      return
    }
    if (isStreamConnected()) {
      streamDelete(ids)
      return
    }
  }
  const state = useAppStore.getState()
  const doomed = new Set(ids)
  const visible = selectVisibleEntries(state)
  let nextSelected: number | null = null
  if (state.selectedId !== null && doomed.has(state.selectedId)) {
    const at = visible.findIndex((e) => e.id === state.selectedId)
    const after = visible.slice(at + 1).find((e) => !doomed.has(e.id))
    const before = visible.slice(0, Math.max(0, at)).findLast((e) => !doomed.has(e.id))
    nextSelected = (after ?? before)?.id ?? null
  }
  state.removeEntries(ids, nextSelected)
  toast(`Deleted ${pluralize(ids.length, 'request')}`, {
    action: { label: 'Undo', onClick: () => undoDelete() },
  })
}

/** Deletes the ticked rows that are on screen or, without any, the selected row. */
export function deleteSelection(): boolean {
  const state = useAppStore.getState()
  const ticked = selectVisibleCheckedIds(state)
  const ids = ticked.length ? ticked : state.selectedId === null ? [] : [state.selectedId]
  deleteEntries(ids)
  return ids.length > 0
}

export function undoDelete(): void {
  if (useAppStore.getState().undoRemove()) toast.success('Deletion undone')
}
