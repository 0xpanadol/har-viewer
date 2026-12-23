import { isBinary } from '@/har/body'
import { bytesToBase64 } from '@/har/decode'
import { headerError, isSetByBrowser } from '@/har/headers'
import { toEntry } from '@/har/parse'
import type { ReplayResult } from '@/har/replay'
import type { Entry, HarRequest } from '@/har/types'
import { hostHooks, isStreamConnected, streamAcceptsEdits, streamReplay } from './stream'

export type Sender = 'host' | 'stream' | 'page'

/** What sends a request again. A host or server that can't be given another one leaves that to this page. */
export function senderOf(edited: boolean): Sender {
  const host = hostHooks()
  if (host?.onReplay && (!edited || host.acceptsEdits)) return 'host'
  if (isStreamConnected() && (!edited || streamAcceptsEdits())) return 'stream'
  return 'page'
}

/** The body of a request sent from this page. Browsers refuse to send one with GET and HEAD. */
export const pageSendsBody = (method: string) => !/^(?:GET|HEAD)$/i.test(method)

interface Body {
  bytes: Uint8Array<ArrayBuffer>
  complete: boolean
}

/** Reads what there is: a stream can go on forever, and stopping one keeps what already arrived. */
async function readBody(response: Response): Promise<Body> {
  const chunks: Array<Uint8Array<ArrayBuffer>> = []
  let complete = false
  try {
    const reader = response.body?.getReader()
    for (;;) {
      const chunk = await reader?.read()
      if (!chunk || chunk.done) break
      chunks.push(chunk.value)
    }
    complete = true
  } catch {
    /* stopped, or the connection broke off */
  }
  return { bytes: new Uint8Array(await new Blob(chunks).arrayBuffer()), complete }
}

/** Bytes as text in the encoding the server names, or as base64 when they aren't text. */
function decodeBody({ bytes, complete }: Body, type: string): Pick<ReplayResult, 'body' | 'bodyEncoding'> {
  const charset = /charset="?([^\s;"]+)/i.exec(type)?.[1]
  for (const label of charset ? [charset, 'utf-8'] : ['utf-8']) {
    try {
      const body = new TextDecoder(label, { fatal: true }).decode(bytes, { stream: !complete })
      if (!isBinary(body)) return { body }
    } catch {
      /* not in this encoding, or not one that browsers know */
    }
  }
  return { body: bytesToBase64(bytes), bodyEncoding: 'base64' }
}

interface PageOptions {
  signal?: AbortSignal
  /** Sends the cookies this browser has for the server, if the server and the browser allow it. */
  withCookies?: boolean
}

/** Sends a request from this page, which other sites only answer when they allow it (CORS). */
export async function sendFromPage(
  { method, url, headers, postData }: HarRequest,
  { signal, withCookies = false }: PageOptions = {},
): Promise<ReplayResult> {
  const sent = new Headers()
  for (const header of headers) {
    if (!isSetByBrowser(header.name) && !headerError(header)) sent.append(header.name, header.value)
  }
  const started = performance.now()
  const response = await fetch(url, {
    method,
    headers: sent,
    // As bytes: the browser would add a content type to text that has none.
    body: postData?.text && pageSendsBody(method) ? new TextEncoder().encode(postData.text) : undefined,
    mode: 'cors',
    credentials: withCookies ? 'include' : 'omit',
    // An answer from the browser's cache would say nothing about the server.
    cache: 'no-store',
    signal,
  })
  const waitMs = performance.now() - started
  const body = await readBody(response)
  return {
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers],
    ...decodeBody(body, response.headers.get('content-type') ?? ''),
    bodyTruncated: !body.complete,
    durationMs: performance.now() - started,
    waitMs,
    redirectedTo: response.redirected ? response.url : undefined,
    fromPage: true,
    headersHidden: response.type === 'cors',
  }
}

interface Replay extends PageOptions {
  /** The captured request. */
  entry: Entry
  /** What to send. */
  request: HarRequest
  /** Whether that is anything else than what was captured. */
  edited: boolean
}

export function replay({ entry, request, edited, ...options }: Replay): Promise<ReplayResult> {
  const { signal } = options
  switch (senderOf(edited)) {
    case 'host':
      return hostHooks()!.onReplay!(edited ? toEntry({ ...entry.raw, request }, entry.id) : entry, signal)
    case 'stream':
      return streamReplay(entry.id, { edited: edited ? request : undefined, signal })
    case 'page':
      return sendFromPage(request, options)
  }
}

const LOCAL_HOST = /^(?:localhost|.+\.localhost|127\..+|\[::1\])$/

/** Browsers only tell a page that a request failed, not why. This is the most likely reason. */
export function likelyCause({ method, url }: HarRequest): string {
  if (/^(?:CONNECT|TRACE|TRACK)$/i.test(method)) return `Browsers don’t let a page send ${method}.`
  const { protocol, hostname } = new URL(url)
  if (navigator.onLine === false && !LOCAL_HOST.test(hostname)) return 'This device is offline.'
  if (location.protocol === 'https:' && protocol === 'http:' && !LOCAL_HOST.test(hostname)) {
    return 'This page is on https, and browsers block requests from there to plain http addresses.'
  }
  return 'Browsers only let a page call servers that allow other sites (CORS), and don’t say more than that. The request may have reached the server all the same.'
}
