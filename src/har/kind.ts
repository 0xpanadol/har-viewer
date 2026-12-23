import { findHeader } from './headers'
import type { HarEntry } from './types'

/** What a resource was requested as, grouped the way browser dev tools do it. */
export type RequestKind =
  'fetch' | 'doc' | 'css' | 'js' | 'font' | 'img' | 'media' | 'manifest' | 'socket' | 'wasm' | 'other'

/** In the order the filters list them. */
export const KIND_LABELS: Record<RequestKind, string> = {
  fetch: 'Fetch/XHR',
  doc: 'Doc',
  css: 'CSS',
  js: 'JS',
  font: 'Font',
  img: 'Img',
  media: 'Media',
  manifest: 'Manifest',
  socket: 'Socket',
  wasm: 'Wasm',
  other: 'Other',
}

/** `_resourceType`, which Chrome, Edge and Playwright record. "other" says too little to go by. */
const BY_RESOURCE_TYPE: Record<string, RequestKind> = {
  xhr: 'fetch',
  fetch: 'fetch',
  eventsource: 'fetch',
  document: 'doc',
  prefetch: 'doc',
  stylesheet: 'css',
  'sm-stylesheet': 'css',
  script: 'js',
  'sm-script': 'js',
  font: 'font',
  image: 'img',
  media: 'media',
  manifest: 'manifest',
  websocket: 'socket',
  webtransport: 'socket',
  directsocket: 'socket',
  wasm: 'wasm',
  'csp-violation-report': 'other',
  fedcm: 'other',
  ping: 'other',
  preflight: 'other',
  'signed-exchange': 'other',
  texttrack: 'other',
}

/** The `Sec-Fetch-Dest` header, which every current browser sends over HTTPS. */
const BY_DESTINATION: Record<string, RequestKind> = {
  empty: 'fetch',
  document: 'doc',
  embed: 'doc',
  fencedframe: 'doc',
  frame: 'doc',
  iframe: 'doc',
  object: 'doc',
  style: 'css',
  xslt: 'css',
  audioworklet: 'js',
  json: 'js',
  paintworklet: 'js',
  script: 'js',
  serviceworker: 'js',
  sharedworker: 'js',
  worker: 'js',
  font: 'font',
  image: 'img',
  audio: 'media',
  video: 'media',
  manifest: 'manifest',
  report: 'other',
  track: 'other',
  webidentity: 'other',
}

const BY_MIME: ReadonlyArray<[RegExp, RequestKind]> = [
  [/^image\//, 'img'],
  [/font/, 'font'],
  [/^(?:audio|video)\/|mpegurl|dash\+xml/, 'media'],
  [/html/, 'doc'],
  [/css/, 'css'],
  [/javascript|ecmascript/, 'js'],
  [/json|[/+]xml|grpc|protobuf|event-stream|msgpack/, 'fetch'],
]

/** The last resort: requests that failed or were blocked have no response to go by. */
const BY_EXTENSION: ReadonlyArray<[RegExp, RequestKind]> = [
  [/\.(?:avif|bmp|gif|ico|jpe?g|png|svg|webp)$/i, 'img'],
  [/\.(?:eot|otf|ttf|woff2?)$/i, 'font'],
  [/\.(?:m3u8|m4[asv]|mov|mp[34]|mpd|og[agv]|wav|webm)$/i, 'media'],
  [/\.html?$/i, 'doc'],
  [/\.css$/i, 'css'],
  [/\.[cm]?[jt]sx?$/i, 'js'],
  [/\.wasm$/i, 'wasm'],
]

const lookup = (rules: ReadonlyArray<[RegExp, RequestKind]>, text: string) =>
  rules.find(([pattern]) => pattern.test(text))?.[1]

/**
 * Trusts what the browser recorded, and otherwise infers it from the best evidence there is. Firefox
 * and Safari captures, proxies and older tools don't say what a resource was requested for.
 */
export function requestKind(e: HarEntry): RequestKind {
  const { request, response } = e
  const header = (name: string) => findHeader(request?.headers, name)?.toLowerCase()
  const mime = (
    response?.content?.mimeType ||
    findHeader(response?.headers, 'content-type') ||
    ''
  ).toLowerCase()

  // Dev tools let these two types overrule how they were requested.
  if (mime.startsWith('application/wasm')) return 'wasm'
  if (mime.startsWith('application/manifest+json')) return 'manifest'

  const recorded = BY_RESOURCE_TYPE[e._resourceType?.toLowerCase() ?? '']
  if (recorded) return recorded

  if (e._webSocketMessages || response?.status === 101 || /^wss?:/i.test(request?.url ?? '')) return 'socket'
  if (request?.method === 'OPTIONS' && header('access-control-request-method')) return 'other'
  const destination = BY_DESTINATION[header('sec-fetch-dest') ?? '']
  if (destination) return destination
  if (header('x-requested-with') === 'xmlhttprequest') return 'fetch'

  const inferred = lookup(BY_MIME, mime) ?? lookup(BY_EXTENSION, request?.url?.split(/[?#]/)[0] ?? '')
  // Pages load their resources with GET, and submitting a form leads to a document.
  return inferred ?? (/^(?:POST|PUT|PATCH|DELETE)$/i.test(request?.method ?? '') ? 'fetch' : 'other')
}
