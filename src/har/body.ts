import { responseText } from './decode'
import { formatJsonForReading, parseJson, sortKeys } from './json'
import type { Entry } from './types'

export type Language = 'json' | 'html' | 'xml' | 'css' | 'js' | 'text'

export function detectLanguage(mimeType: string, text: string): Language {
  const mime = mimeType.toLowerCase()
  const head = text.trimStart().slice(0, 1)
  const startsAsJson = head === '{' || head === '['
  if (mime.includes('json')) return 'json'
  // Plenty of servers leave the content type at text/html, whatever they send.
  if (mime.includes('html')) return startsAsJson ? 'json' : 'html'
  if (mime.includes('xml') || mime.includes('svg')) return 'xml'
  if (mime.includes('css')) return 'css'
  if (mime.includes('javascript') || mime.includes('ecmascript')) return 'js'
  if (startsAsJson) return 'json'
  if (head === '<') return 'html'
  return 'text'
}

export const responseMime = (e: Entry) => e.raw.response?.content?.mimeType ?? ''
export const requestMime = (e: Entry) => e.raw.request?.postData?.mimeType ?? ''

/** Pictures to look at. An SVG is as much text as it is a picture, and more useful to compare as such. */
export const isPicture = (mimeType: string) => /^image\/(?!svg)/i.test(mimeType)

/** Whether text is really something else, such as a font, that was decoded as if it were text. */
export function isBinary(text: string): boolean {
  const head = text.slice(0, 8000)
  const undecodable = head.match(/\uFFFD/g)?.length ?? 0
  return head.includes('\0') || undecodable > head.length / 20
}

/** Whether no response body was sent, as opposed to one that the capture leaves out. */
export function isEmptyResponse({ method, status, raw: { response } }: Entry): boolean {
  if (method === 'HEAD' || status === 204 || status === 304) return true
  return response?.content?.size === 0 && !(response.bodySize > 0)
}

/** What was sent as the response body: '' for nothing, undefined when the capture leaves it out. */
export function responseBodyText(e: Entry): string | undefined {
  return responseText(e.raw.response?.content) || (isEmptyResponse(e) ? '' : undefined)
}

/** What was sent as the request body: '' for nothing, undefined when the capture leaves it out. */
export function requestBodyText({ raw: { request } }: Entry): string | undefined {
  const { text, params, mimeType = '' } = request?.postData ?? {}
  if (text) {
    // The boundary between the parts of a form is random and says nothing about its content.
    const boundary = /multipart\/.*boundary="?([^\s;"]+)/i.exec(mimeType)?.[1]
    return boundary ? text.replaceAll(boundary, 'boundary') : text
  }
  if (params?.length) return params.map((p) => `${p.name}=${p.fileName ?? p.value}`).join('\n')
  return (request?.bodySize ?? 0) > 0 ? undefined : ''
}

export const isForm = (mimeType: string) => /x-www-form-urlencoded/i.test(mimeType)

interface LayoutOptions {
  mimeType: string
  /** Puts the keys of JSON objects in alphabetical order. */
  sorted?: boolean
}

/** A body as lines to read and compare: JSON spread out, form fields decoded and one per line. */
export function bodyLines(text: string, { mimeType, sorted = false }: LayoutOptions): string[] {
  if (!text) return []
  let readable = text
  if (detectLanguage(mimeType, text) === 'json') {
    const node = parseJson(text)
    if (node) readable = formatJsonForReading(sorted ? sortKeys(node) : node)
  } else if (isForm(mimeType)) {
    readable = Array.from(new URLSearchParams(text), ([name, value]) => `${name}=${value}`).join('\n')
  }
  return readable.split(/\r\n|\r|\n/)
}
