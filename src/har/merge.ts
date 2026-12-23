import { toEntries, withEntries } from './parse'
import type { Entry, HarLog } from './types'

/** Entries without a readable date go last. */
const byStart = (a: Entry, b: Entry) =>
  (a.startTime || Number.MAX_SAFE_INTEGER) - (b.startTime || Number.MAX_SAFE_INTEGER)

/**
 * Adds another log's requests in chronological order. The requests already there keep their ids, so
 * whatever refers to them stays right; the added ones are numbered after the highest.
 */
export function mergeLog(log: HarLog, entries: readonly Entry[], added: HarLog) {
  const nextId = entries.reduce((max, e) => Math.max(max, e.id), -1) + 1
  const ids = added.entries.map((_, i) => nextId + i)
  const merged = [...entries, ...toEntries(added, ids)].sort(byStart)
  const pages = [...(log.pages ?? []), ...(added.pages ?? [])]
  const creator = { name: 'HAR Viewer (merged)', version: '2.0' }
  return { log: withEntries({ version: '1.2', creator, pages, entries: [] }, merged), entries: merged }
}
