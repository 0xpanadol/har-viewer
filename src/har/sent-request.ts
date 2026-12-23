import { findHeader, isDerivedHeader, isNamed } from './headers'
import { boundaryIn, formBoundary, isMultipart, writeParts } from './multipart'
import { formatQuery } from './query'
import type { HarNameValue, HarRequest } from './types'

/** A request as the server got it, however the capture writes it down. */
export interface SentRequest {
  method: string
  url: string
  /** Without those that whatever sends it writes itself, such as Content-Length. */
  headers: HarNameValue[]
  /** Empty when there was none, or when the capture leaves it out. */
  body: string
}

/** For the forms whose own one isn't known. */
const BOUNDARY = '----FormBoundary'

/**
 * What a request had as its body and content type. Some tools write down only the fields of a form,
 * or leave out what its parts are separated by.
 */
export function sentBody(request: HarRequest | undefined): { text: string; mimeType: string } {
  const { text = '', params = [], mimeType: recorded = '' } = request?.postData ?? {}
  const declared = findHeader(request?.headers, 'content-type') || recorded
  const found = formBoundary(declared) ?? formBoundary(recorded) ?? boundaryIn(text)

  if (isMultipart(declared) || (!declared && found)) {
    const boundary = found ?? BOUNDARY
    const type = declared || 'multipart/form-data'
    return {
      text: text || (params.length ? writeParts(params, boundary) : ''),
      mimeType: formBoundary(type) || !(text || params.length) ? type : `${type}; boundary=${boundary}`,
    }
  }
  if (text || !params.length) return { text, mimeType: declared }
  return {
    text: formatQuery(params.map(({ name, value }) => ({ name, value, enabled: true }))),
    mimeType: declared || 'application/x-www-form-urlencoded',
  }
}

/** Sets a header where it is, or adds it to the others. */
function withHeader(headers: HarNameValue[], name: string, value: string): HarNameValue[] {
  const at = headers.findIndex(isNamed(name))
  if (at < 0) return [...headers, { name, value }]
  const others = headers.filter((h) => !isNamed(name)(h))
  return others.toSpliced(at, 0, { name: headers[at]!.name, value })
}

/** What to send to repeat a request. A malformed capture can lack all of it. */
export function sentRequest(request: HarRequest | undefined): SentRequest {
  const { method, url = '', headers: captured = [], cookies = [] } = request ?? {}
  const { text, mimeType } = sentBody(request)
  let headers = captured.filter((h) => !isDerivedHeader(h, url))

  // HTTP/2 may split them over several headers.
  const inHeaders = headers.filter(isNamed('cookie')).map((h) => h.value)
  const cookie = inHeaders.length ? inHeaders : cookies.map((c) => `${c.name}=${c.value}`)
  if (cookie.length) headers = withHeader(headers, 'Cookie', cookie.join('; '))
  if (mimeType) headers = withHeader(headers, 'Content-Type', mimeType)
  return { method: method || 'GET', url, headers, body: text }
}
