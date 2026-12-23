import { responseBytes } from './decode'
import { toDraft, toRequest } from './draft'
import { findHeader, isSetByBrowser } from './headers'
import { toEntry } from './parse'
import type { Entry, HarEntry, HarNameValue, HarRequest } from './types'

/** What came back for a request that was sent again. */
export interface ReplayResult {
  status: number
  statusText: string
  headers: Array<[string, string]>
  body: string
  /** Set when the body isn't text. */
  bodyEncoding?: 'base64'
  /** Whether there was more to the body than this. */
  bodyTruncated?: boolean
  durationMs: number
  /** The part of the duration that passed before the response began. */
  waitMs?: number
  /** Where the response came from, when that isn't where the request went. */
  redirectedTo?: string
  /** Whether this page sent the request, rather than something without a browser's restrictions. */
  fromPage?: boolean
  /** Whether the browser may have hidden headers from this page. */
  headersHidden?: boolean
}

/** The headers of a response that a page may always read, wherever it came from. */
const ALWAYS_READABLE = new Set([
  'cache-control',
  'content-language',
  'content-length',
  'content-type',
  'expires',
  'last-modified',
  'pragma',
])

const withoutBrowserHeaders = (request: HarRequest): HarRequest => ({
  ...request,
  headers: request.headers.filter((h) => !isSetByBrowser(h.name)),
})

/** A replay as an entry of its own, to show and compare like any other. */
export function replayedEntry(
  original: Entry,
  request: HarRequest,
  result: ReplayResult,
  sentAt: number,
): Entry {
  const { status, statusText, body, bodyEncoding: encoding, durationMs, waitMs = durationMs } = result
  const headers = result.headers.map(([name, value]) => ({ name, value }))
  const content = {
    mimeType: findHeader(headers, 'content-type') ?? '',
    text: body,
    ...(encoding && { encoding }),
  }
  const raw: HarEntry = {
    startedDateTime: new Date(sentAt).toISOString(),
    time: durationMs,
    request: { ...(result.fromPage ? withoutBrowserHeaders(request) : request), httpVersion: '' },
    response: {
      status,
      statusText,
      httpVersion: '',
      headers,
      cookies: [],
      content: { ...content, size: responseBytes(content).length },
      redirectURL: '',
      headersSize: -1,
      bodySize: -1,
    },
    timings: { send: 0, wait: waitMs, receive: durationMs - waitMs },
    _resourceType: original.raw._resourceType,
  }
  return toEntry(raw, original.id)
}

/**
 * The original with only what is known about its replay as well. Without this, comparing the two
 * would list everything that a browser keeps from pages as a difference.
 */
export function comparableOriginal(original: Entry, replayed: Entry, result: ReplayResult): Entry {
  const { serverIPAddress: _address, ...raw } = original.raw
  const request = toRequest(toDraft(raw.request), raw.request)
  const headers = raw.response?.headers ?? []
  const known = new Set(replayed.raw.response.headers.map((h) => h.name.toLowerCase()))
  const readable = ({ name }: HarNameValue) =>
    known.has(name.toLowerCase()) || ALWAYS_READABLE.has(name.toLowerCase())
  return toEntry(
    {
      ...raw,
      request: { ...(result.fromPage ? withoutBrowserHeaders(request) : request), httpVersion: '' },
      response: {
        ...raw.response,
        httpVersion: '',
        headers: result.headersHidden ? headers.filter(readable) : headers,
      },
    },
    original.id,
  )
}
