import { detectLanguage, isForm } from './body'
import { findHeader, isDerivedHeader, isSetByBrowser } from './headers'
import { formatJson, parseJson } from './json'
import { fieldsOf, formatQuery, isBlank, parseQuery, queryOf, type Field } from './query'
import type { HarCookie, HarNameValue, HarRequest } from './types'

/** A request being edited. */
export interface RequestDraft {
  method: string
  url: string
  /** The query as last edited by field, for the parameters that are left out. See `fieldsOf`. */
  query: readonly Field[]
  headers: readonly Field[]
  /** Captured headers that a page can't send, kept apart because they rarely matter. */
  browserHeaders: readonly Field[]
  body: string
  /** The body as last edited by field, when it is a form. */
  form: readonly Field[]
}

/** Methods that only read, by definition. Sending anything else a second time can change data. */
export const isReadOnly = (method: string) => /^(?:GET|HEAD|OPTIONS)$/i.test(method)

const asField = ({ name, value }: HarNameValue): Field => ({ name, value, enabled: true })

function capturedBody({ postData }: HarRequest): string {
  if (postData?.text) return postData.text
  return isForm(postData?.mimeType ?? '') ? formatQuery((postData?.params ?? []).map(asField)) : ''
}

/** JSON spread over lines, everything else as it is. */
export function layOut(text: string, mimeType: string): string {
  const json = detectLanguage(mimeType, text) === 'json' ? parseJson(text) : undefined
  return json ? formatJson(json) : text
}

/** What there is to edit about a captured request. A malformed capture can lack all of it. */
export function toDraft(request: HarRequest | undefined): RequestDraft {
  const { method = 'GET', url = '', headers = [], cookies = [], postData } = request ?? {}
  const all = headers.filter((h) => !isDerivedHeader(h, url)).map(asField)
  if (cookies.length && findHeader(headers, 'cookie') === undefined) {
    const value = cookies.map((c) => `${c.name}=${c.value}`).join('; ')
    all.push(asField({ name: 'Cookie', value }))
  }
  if (postData?.mimeType && findHeader(headers, 'content-type') === undefined) {
    all.push(asField({ name: 'Content-Type', value: postData.mimeType }))
  }
  return {
    method: method || 'GET',
    url,
    query: parseQuery(queryOf(url)),
    headers: all.filter((h) => !isSetByBrowser(h.name)),
    browserHeaders: all.filter((h) => isSetByBrowser(h.name)),
    body: request ? layOut(capturedBody(request), postData?.mimeType ?? '') : '',
    form: [],
  }
}

export const queryFields = (draft: RequestDraft) => fieldsOf(queryOf(draft.url), draft.query)
export const formFields = (draft: RequestDraft) => fieldsOf(draft.body, draft.form)

const sentHeaders = ({ headers, browserHeaders }: RequestDraft): HarNameValue[] =>
  [...browserHeaders, ...headers]
    .filter((field) => field.enabled && !isBlank(field))
    .map(({ name, value }) => ({ name: name.trim(), value }))

export const contentType = (draft: RequestDraft) => findHeader(sentHeaders(draft), 'content-type') ?? ''

/** Changes the content type where it is, or adds it. An empty one is no content type. */
export function withContentType(draft: RequestDraft, value: string): RequestDraft {
  const others = draft.headers.filter((h) => h.name.trim().toLowerCase() !== 'content-type')
  if (!value) return { ...draft, headers: others }
  const at = draft.headers.findIndex((h) => h.name.trim().toLowerCase() === 'content-type')
  const name = draft.headers[at]?.name ?? 'Content-Type'
  return { ...draft, headers: others.toSpliced(at < 0 ? others.length : at, 0, asField({ name, value })) }
}

/** Whether a draft would send anything else than the one it is compared with. */
export function isEdited(draft: RequestDraft, original: RequestDraft): boolean {
  const lines = (d: RequestDraft) => sentHeaders(d).map((h) => `${h.name}: ${h.value}`)
  return (
    draft.method !== original.method ||
    draft.url !== original.url ||
    draft.body !== original.body ||
    lines(draft).join('\n') !== lines(original).join('\n')
  )
}

function cookiesOf(headers: readonly HarNameValue[]): HarCookie[] {
  return (findHeader(headers, 'cookie') ?? '').split(/;\s*/).flatMap((pair) => {
    const [name, ...value] = pair.split('=')
    return name ? [{ name, value: value.join('=') }] : []
  })
}

/** The request a draft stands for. A body that wasn't touched is sent as captured, not as laid out. */
export function toRequest(draft: RequestDraft, captured: HarRequest | undefined): HarRequest {
  const headers = sentHeaders(draft)
  const untouched = captured && draft.body === toDraft(captured).body
  const text = untouched ? capturedBody(captured) : draft.body
  return {
    method: draft.method,
    url: draft.url.trim(),
    httpVersion: captured?.httpVersion ?? '',
    headers,
    queryString: parseQuery(queryOf(draft.url.trim())).map(({ name, value }) => ({ name, value })),
    cookies: cookiesOf(headers),
    headersSize: -1,
    bodySize: new Blob([text]).size,
    ...(text && { postData: { mimeType: contentType(draft), text } }),
  }
}
