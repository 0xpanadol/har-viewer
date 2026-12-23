import { isBinary, isForm } from './body'
import { responseText } from './decode'
import { operationText } from './graphql'
import { detectMedia } from './media'
import { decodeParts } from './query'
import type { Entry, HarNameValue } from './types'

/** A part of a request to search. The summary is what the list says about it. */
export type SearchPart = 'summary' | 'headers' | 'cookies' | 'requestBody' | 'responseBody' | 'messages'

export type SearchScope = 'url' | 'headers' | 'body' | 'all'

export const PARTS_IN_SCOPE: Record<SearchScope, readonly SearchPart[]> = {
  url: ['summary'],
  headers: ['headers', 'cookies'],
  body: ['requestBody', 'responseBody', 'messages'],
  all: ['summary', 'headers', 'cookies', 'requestBody', 'responseBody', 'messages'],
}

const joinPairs = (...lists: Array<readonly HarNameValue[] | undefined>) =>
  lists.flatMap((pairs) => (pairs ?? []).map((p) => `${p.name}: ${p.value}`)).join('\n')

/** What a text says once it is decoded comes on a line below, so "Ann Smith" finds "Ann+Smith" too. */
const withDecoded = (text: string, decoded: string) => (decoded === text ? text : `${text}\n${decoded}`)

const summaryLine = (e: Entry, url: string) =>
  [e.method, url, e.operation && operationText(e.operation), e.status, e.statusText, e.error, e.type]
    .filter((text) => text !== null && text !== '')
    .join(' ')

const TEXT_OF: Record<SearchPart, (entry: Entry) => string> = {
  summary: (e) => withDecoded(summaryLine(e, e.url), summaryLine(e, decodeParts(e.url))),
  headers: ({ raw: { request, response } }) => joinPairs(request?.headers, response?.headers),
  cookies: ({ raw: { request, response } }) => joinPairs(request?.cookies, response?.cookies),
  requestBody: ({ raw: { request } }) => {
    const { text, params = [], mimeType = '' } = request?.postData ?? {}
    const body = text || params.map((p) => `${p.name}=${p.fileName ?? p.value}`).join('\n')
    return isForm(mimeType) ? withDecoded(body, decodeParts(body)) : body
  },
  responseBody: ({ raw: { response } }) => {
    const content = response?.content
    if (content?.encoding !== 'base64') return content?.text ?? ''
    // Pictures and the like have nothing to find, and decoding them all would take a while.
    if (detectMedia(content)) return ''
    const text = responseText(content)
    return isBinary(text) ? '' : text
  },
  messages: ({ raw }) => (raw._webSocketMessages ?? []).map((message) => message.data).join('\n'),
}

const cache = new WeakMap<Entry, Partial<Record<SearchPart, string>>>()

/** The text of a part. Kept, because putting it together takes longer than searching it. */
export function searchText(entry: Entry, part: SearchPart): string {
  const known = cache.get(entry) ?? {}
  cache.set(entry, known)
  return (known[part] ??= TEXT_OF[part](entry))
}
