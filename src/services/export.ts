import { toast } from 'sonner'
import { annotationsText, countAnnotations, withAnnotations } from '@/har/annotations'
import { buildHarDocument, sanitizeEntries } from '@/har/export/har'
import { toPostmanCollection } from '@/har/export/postman'
import { toCookieJson, toCsv, toNetscapeCookies } from '@/har/export/tabular'
import type { Entry } from '@/har/types'
import { baseName, downloadJson, downloadText } from '@/lib/download'
import { pluralize } from '@/lib/format'
import { useAppStore, type AppState } from '@/store'
import { selectMarks, selectPages, selectTargetEntries } from '@/store/selectors'

export type ExportFormat = 'har' | 'har-sanitized' | 'csv' | 'postman' | 'cookies-netscape' | 'cookies-json'

export const EXPORT_FORMATS: ReadonlyArray<{ id: ExportFormat; label: string; hint: string }> = [
  { id: 'har', label: 'HAR', hint: 'Full HTTP archive' },
  { id: 'har-sanitized', label: 'Sanitized HAR', hint: 'Tokens, cookies & secrets redacted' },
  { id: 'csv', label: 'CSV', hint: 'One row per request' },
  { id: 'postman', label: 'Postman collection', hint: 'v2.1 — import into Postman' },
  { id: 'cookies-netscape', label: 'Cookies (cookies.txt)', hint: 'Netscape format for curl/wget' },
  { id: 'cookies-json', label: 'Cookies (JSON)', hint: 'Array of cookie objects' },
]

/** Excel takes a file for Latin-1 when nothing says that it isn't. */
const withByteOrderMark = (text: string) => (/[\u0080-\uffff]/.test(text) ? `\uFEFF${text}` : text)

/** The requests with their notes and pins as they are now, or with none if those are to stay here. */
function annotated(entries: readonly Entry[], state: AppState): Entry[] {
  const { notes, pinned } = selectMarks(state)
  return entries.map((e) => ({
    ...e,
    raw: state.exportAnnotations
      ? withAnnotations(e.raw, notes[e.id]?.text, pinned.has(e.id))
      : withAnnotations(e.raw),
  }))
}

/** As they were captured. The list may be sorted, and always has what is pinned first. */
function inCaptureOrder(entries: readonly Entry[], { entries: all }: AppState): Entry[] {
  const chosen = new Set(entries)
  return all.filter((e) => chosen.has(e))
}

/** Which notes and pins a file has, for formats that have a place for them. */
function includedText(format: ExportFormat, entries: readonly Entry[], state: AppState): string {
  if (!state.exportAnnotations || format.startsWith('cookies')) return ''
  const { notes, pins } = countAnnotations(entries, selectMarks(state))
  return annotationsText({ notes, pins: format === 'postman' ? 0 : pins })
}

export function exportEntries(format: ExportFormat, entries: readonly Entry[], label: string): void {
  if (!entries.length) {
    toast.error('Nothing to export', { description: 'No requests match the current filters.' })
    return
  }
  const state = useAppStore.getState()
  const { log, fileName } = state
  const isHar = format === 'har' || format === 'har-sanitized'
  const exported = annotated(isHar ? inCaptureOrder(entries, state) : entries, state)
  const raw = exported.map((e) => e.raw)
  const stem = `${baseName(fileName)}-${label}`

  switch (format) {
    case 'har':
      downloadJson(buildHarDocument(raw, log), `${stem}.har`)
      break
    case 'har-sanitized':
      downloadJson(
        buildHarDocument(sanitizeEntries(raw), log, { name: 'HAR Viewer (sanitized)', version: '2.0' }),
        `${stem}.sanitized.har`,
      )
      break
    case 'csv':
      downloadText(withByteOrderMark(toCsv(exported, selectPages(state))), `${stem}.csv`, 'text/csv')
      break
    case 'postman':
      downloadText(
        toPostmanCollection(raw, `${baseName(fileName)} (${label})`),
        `${stem}.postman.json`,
        'application/json',
      )
      break
    case 'cookies-netscape':
      downloadText(toNetscapeCookies(raw), `${stem}.cookies.txt`)
      break
    case 'cookies-json':
      downloadText(toCookieJson(raw), `${stem}.cookies.json`, 'application/json')
      break
  }
  const included = includedText(format, entries, state)
  toast.success(`Exported ${pluralize(entries.length, 'request')}`, {
    description: included ? `With ${included}.` : undefined,
  })
}

export function exportTarget(): { entries: Entry[]; label: 'selected' | 'filtered' } {
  const state = useAppStore.getState()
  return { entries: selectTargetEntries(state), label: state.checkedIds.length ? 'selected' : 'filtered' }
}
