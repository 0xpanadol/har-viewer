import { groupBy } from '@/lib/group-by'
import { requestBodyText, responseBodyText } from './body'
import { cacheDetail } from './cache'
import { operationText } from './graphql'
import { KIND_LABELS } from './kind'
import { statusGroup } from './parse'
import type { Entry, HarNameValue } from './types'

export interface CaptureStats {
  count: number
  totalBytes: number
  totalTime: number
  avgTime: number
  errors: number
  domains: number
  byStatus: Record<string, number>
}

const hasFailed = (e: Entry) => !e.pending && (e.status >= 400 || e.status === 0)

export function captureStats(entries: readonly Entry[]): CaptureStats {
  const byStatus: Record<string, number> = {}
  let totalBytes = 0
  let totalTime = 0
  let errors = 0
  const domains = new Set<string>()
  for (const e of entries) {
    totalBytes += Math.max(0, e.size)
    totalTime += e.time
    if (hasFailed(e)) errors++
    domains.add(e.host)
    const group = statusGroup(e.status)
    byStatus[group] = (byStatus[group] ?? 0) + 1
  }
  return {
    count: entries.length,
    totalBytes,
    totalTime,
    avgTime: entries.length ? totalTime / entries.length : 0,
    errors,
    domains: domains.size,
    byStatus,
  }
}

/** One request and the one it is compared with. */
export type EntryPair = readonly [before: Entry, after: Entry]

export type StatusChange = 'broke' | 'fixed' | 'other' | null

export const CHANGE_LABELS = {
  status: 'Status',
  time: 'Time',
  size: 'Size',
  request: 'Request body',
  response: 'Response body',
  calls: 'Number of calls',
} as const

export type ChangeKind = keyof typeof CHANGE_LABELS

export interface CallChange {
  pair: EntryPair
  timeDelta: number
  sizeDelta: number
  statusChange: StatusChange
  /** What differs enough to mention. */
  kinds: ChangeKind[]
}

export interface ChangedEndpoint extends Omit<CallChange, 'pair' | 'kinds'> {
  key: string
  /** The calls that changed, most notable first. The deltas and status change are the first one's. */
  pairs: [EntryPair, ...EntryPair[]]
  /** What differs in any of the calls. */
  kinds: ReadonlySet<ChangeKind>
  /** How often the endpoint was called in each capture, and how many of the paired calls changed. */
  calls: { before: number; after: number; changed: number }
}

export interface CaptureDiff {
  added: Entry[]
  removed: Entry[]
  changed: ChangedEndpoint[]
}

/** Endpoints are matched on method + path without query string, and those of GraphQL on what is asked for. */
export function endpointKey({ method, host, path, operation }: Entry): string {
  const address = `${method} ${host}${path.split('?')[0]}`
  return operation ? `${address} ${operation.name}` : address
}

const SIGNIFICANT_TIME_MS = 50
const SIGNIFICANT_SIZE_BYTES = 512

/** From the same call to merely the same endpoint. Parallel calls finish in any order. */
const IDENTITIES: ReadonlyArray<(e: Entry) => string> = [
  (e) => `${e.path}\n${requestBodyText(e) ?? ''}`,
  (e) => e.path,
  () => '',
]

/** Pairs up the calls to one endpoint, best match first; calls without a counterpart are left out. */
function pairCalls(before: readonly Entry[], after: readonly Entry[]): EntryPair[] {
  const pairs: EntryPair[] = []
  let unpaired = before
  let candidates = after
  for (const identity of IDENTITIES) {
    const waiting = new Map(
      [...groupBy(candidates, identity)].map(([key, calls]) => [key, calls.values()] as const),
    )
    const taken = new Set<Entry>()
    unpaired = unpaired.filter((call) => {
      const match = waiting.get(identity(call))?.next().value
      if (!match) return true
      taken.add(match)
      pairs.push([call, match])
      return false
    })
    candidates = candidates.filter((call) => !taken.has(call))
  }
  return pairs
}

function statusChange(before: Entry, after: Entry): StatusChange {
  if (before.status === after.status) return null
  if (hasFailed(before) === hasFailed(after)) return 'other'
  return hasFailed(after) ? 'broke' : 'fixed'
}

/** Undefined on either side means that the capture leaves the body out, so nothing can be said. */
const differs = (before: string | undefined, after: string | undefined) =>
  before !== undefined && after !== undefined && before !== after

function responseChanged(before: Entry, after: Entry): boolean {
  const a = before.raw.response?.content
  const b = after.raw.response?.content
  // Decoding is only worth it when one capture has the body as base64 and the other as text.
  if (a?.text && b?.text && a.encoding === b.encoding) return a.text !== b.text
  return differs(responseBodyText(before), responseBodyText(after))
}

export function compareCalls(pair: EntryPair): CallChange {
  const [before, after] = pair
  // A request still in flight has no status, time, size or response to compare yet.
  const comparable = !before.pending && !after.pending
  const sized = comparable && before.size >= 0 && after.size >= 0
  const timeDelta = comparable ? after.time - before.time : 0
  const sizeDelta = sized ? after.size - before.size : 0
  const status = comparable ? statusChange(before, after) : null
  const kinds: ChangeKind[] = []
  if (status) kinds.push('status')
  if (Math.abs(timeDelta) > SIGNIFICANT_TIME_MS) kinds.push('time')
  if (Math.abs(sizeDelta) > SIGNIFICANT_SIZE_BYTES) kinds.push('size')
  if (differs(requestBodyText(before), requestBodyText(after))) kinds.push('request')
  if (comparable && responseChanged(before, after)) kinds.push('response')
  return { pair, timeDelta, sizeDelta, statusChange: status, kinds }
}

type Impact = Pick<CallChange, 'statusChange' | 'timeDelta' | 'sizeDelta'>

const statusRank = (c: Impact) => (c.statusChange === 'broke' ? 2 : c.statusChange === 'fixed' ? 1 : 0)

/** What broke comes first, then what got fixed, then the biggest difference in time and size. */
const byImpact = (x: Impact, y: Impact) =>
  statusRank(y) - statusRank(x) ||
  Math.abs(y.timeDelta) - Math.abs(x.timeDelta) ||
  Math.abs(y.sizeDelta) - Math.abs(x.sizeDelta)

export function diffCaptures(before: readonly Entry[], after: readonly Entry[]): CaptureDiff {
  const a = groupBy(before, endpointKey)
  const b = groupBy(after, endpointKey)
  const added: Entry[] = []
  const removed: Entry[] = []
  const changed: ChangedEndpoint[] = []

  for (const [key, calls] of b) {
    const previous = a.get(key)
    if (!previous) {
      added.push(...calls)
      continue
    }
    const compared = pairCalls(previous, calls).map(compareCalls).sort(byImpact)
    const changes = compared.filter((c) => c.kinds.length > 0)
    const kinds = new Set(changes.flatMap((c) => c.kinds))
    if (previous.length !== calls.length) kinds.add('calls')
    if (!kinds.size) continue
    const { timeDelta, sizeDelta, statusChange, pair } = changes[0] ?? compared[0]!
    changed.push({
      key,
      pairs: [pair, ...changes.slice(1).map((c) => c.pair)],
      timeDelta,
      sizeDelta,
      statusChange,
      kinds,
      calls: { before: previous.length, after: calls.length, changed: changes.length },
    })
  }
  for (const [key, calls] of a) if (!b.has(key)) removed.push(...calls)

  return { added, removed, changed: changed.sort(byImpact) }
}

export interface FieldDiff {
  name: string
  /** Undefined when that side doesn't have it. A field that occurs more than once has a line for each. */
  before: string | undefined
  after: string | undefined
}

export const hasChanged = (field: FieldDiff) => field.before !== field.after

function byName(fields: readonly HarNameValue[]): Map<string, string> {
  const values = new Map<string, string>()
  for (const { name, value } of fields) {
    const known = values.get(name)
    values.set(name, known === undefined ? value : `${known}\n${value}`)
  }
  return values
}

/** Every field of either side, in alphabetical order. */
function diffFields(before: readonly HarNameValue[], after: readonly HarNameValue[]): FieldDiff[] {
  const a = byName(before)
  const b = byName(after)
  return [...new Set([...a.keys(), ...b.keys()])]
    .sort()
    .map((name) => ({ name, before: a.get(name), after: b.get(name) }))
}

/** Compares headers. HTTP doesn't care about the case of their names. */
export function diffHeaders(before: readonly HarNameValue[] = [], after: readonly HarNameValue[] = []) {
  const lowerCase = (headers: readonly HarNameValue[]) =>
    headers.map((h) => ({ name: h.name.toLowerCase(), value: h.value }))
  return diffFields(lowerCase(before), lowerCase(after))
}

const queryOf = (e: Entry): HarNameValue[] =>
  URL.canParse(e.url) ? Array.from(new URL(e.url).searchParams, ([name, value]) => ({ name, value })) : []

export const diffQuery = (before: Entry, after: Entry) => diffFields(queryOf(before), queryOf(after))

const GENERAL: ReadonlyArray<readonly [name: string, valueOf: (e: Entry) => string | null | undefined]> = [
  ['Method', (e) => e.method],
  // The query has fields of its own.
  ['URL', (e) => e.url.split('?')[0]],
  ['GraphQL', (e) => e.operation && operationText(e.operation)],
  ['Status', (e) => (e.pending ? 'Pending' : e.status ? String(e.status) : 'Failed')],
  ['Error', (e) => e.error],
  ['Redirects to', (e) => e.raw.response?.redirectURL],
  ['Content type', (e) => e.raw.response?.content?.mimeType],
  ['Requested as', (e) => KIND_LABELS[e.kind]],
  ['Protocol', (e) => e.httpVersion],
  ['Priority', (e) => e.priority],
  ['Served from', cacheDetail],
  ['Remote address', (e) => e.raw.serverIPAddress],
]

/** What identifies and describes the two requests, leaving out what neither has. */
export function diffGeneral(before: Entry, after: Entry): FieldDiff[] {
  return GENERAL.map(([name, valueOf]) => ({
    name,
    before: valueOf(before) || undefined,
    after: valueOf(after) || undefined,
  })).filter((field) => field.before !== undefined || field.after !== undefined)
}

export interface FieldGroup {
  title: string
  fields: FieldDiff[]
}

/** Everything about two requests but their bodies, leaving out groups that neither has. */
export function diffDetails([before, after]: EntryPair): FieldGroup[] {
  const [a, b] = [before.raw, after.raw]
  return [
    { title: 'General', fields: diffGeneral(before, after) },
    { title: 'Query parameters', fields: diffQuery(before, after) },
    { title: 'Response headers', fields: diffHeaders(a.response?.headers, b.response?.headers) },
    { title: 'Request headers', fields: diffHeaders(a.request?.headers, b.request?.headers) },
  ].filter((group) => group.fields.length > 0)
}
