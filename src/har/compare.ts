import { statusGroup } from './parse'
import type { Entry } from './types'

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

export interface ChangedEndpoint {
  key: string
  /** The pair of calls that changed the most; the deltas and status change are theirs. */
  before: Entry
  after: Entry
  timeDelta: number
  sizeDelta: number
  statusChange: StatusChange
  /** How often the endpoint was called in each capture, and how many of the paired calls changed. */
  calls: { before: number; after: number; changed: number }
}

export type StatusChange = 'broke' | 'fixed' | 'other' | null

export interface CaptureDiff {
  added: Entry[]
  removed: Entry[]
  changed: ChangedEndpoint[]
}

/** Endpoints are matched on method + path without query string. */
export const endpointKey = (e: Entry) => `${e.method} ${e.host}${e.path.split('?')[0]}`

const SIGNIFICANT_TIME_MS = 50
const SIGNIFICANT_SIZE_BYTES = 512

function groupBy(entries: readonly Entry[], keyOf: (e: Entry) => string): Map<string, Entry[]> {
  const groups = new Map<string, Entry[]>()
  for (const e of entries) {
    const key = keyOf(e)
    const group = groups.get(key)
    if (group) group.push(e)
    else groups.set(key, [e])
  }
  return groups
}

type Pair = readonly [before: Entry, after: Entry]

/** From the same call to merely the same endpoint. Parallel calls finish in any order. */
const IDENTITIES: ReadonlyArray<(e: Entry) => string> = [
  (e) => `${e.path}\n${e.raw.request?.postData?.text ?? ''}`,
  (e) => e.path,
  () => '',
]

/** Pairs up the calls to one endpoint, best match first; calls without a counterpart are left out. */
function pairCalls(before: readonly Entry[], after: readonly Entry[]): Pair[] {
  const pairs: Pair[] = []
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

type CallChange = Pick<ChangedEndpoint, 'before' | 'after' | 'timeDelta' | 'sizeDelta' | 'statusChange'>

function compareCalls([before, after]: Pair): CallChange {
  // A request still in flight has no status, time or size to compare yet.
  const comparable = !before.pending && !after.pending
  const sized = comparable && before.size >= 0 && after.size >= 0
  return {
    before,
    after,
    timeDelta: comparable ? after.time - before.time : 0,
    sizeDelta: sized ? after.size - before.size : 0,
    statusChange: comparable ? statusChange(before, after) : null,
  }
}

const isSignificant = (c: CallChange) =>
  c.statusChange !== null ||
  Math.abs(c.timeDelta) > SIGNIFICANT_TIME_MS ||
  Math.abs(c.sizeDelta) > SIGNIFICANT_SIZE_BYTES

const statusRank = (c: CallChange) => (c.statusChange === 'broke' ? 2 : c.statusChange === 'fixed' ? 1 : 0)

/** What broke comes first, then what got fixed, then the biggest difference in time and size. */
const byImpact = (x: CallChange, y: CallChange) =>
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
    const pairs = pairCalls(previous, calls).map(compareCalls).sort(byImpact)
    const count = pairs.filter(isSignificant).length
    if (count || previous.length !== calls.length) {
      changed.push({
        key,
        ...(pairs.find(isSignificant) ?? pairs[0]!),
        calls: { before: previous.length, after: calls.length, changed: count },
      })
    }
  }
  for (const [key, calls] of a) if (!b.has(key)) removed.push(...calls)

  return { added, removed, changed: changed.sort(byImpact) }
}

export interface HeaderDelta {
  name: string
  before: string | undefined
  after: string | undefined
}

export function diffHeaders(
  before: { name: string; value: string }[] = [],
  after: { name: string; value: string }[] = [],
): HeaderDelta[] {
  const a = new Map(before.map((h) => [h.name.toLowerCase(), h.value]))
  const b = new Map(after.map((h) => [h.name.toLowerCase(), h.value]))
  return [...new Set([...a.keys(), ...b.keys()])]
    .sort()
    .filter((name) => a.get(name) !== b.get(name))
    .map((name) => ({ name, before: a.get(name), after: b.get(name) }))
}
