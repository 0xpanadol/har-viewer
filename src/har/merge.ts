import { toEntries, withEntries } from './parse'
import type { Entry, HarLog, HarPage } from './types'

/** Entries without a readable date go last. */
const byStart = (a: Entry, b: Entry) =>
  (a.startTime || Number.MAX_SAFE_INTEGER) - (b.startTime || Number.MAX_SAFE_INTEGER)

/** Browsers call the first page of every capture `page_1`, so ids that are taken get a number added. */
function newPageIds(pages: readonly HarPage[], added: readonly HarPage[]): Map<string, string> {
  const taken = new Set(pages.map((page) => page.id))
  const ids = new Map<string, string>()
  for (const { id } of added) {
    if (id === undefined || ids.has(id)) continue
    let free = id
    for (let n = 2; taken.has(free); n++) free = `${id}-${n}`
    taken.add(free)
    ids.set(id, free)
  }
  return ids
}

/**
 * Adds another log's requests in chronological order. The requests already there keep their ids, so
 * whatever refers to them stays right; the added ones are numbered after the highest.
 */
export function mergeLog(log: HarLog, entries: readonly Entry[], added: HarLog) {
  const nextId = entries.reduce((max, e) => Math.max(max, e.id), -1) + 1
  const ids = added.entries.map((_, i) => nextId + i)
  const pageIds = newPageIds(log.pages ?? [], added.pages ?? [])
  const addedEntries = toEntries(added, ids).map((e) => {
    const page = pageIds.get(e.page) ?? e.page
    return page === e.page ? e : { ...e, page, raw: { ...e.raw, pageref: page } }
  })
  const addedPages = (added.pages ?? []).map((page) =>
    page.id === undefined ? page : { ...page, id: pageIds.get(page.id) },
  )
  const merged = [...entries, ...addedEntries].sort(byStart)
  const pages = [...(log.pages ?? []), ...addedPages]
  const creator = { name: 'HAR Viewer (merged)', version: '2.0' }
  return { log: withEntries({ version: '1.2', creator, pages, entries: [] }, merged), entries: merged }
}
