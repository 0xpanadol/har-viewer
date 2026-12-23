import { describe, expect, it } from 'vitest'
import {
  contentType,
  formFields,
  isEdited,
  isReadOnly,
  queryFields,
  toDraft,
  toRequest,
  withContentType,
  type RequestDraft,
} from './draft'
import { harEntry } from './test-utils'
import type { HarRequest } from './types'

const names = (headers: ReadonlyArray<{ name: string }>) => headers.map((h) => h.name)

function captured(overrides: Partial<HarRequest> = {}): HarRequest {
  return {
    ...harEntry({ method: 'POST', url: 'https://api.test/items?page=1&q=a+b' }).request,
    headers: [
      { name: ':method', value: 'POST' },
      { name: 'Host', value: 'api.test' },
      { name: 'content-length', value: '15' },
      { name: 'content-type', value: 'application/json; charset=utf-8' },
      { name: 'Cookie', value: 'sid=1; theme=dark=ish' },
      { name: 'sec-fetch-mode', value: 'cors' },
      { name: 'X-Trace', value: 'abc' },
    ],
    postData: { mimeType: 'application/json; charset=utf-8', text: '{"id":12345678901234567890}' },
    ...overrides,
  }
}

describe('drafts', () => {
  it('offers what can be edited, with what follows from the rest left out', () => {
    const draft = toDraft(captured())
    expect(names(draft.headers)).toEqual(['content-type', 'X-Trace'])
    expect(names(draft.browserHeaders)).toEqual(['Cookie', 'sec-fetch-mode'])
    expect(queryFields(draft).map((f) => f.value)).toEqual(['1', 'a b'])
    expect(draft.body).toBe('{\n  "id": 12345678901234567890\n}')
  })

  it('keeps a Host header that differs from the address', () => {
    const headers = [{ name: 'Host', value: 'other.test' }]
    expect(names(toDraft(captured({ headers })).browserHeaders)).toEqual(['Host'])
  })

  it('adds the headers that some tools only record elsewhere', () => {
    const draft = toDraft(captured({ headers: [], cookies: [{ name: 'a', value: '1' }] }))
    expect(draft.browserHeaders).toMatchObject([{ name: 'Cookie', value: 'a=1' }])
    expect(draft.headers).toMatchObject([{ name: 'Content-Type', value: 'application/json; charset=utf-8' }])
  })

  it('copes with a capture that has no request', () => {
    expect(toDraft(undefined)).toMatchObject({ method: 'GET', url: '', headers: [], body: '' })
  })

  it('sends an untouched body as captured, not as laid out', () => {
    const request = captured()
    const draft = toDraft(request)
    expect(toRequest(draft, request).postData?.text).toBe('{"id":12345678901234567890}')
    const edited = { ...draft, body: '{ "id": 1 }' }
    expect(toRequest(edited, request)).toMatchObject({ bodySize: 11, postData: { text: '{ "id": 1 }' } })
    expect(toRequest({ ...draft, body: '' }, request)).not.toHaveProperty('postData')
  })

  it('builds a complete request from the fields that are switched on', () => {
    const request = captured()
    const draft = toDraft(request)
    const edited: RequestDraft = {
      ...draft,
      method: 'PUT',
      url: ' https://api.test/items/7?x=%20 ',
      headers: [
        ...draft.headers.map((h) => ({ ...h, enabled: h.name !== 'X-Trace' })),
        { name: ' X-New ', value: 'yes', enabled: true },
        { name: '', value: '', enabled: true },
      ],
    }
    expect(toRequest(edited, request)).toMatchObject({
      method: 'PUT',
      url: 'https://api.test/items/7?x=%20',
      queryString: [{ name: 'x', value: ' ' }],
      cookies: [
        { name: 'sid', value: '1' },
        { name: 'theme', value: 'dark=ish' },
      ],
      postData: { mimeType: 'application/json; charset=utf-8' },
    })
    expect(names(toRequest(edited, request).headers)).toEqual([
      'Cookie',
      'sec-fetch-mode',
      'content-type',
      'X-New',
    ])
  })

  it('reads a form from its parameters when the capture has no text', () => {
    const params = [{ name: 'full name', value: 'A&B' }]
    const request = captured({
      headers: [],
      postData: { mimeType: 'application/x-www-form-urlencoded', params },
    })
    const draft = toDraft(request)
    expect(draft.body).toBe('full%20name=A%26B')
    expect(formFields(draft)).toMatchObject([{ name: 'full name', value: 'A&B' }])
  })

  it('knows whether anything would be sent differently', () => {
    const original = toDraft(captured())
    const off = { name: 'X-Off', value: '1', enabled: false }
    expect(isEdited(original, original)).toBe(false)
    expect(isEdited({ ...original, headers: [...original.headers, off] }, original)).toBe(false)
    expect(isEdited({ ...original, headers: original.headers.slice(1) }, original)).toBe(true)
    expect(isEdited({ ...original, url: `${original.url}&x=1` }, original)).toBe(true)
    expect(isEdited({ ...original, body: '' }, original)).toBe(true)
  })

  it('changes the content type in place, adds it or removes it', () => {
    const draft = toDraft(captured())
    const form = withContentType(draft, 'application/x-www-form-urlencoded')
    expect(names(form.headers)).toEqual(['content-type', 'X-Trace'])
    expect(contentType(form)).toBe('application/x-www-form-urlencoded')
    const none = withContentType(form, '')
    expect(names(none.headers)).toEqual(['X-Trace'])
    expect(names(withContentType(none, 'text/plain').headers)).toEqual(['X-Trace', 'Content-Type'])
  })

  it.each([
    ['GET', true],
    ['head', true],
    ['OPTIONS', true],
    ['POST', false],
    ['delete', false],
    ['QUERY', false],
  ])('knows whether %s only reads', (method, readOnly) => {
    expect(isReadOnly(method)).toBe(readOnly)
  })
})
