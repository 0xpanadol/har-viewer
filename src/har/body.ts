import type { Language } from '@/lib/code/scan'
import { responseText } from './decode'
import { needsFormatting, type SourceRequest } from './source'
import type { Entry } from './types'

const TYPES: ReadonlyArray<[type: RegExp, language: Language]> = [
  [/json/, 'json'],
  [/html/, 'html'],
  [/xml|svg/, 'xml'],
  [/css/, 'css'],
  [/javascript|ecmascript|typescript|jsx/, 'js'],
  [/^application\/graphql\s*(?:;|$)/, 'graphql'],
]

const EXTENSIONS: ReadonlyArray<[extension: RegExp, language: Language]> = [
  [/\.(?:[cm]?[jt]s|[jt]sx)$/, 'js'],
  [/\.(?:css|scss|less)$/, 'css'],
  [/\.(?:json|map|webmanifest)$/, 'json'],
  [/\.(?:xml|svg|xsl|rss|atom)$/, 'xml'],
  [/\.html?$/, 'html'],
  [/\.(?:graphqls?|gql)$/, 'graphql'],
]

const JSON_VALUE = /^\s*(?:["[{]|(?:-?\d[\d.e+-]*|true|false|null)\s*$)/i
/** Some servers put this in front of JSON, so that other sites can't load it as a script. */
const JSON_GUARD = /^\s*(?:for|while)\s*\(|^\s*[^\w\s'<]/

const isXml = (text: string) => /^\s*<\?xml/i.test(text) && !/<html|<!doctype html/i.test(text.slice(0, 1000))
const pathOf = (url: string) => url.replace(/[?#].*/s, '').toLowerCase()

/** What a text is written in, going by its content type, how it starts and its address. */
export function detectLanguage(mimeType: string, text: string, url = ''): Language {
  const startsAsJson = /^\s*[{[]/.test(text)
  const startsAsMarkup = /^\s*<[!?a-z]/i.test(text)
  const markup = isXml(text) ? 'xml' : 'html'
  const declared = TYPES.find(([type]) => type.test(mimeType.toLowerCase()))?.[1]

  // Plenty of servers leave the content type as it is, whatever they send: data as if it were a page,
  // and an error page or message in place of data.
  if (declared === 'json' && text) {
    if (startsAsMarkup) return markup
    return JSON_VALUE.test(text) || JSON_GUARD.test(text) ? 'json' : 'text'
  }
  if (declared === 'html') return startsAsJson ? 'json' : markup
  if (declared) return declared
  const named = EXTENSIONS.find(([extension]) => extension.test(pathOf(url)))?.[1]
  if (named) return named
  if (startsAsJson) return 'json'
  return startsAsMarkup ? markup : 'text'
}

export const responseMime = (e: Entry) => e.raw.response?.content?.mimeType ?? ''
export const requestMime = (e: Entry) => e.raw.request?.postData?.mimeType ?? ''

/** Whether text is a picture as well. */
export const isSvg = (mimeType: string, text: string) =>
  /svg/i.test(mimeType) || /^\s*(?:<(?:\?xml|!--|!doctype svg)[^>]*>\s*)*<svg[\s>]/i.test(text)

/** What the parts of a form are separated by, or undefined when it doesn't have any. */
export function formBoundary(mimeType: string): string | undefined {
  const match = /^\s*multipart\/.*?;\s*boundary=(?:"([^"]+)"|([^\s;]+))/i.exec(mimeType)
  return match?.[1] ?? match?.[2]
}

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
    const boundary = formBoundary(mimeType)
    return boundary ? text.replaceAll(boundary, 'boundary') : text
  }
  if (params?.length) return params.map((p) => `${p.name}=${p.fileName ?? p.value}`).join('\n')
  return (request?.bodySize ?? 0) > 0 ? undefined : ''
}

export const isForm = (mimeType: string) => /x-www-form-urlencoded/i.test(mimeType)

/** A body, and what is known about it. */
export interface Body {
  text: string
  mimeType: string
  url?: string
}

/**
 * How to lay out two bodies so that they can be compared line by line: JSON spread out, form fields
 * decoded and one per line, and code spread out if either of them is minified.
 */
export function comparableSources(
  bodies: readonly [Body, Body],
  { sorted = false } = {},
): [SourceRequest, SourceRequest] {
  const sides = bodies.map(({ text, mimeType, url }) => {
    const language = detectLanguage(mimeType, text, url)
    if (!isForm(mimeType) || language !== 'text') return { text, language }
    const fields = Array.from(new URLSearchParams(text), ([name, value]) => `${name}=${value}`)
    return { text: fields.join('\n'), language }
  })
  const [a, b] = sides.map((side): SourceRequest => {
    const isSpread = sides.some((s) => s.language === side.language && needsFormatting(s.text, s.language))
    return { ...side, layout: !isSpread ? 'original' : sorted ? 'sorted' : 'comparable' }
  })
  return [a!, b!]
}
