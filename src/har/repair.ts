import type { HarEntry, HarLog } from './types'

/**
 * Captures come from many tools and some write fields the spec doesn't allow: null headers, a
 * header without a name, a body that is an object. The rest of the app trusts the types, so every
 * log and entry passes through here first. Values of the right type are kept as they are, close ones are
 * converted (`"200"` → `200`) and the rest are left out, as if the capture didn't have them.
 */
type Rule = (value: unknown) => unknown

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text: Rule = (value) =>
  typeof value === 'string'
    ? value
    : typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : undefined

const flag: Rule = (value) => (typeof value === 'boolean' ? value : undefined)

/** Some tools store a JSON body as the parsed value. */
const bodyText: Rule = (value) =>
  typeof value === 'object' && value !== null ? JSON.stringify(value) : text(value)

const number: Rule = (value) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value !== 'string' || !value.trim()) return undefined
  return Number.isFinite(Number(value)) ? Number(value) : undefined
}

/** Applies a rule per field. Returns the same object when nothing had to change. */
const object =
  (rules: Record<string, Rule>): Rule =>
  (value) => {
    if (!isObject(value)) return undefined
    let repaired = value
    for (const key in rules) {
      const before = value[key]
      if (before === undefined) continue
      const after = rules[key]!(before)
      if (Object.is(after, before)) continue
      if (repaired === value) repaired = { ...value }
      repaired[key] = after
    }
    return repaired
  }

/** Leaves out items the rule rejects. Returns the same array when nothing had to change. */
const list =
  (rule: Rule): Rule =>
  (value) => {
    if (!Array.isArray(value)) return undefined
    const items = value.map(rule)
    return items.every((item, i) => item !== undefined && Object.is(item, value[i]))
      ? value
      : items.filter((item) => item !== undefined)
  }

/** Headers, cookies and parameters. One without a name can be neither shown nor sent. */
const pair =
  (rules: Record<string, Rule> = {}): Rule =>
  (value) => {
    const repaired = object({ name: text, value: text, ...rules })(value)
    if (!isObject(repaired) || repaired.name === undefined) return undefined
    return repaired.value === undefined ? { ...repaired, value: '' } : repaired
  }

const pairs = list(pair())
const cookies = list(pair({ domain: text, path: text, expires: text, sameSite: text }))

/** Only as far as it matters, because there may be hundreds of calls. */
const stack: Rule = (value) =>
  object({ callFrames: (frames) => (Array.isArray(frames) ? frames : undefined), parent: stack })(value)

const initiatorFields = object({ type: text, url: text, lineNumber: number, stack })
/** Browsertime and sitespeed.io write no more than the URL. */
const initiator: Rule = (value) => initiatorFields(typeof value === 'string' ? { url: value } : value)

const entry = object({
  startedDateTime: text,
  time: number,
  serverIPAddress: text,
  connection: text,
  pageref: text,
  comment: text,
  _pinned: flag,
  _resourceType: text,
  _priority: text,
  _initialPriority: text,
  _fromCache: text,
  _fetchType: text,
  request: object({
    method: text,
    url: text,
    httpVersion: text,
    headers: pairs,
    queryString: pairs,
    cookies,
    postData: object({
      mimeType: text,
      text: bodyText,
      params: list(pair({ fileName: text, contentType: text })),
    }),
  }),
  response: object({
    status: number,
    statusText: text,
    httpVersion: text,
    headers: pairs,
    cookies,
    content: object({ size: number, mimeType: text, text: bodyText, encoding: text }),
    redirectURL: text,
    headersSize: number,
    bodySize: number,
    _transferSize: number,
    _error: text,
    _failureText: text,
  }),
  timings: object({
    blocked: number,
    dns: number,
    connect: number,
    ssl: number,
    send: number,
    wait: number,
    receive: number,
  }),
  _initiator: initiator,
  _webSocketMessages: list((value) => {
    const message = object({ time: number, data: bodyText })(value)
    if (!isObject(message)) return undefined
    return message.time === undefined || message.data === undefined
      ? { ...message, time: message.time ?? 0, data: message.data ?? '' }
      : message
  }),
})

const log = object({
  version: text,
  creator: object({ name: text, version: text }),
  pages: list(
    object({
      id: text,
      title: text,
      startedDateTime: text,
      pageTimings: object({ onContentLoad: number, onLoad: number }),
    }),
  ),
})

/** Everything but the entries, which are repaired one by one as they are read. */
export function repairLog(value: HarLog): HarLog {
  return log(value) as HarLog
}

/** Something that isn't an entry at all becomes an empty one, which validation then points out. */
export function repairEntry(value: unknown): HarEntry {
  return (entry(value) ?? {}) as HarEntry
}
