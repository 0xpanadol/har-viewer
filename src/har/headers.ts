import type { HarNameValue } from './types'

/** The first header with this name, whatever its case. */
export function findHeader(headers: readonly HarNameValue[] | undefined, name: string): string | undefined {
  const lower = name.toLowerCase()
  return headers?.find((h) => h.name.toLowerCase() === lower)?.value
}

/** Whether a header follows from the rest of the request, so that whatever sends it writes its own. */
export function isDerivedHeader({ name, value }: HarNameValue, url: string): boolean {
  const lower = name.toLowerCase()
  if (lower === 'host') return URL.canParse(url) && new URL(url).host === value.toLowerCase()
  return lower.startsWith(':') || lower === 'content-length' || lower === 'connection'
}

/** https://fetch.spec.whatwg.org/#forbidden-request-header, and User-Agent, which Chrome ignores. */
const SET_BY_BROWSER = new Set([
  'accept-charset',
  'accept-encoding',
  'access-control-request-headers',
  'access-control-request-method',
  'connection',
  'content-length',
  'cookie',
  'cookie2',
  'date',
  'dnt',
  'expect',
  'host',
  'keep-alive',
  'origin',
  'referer',
  'set-cookie',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'user-agent',
  'via',
])

/** Whether browsers write a header themselves and don't let a page change it. */
export function isSetByBrowser(name: string): boolean {
  const lower = name.toLowerCase()
  return SET_BY_BROWSER.has(lower) || /^(?:proxy|sec)-/.test(lower)
}

/** What makes a header impossible to send, or null. */
export function headerError({ name, value }: HarNameValue): string | null {
  if (!/^[!#$%&'*+\-.^`|~\w]+$/.test(name)) {
    return name
      ? 'A header name can only have letters, digits and a few signs such as “-” and “_”.'
      : 'This header needs a name.'
  }
  // eslint-disable-next-line no-control-regex -- control characters are what this looks for
  if (/[\0\r\n]|[^\0-\xff]/.test(value))
    return 'A header value can’t have line breaks, emoji or letters beyond Latin-1.'
  return null
}
