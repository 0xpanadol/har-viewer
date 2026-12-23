import { cacheResult } from './cache'
import { failureReason } from './failure'
import { extensionOf } from './file-name'
import { graphQlError, graphQlOperation } from './graphql'
import { findHeader } from './headers'
import { initiatorUrl } from './initiators'
import { requestKind } from './kind'
import { priorityOf } from './priority'
import { repairEntry, repairLog } from './repair'
import type { CaptureRange, Entry, HarEntry, HarLog, StatusGroup } from './types'
import { splitUrl } from './url'

export class HarParseError extends Error {
  override name = 'HarParseError'
}

/** Accepts either a full HAR document (`{ log }`) or a bare log object. */
export function normalizeLog(data: unknown): HarLog {
  if (!data || typeof data !== 'object') throw new HarParseError('File is not a JSON object.')
  const candidate = 'log' in data ? (data as { log: unknown }).log : data
  if (!candidate || typeof candidate !== 'object' || !Array.isArray((candidate as HarLog).entries)) {
    throw new HarParseError('No "log.entries" array found — this does not look like a HAR file.')
  }
  return repairLog(candidate as HarLog)
}

/** First match wins: `image` precedes `xml` so that image/svg+xml counts as an image. */
const TYPE_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/json/i, 'json'],
  [/javascript|ecmascript/i, 'js'],
  [/css/i, 'css'],
  [/html/i, 'html'],
  [/image/i, 'img'],
  [/[/+]xml/i, 'xml'],
  [/font/i, 'font'],
  [/video/i, 'video'],
  [/audio/i, 'audio'],
  [/text/i, 'text'],
  [/form-/i, 'form'],
  [/octet|wasm/i, 'bin'],
]

export function resourceType(entry: HarEntry): string {
  const mime = findHeader(entry.response?.headers, 'content-type') ?? entry.response?.content?.mimeType ?? ''
  for (const [pattern, label] of TYPE_PATTERNS) {
    if (pattern.test(mime)) return label
  }
  return extensionOf(mime) ?? (mime.split('/').pop()?.split(';')[0]?.trim() || 'other')
}

export function statusGroup(status: number): StatusGroup {
  if (!status || status < 100) return 'failed'
  return `${Math.min(5, Math.floor(status / 100))}xx` as StatusGroup
}

export function entryStatusGroup(entry: Entry): StatusGroup {
  return entry.pending ? 'pending' : statusGroup(entry.status)
}

function contentSize(e: HarEntry): number {
  const content = e.response?.content?.size
  const body = e.response?.bodySize
  if (content && content > 0) return content
  if (body && body > 0) return body
  return -1
}

function transferSize(e: HarEntry): number {
  const reported = e.response?._transferSize ?? -1
  if (reported >= 0) return reported
  const body = e.response?.bodySize ?? -1
  const headers = e.response?.headersSize ?? -1
  if (body < 0) return -1
  return body + Math.max(0, headers)
}

function normalizeTimings(e: HarEntry): Entry['timings'] {
  const t = e.timings
  return {
    blocked: t?.blocked ?? -1,
    dns: t?.dns ?? -1,
    connect: t?.connect ?? -1,
    ssl: t?.ssl ?? -1,
    send: t?.send ?? 0,
    wait: t?.wait ?? 0,
    receive: t?.receive ?? 0,
  }
}

/** `pages` are the ids of the pages in the log; a reference to any other leads nowhere. */
export function toEntry(source: HarEntry, id: number, pages?: ReadonlySet<string | undefined>): Entry {
  const raw = repairEntry(source)
  const url = raw.request?.url ?? ''
  const { host, path } = splitUrl(url)
  const operation = graphQlOperation(raw)
  return {
    id,
    raw,
    method: raw.request?.method || '?',
    url,
    host,
    path,
    status: raw.response?.status ?? 0,
    statusText: raw.response?.statusText ?? '',
    pending: raw.response?._pending === true,
    page: pages?.has(raw.pageref) ? (raw.pageref ?? '') : '',
    operation,
    kind: requestKind(raw),
    type: resourceType(raw),
    size: contentSize(raw),
    transferSize: transferSize(raw),
    time: Math.max(0, raw.time || 0),
    startTime: Date.parse(raw.startedDateTime) || 0,
    timings: normalizeTimings(raw),
    initiator: initiatorUrl(raw),
    httpVersion: raw.response?.httpVersion || raw.request?.httpVersion || '',
    priority: priorityOf(raw._priority),
    cache: cacheResult(raw),
    error: failureReason(raw) || (operation ? graphQlError(raw) : ''),
  }
}

/** Builds entries; `ids` restores stable ids from a persisted session. */
export function toEntries(log: HarLog, ids?: readonly number[]): Entry[] {
  const useIds = ids && ids.length === log.entries.length
  const pages = new Set(log.pages?.map((page) => page.id))
  return log.entries.map((raw, i) => toEntry(raw, useIds ? ids[i]! : i, pages))
}

/** Earliest start and latest finish. Loops instead of Math.min(...) to stay safe on huge captures. */
export function captureRange(entries: readonly Entry[]): CaptureRange {
  let start = Infinity
  let end = -Infinity
  for (const e of entries) {
    if (!e.startTime) continue
    if (e.startTime < start) start = e.startTime
    if (e.startTime + e.time > end) end = e.startTime + e.time
  }
  return Number.isFinite(start) ? { start, end } : { start: 0, end: 0 }
}

export function growRange(range: CaptureRange, e: Entry): CaptureRange {
  if (!e.startTime) return range
  const end = e.startTime + e.time
  if (!range.start && !range.end) return { start: e.startTime, end }
  return { start: Math.min(range.start, e.startTime), end: Math.max(range.end, end) }
}

export function withEntries(log: HarLog, entries: readonly Entry[]): HarLog {
  return { ...log, entries: entries.map((e) => e.raw) }
}
