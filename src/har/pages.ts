import { groupBy } from '@/lib/group-by'
import { captureRange } from './parse'
import type { CaptureRange, Entry, HarPage } from './types'
import { splitUrl } from './url'

/** One page load and what it took, or the requests that belong to none. */
export interface Page {
  /** What its requests have as their `page`; empty for those that belong to none. */
  id: string
  /** Its place in the order they were opened, from 1; 0 for the requests that belong to none. */
  number: number
  title: string
  /** The address of its document, or empty when the capture doesn't tell. */
  url: string
  /** When it was opened. */
  startTime: number
  /** What a time scale for it has to cover: its requests and, when recorded, its load events. */
  range: CaptureRange
  /** Milliseconds after it was opened; null when not recorded. */
  domContentLoaded: number | null
  load: number | null
  /** Milliseconds until its last request was done. */
  finish: number
  requests: number
}

const WEB_URL = /^https?:\/\//i

const positive = (ms: number | undefined) => (ms !== undefined && ms > 0 ? ms : null)

export const groupByPage = (entries: readonly Entry[]) => groupBy(entries, (e) => e.page)

/** The first document a page requested, past any redirects. Frames come later. */
function documentUrl(entries: readonly Entry[]): string {
  const isDocument = (e: Entry) => e.kind === 'doc' && (e.status < 300 || e.status >= 400)
  return entries.find(isDocument)?.url ?? ''
}

function describePage(id: string, info: HarPage | undefined, entries: readonly Entry[]): Page {
  const title = info?.title?.trim() ?? ''
  const titledByUrl = WEB_URL.test(title)
  const url = titledByUrl ? title : info ? documentUrl(entries) : ''
  const requested = captureRange(entries)
  const startTime = Date.parse(info?.startedDateTime ?? '') || requested.start
  const domContentLoaded = positive(info?.pageTimings?.onContentLoad)
  const load = positive(info?.pageTimings?.onLoad)

  // The clock of the page can differ from that of its requests, and the requests it loaded with can
  // be missing. Its load events only belong on the scale when they took place among its requests.
  const loaded = startTime + Math.max(domContentLoaded ?? 0, load ?? 0)
  const among = loaded > startTime && startTime <= requested.end && loaded >= requested.start
  const range = among
    ? { start: Math.min(startTime, requested.start), end: Math.max(loaded, requested.end) }
    : requested

  return {
    id,
    number: 0,
    title: titledByUrl ? '' : title,
    url,
    startTime,
    range,
    domContentLoaded,
    load,
    finish: Math.max(0, requested.end - (among ? startTime : requested.start)),
    requests: entries.length,
  }
}

/** Names pages without a title by their address. The host goes unsaid when it is always the same. */
function nameByUrl(pages: readonly Page[]): Page[] {
  const parts = new Map(pages.map((page) => [page.id, splitUrl(page.url)]))
  const sameHost = new Set(pages.flatMap((page) => parts.get(page.id)!.host || [])).size === 1
  return pages.map((page) => {
    if (page.title) return page
    const { host, path } = parts.get(page.id)!
    const title = !page.url ? `Page ${page.number}` : path === '/' ? host : sameHost ? path : host + path
    return { ...page, title }
  })
}

/** The pages that made requests, in the order they were opened. What belongs to none comes last. */
export function pagesOf(listed: readonly HarPage[] | undefined, entries: readonly Entry[]): Page[] {
  const groups = groupByPage(entries)
  const infoOf = (id: string) =>
    // Requests don't have to say which page they belong to. When none does, the first page stands for all.
    listed?.find((page) => page.id === id) ?? (groups.size === 1 && !id ? listed?.[0] : undefined)

  const openedAt = (page: Page) => page.startTime || Number.MAX_SAFE_INTEGER
  const pages: Page[] = []
  const rest: Page[] = []
  for (const [id, members] of groups) {
    const info = infoOf(id)
    if (info) pages.push(describePage(id, info, members))
    else rest.push({ ...describePage(id, info, members), title: 'No page' })
  }
  const numbered = pages
    .sort((a, b) => openedAt(a) - openedAt(b))
    .map((page, i) => ({ ...page, number: i + 1 }))
  return [...nameByUrl(numbered), ...rest]
}

export interface PlacedPage {
  page: Page
  /** Where it was opened, and how far it is from there to the next one, as parts of the time scale. */
  at: number
  room: number
}

/** Lays pages out on a time scale, leaving out those opened before or after it. */
export function placePages(pages: readonly Page[], range: CaptureRange): PlacedPage[] {
  const duration = Math.max(1, range.end - range.start)
  const placed = pages
    .map((page) => ({ page, at: (page.startTime - range.start) / duration }))
    .filter(({ at }) => at >= 0 && at <= 1)
  return placed.map(({ page, at }, i) => ({ page, at, room: (placed[i + 1]?.at ?? 1) - at }))
}

/** What a time scale for all of these pages has to cover. */
export function rangeOfPages(pages: readonly Page[]): CaptureRange {
  const dated = pages.filter((page) => page.range.end > 0)
  if (!dated.length) return { start: 0, end: 0 }
  return {
    start: Math.min(...dated.map((page) => page.range.start)),
    end: Math.max(...dated.map((page) => page.range.end)),
  }
}

/** The heading of a page in a list of requests. */
export interface PageHeading {
  page: Page
  /** Those of its requests that the list is about, whether they are below it, pinned or collapsed. */
  entries: Entry[]
  collapsed: boolean
}

export type ListRow = Entry | PageHeading

export const isHeading = (row: ListRow): row is PageHeading => 'collapsed' in row
export const isRequest = (row: ListRow): row is Entry => !isHeading(row)

/** Puts requests under a heading per page, in the order they have. Pinned ones stay on top of it all. */
export function listByPage(
  entries: readonly Entry[],
  pages: readonly Page[],
  pinned: ReadonlySet<number>,
  collapsed: readonly string[],
): ListRow[] {
  const groups = groupByPage(entries)
  const rows: ListRow[] = entries.filter((e) => pinned.has(e.id))
  for (const page of pages) {
    const members = groups.get(page.id)
    const below = pinned.size ? members?.filter((e) => !pinned.has(e.id)) : members
    if (!members || !below?.length) continue
    const heading = { page, entries: members, collapsed: collapsed.includes(page.id) }
    rows.push(heading)
    if (!heading.collapsed) for (const e of below) rows.push(e)
  }
  return rows
}
