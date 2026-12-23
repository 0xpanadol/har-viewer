import type { Entry } from '@/har/types'
import { hostHooks, isStreamConnected, streamReplay } from './stream'

export interface ReplayResult {
  status: number
  statusText: string
  headers: Array<[string, string]>
  body: string
  durationMs: number
}

/** Headers the browser forbids or computes itself; sending them makes fetch() throw or lie. */
const FORBIDDEN = new Set([
  'host',
  'content-length',
  'connection',
  'accept-encoding',
  'cookie',
  'origin',
  'referer',
  'user-agent',
  'sec-fetch-site',
  'sec-fetch-mode',
  'sec-fetch-dest',
  'sec-fetch-user',
])

const BODY_LIMIT = 200_000

const methodOf = (entry: Entry) => entry.raw.request?.method || 'GET'

/** These only read, by definition. Sending anything else a second time can change data. */
const READ_ONLY = new Set(['GET', 'HEAD', 'OPTIONS'])
export const isReadOnly = (entry: Entry) => READ_ONLY.has(methodOf(entry).toUpperCase())

/** The body a replay sends. The browser refuses to send one with GET and HEAD. */
export const replayBody = (entry: Entry): string | undefined =>
  /^(get|head)$/i.test(methodOf(entry)) ? undefined : entry.raw.request?.postData?.text

/**
 * Re-issues the request from this page. Cross-origin requests only succeed when the
 * server allows CORS for this origin; cookies are never sent.
 */
export async function replayRequest(entry: Entry, signal?: AbortSignal): Promise<ReplayResult> {
  const headers = new Headers()
  for (const h of entry.raw.request?.headers ?? []) {
    const name = h.name.toLowerCase()
    if (name.startsWith(':') || name.startsWith('sec-ch-') || FORBIDDEN.has(name)) continue
    try {
      headers.set(h.name, h.value)
    } catch {
      /* invalid header name/value for fetch — skip */
    }
  }

  const started = performance.now()
  const response = await fetch(entry.url, {
    method: methodOf(entry),
    headers,
    body: replayBody(entry),
    mode: 'cors',
    credentials: 'omit',
    signal,
  })
  const text = await response.text()
  return {
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers],
    body:
      text.length > BODY_LIMIT
        ? `${text.slice(0, BODY_LIMIT)}\n\n… truncated (${text.length.toLocaleString()} chars)`
        : text,
    durationMs: performance.now() - started,
  }
}

/** Whether this page sends the request itself, rather than the host app or the stream's server. */
export const replaysFromPage = () => !hostHooks()?.onReplay && !isStreamConnected()

/** Replays via host hook or live stream when connected, else from this page. */
export function replayEntry(entry: Entry, signal?: AbortSignal): Promise<ReplayResult> {
  const onReplay = hostHooks()?.onReplay
  if (onReplay) return onReplay(entry, signal)
  return isStreamConnected() ? streamReplay(entry.id, signal) : replayRequest(entry, signal)
}
