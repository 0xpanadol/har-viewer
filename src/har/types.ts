import type { CacheResult } from './cache'
import type { Operation } from './graphql'
import type { RequestKind } from './kind'
import type { Priority } from './priority'

/* ─── HAR 1.2 spec (http://www.softwareishard.com/blog/har-12-spec/) ─── */

export interface HarFile {
  log: HarLog
}

export interface HarLog {
  version?: string
  creator?: { name: string; version: string }
  pages?: HarPage[]
  entries: HarEntry[]
}

export interface HarPage {
  id?: string
  title?: string
  startedDateTime?: string
  pageTimings?: { onContentLoad?: number; onLoad?: number }
}

export interface HarEntry {
  startedDateTime: string
  time: number
  request: HarRequest
  response: HarResponse
  timings: HarTimings
  serverIPAddress?: string
  connection?: string
  pageref?: string
  cache?: Record<string, unknown>
  /** A note that somebody made on it (see ./annotations). */
  comment?: string
  /** HTTP Toolkit, and this viewer. */
  _pinned?: boolean
  _initiator?: HarInitiator
  /** How urgent it was in the end, and at first. Chrome, Edge, Safari and Firefox. */
  _priority?: string
  _initialPriority?: string
  /** Chrome and Edge: "memory" or "disk". */
  _fromCache?: string
  /** Safari: "Network Load", "Disk Cache" and so on. */
  _fetchType?: string
  /** Chrome, Edge and Playwright: what the resource was requested as, e.g. xhr, script or document. */
  _resourceType?: string
  _webSocketMessages?: WebSocketMessage[]
}

export interface HarInitiator {
  /** parser, script, preload, preflight, other… */
  type?: string
  url?: string
  /** Counted from 0. */
  lineNumber?: number
  /** Which code made the request, when a script did. */
  stack?: HarStack
}

export interface HarStack {
  callFrames?: Array<{ functionName?: string; url?: string; lineNumber?: number } | null>
  /** What called that code later on, such as a timer or a promise. */
  parent?: HarStack
}

export interface WebSocketMessage {
  type: 'send' | 'receive'
  time: number
  opcode: number
  data: string
}

export interface HarRequest {
  method: string
  url: string
  httpVersion: string
  headers: HarNameValue[]
  queryString: HarNameValue[]
  cookies: HarCookie[]
  postData?: HarPostData
  headersSize: number
  bodySize: number
}

export interface HarResponse {
  status: number
  statusText: string
  httpVersion: string
  headers: HarNameValue[]
  cookies: HarCookie[]
  content: HarContent
  redirectURL: string
  headersSize: number
  bodySize: number
  /** Chrome: bytes received, headers included. Set even when `bodySize` is unknown (HTTP/2 and HTTP/3). */
  _transferSize?: number
  /** Why it failed. Playwright calls it `_failureText`. */
  _error?: string
  _failureText?: string
  _fetchedViaServiceWorker?: boolean
  _serviceWorkerResponseSource?: string
  _pending?: boolean
}

export interface HarNameValue {
  name: string
  value: string
}

export interface HarCookie {
  name: string
  value: string
  path?: string
  domain?: string
  expires?: string
  httpOnly?: boolean
  secure?: boolean
  sameSite?: string
}

export interface HarPostData {
  mimeType: string
  text?: string
  params?: HarParam[]
}

/** A field of a form. */
export interface HarParam extends HarNameValue {
  fileName?: string
  contentType?: string
}

export interface HarContent {
  size: number
  compression?: number
  mimeType: string
  text?: string
  encoding?: string
}

export interface HarTimings {
  blocked?: number
  dns?: number
  connect?: number
  ssl?: number
  send: number
  wait: number
  receive: number
}

/* ─── Normalized model ─── */

/** A HAR entry flattened into the fields the UI filters, sorts and renders on. */
export interface Entry {
  /** Stable for the lifetime of a capture — survives deletions and session restores. */
  id: number
  raw: HarEntry
  method: string
  url: string
  host: string
  path: string
  status: number
  statusText: string
  pending: boolean
  /** The id of the page that requested it, or empty when the capture doesn't tell. */
  page: string
  /** What it asks a GraphQL server for, or null when it is another kind of request. */
  operation: Operation | null
  /** What the resource was requested as: a fetch, a document, a script… */
  kind: RequestKind
  /** What came back, as a short label for the content type: json, js, css, html, img, font… */
  type: string
  /** Decoded content size in bytes, or -1 when unknown. */
  size: number
  /** Bytes on the wire, or -1 when unknown. */
  transferSize: number
  time: number
  startTime: number
  timings: Required<HarTimings>
  /** The URL of what requested it: a page, a script, a stylesheet… Empty when that isn't known. */
  initiator: string
  httpVersion: string
  priority: Priority | ''
  /** Which cache it came from, or missed. Empty when none had to do with it. */
  cache: CacheResult | ''
  /**
   * Why it failed. The status can still be a good one: when the response broke off, or when it says
   * that a GraphQL operation has errors.
   */
  error: string
}

export type StatusGroup = 'pending' | '1xx' | '2xx' | '3xx' | '4xx' | '5xx' | 'failed'

export interface ValidationIssue {
  /** Entry id, or null for log-level problems. */
  entryId: number | null
  level: 'error' | 'warning'
  message: string
}

export interface CaptureRange {
  start: number
  end: number
}
