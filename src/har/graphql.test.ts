import { describe, expect, it } from 'vitest'
import {
  graphQlError,
  graphQlOperation,
  graphQlRequests,
  operationText,
  queryIn,
  withQueryIn,
} from './graphql'
import { formatJson, parseJson } from './json'
import { harEntry } from './test-utils'
import type { HarEntry, HarPostData } from './types'

const URL = 'https://a.com/graphql'

function sent({ url = URL, ...postData }: Partial<HarPostData> & { url?: string }): HarEntry {
  const entry = harEntry({ url })
  const hasBody = postData.text !== undefined || postData.params !== undefined
  return hasBody
    ? { ...entry, request: { ...entry.request, postData: { mimeType: 'application/json', ...postData } } }
    : entry
}

const inJson = (body: unknown) => sent({ text: JSON.stringify(body) })
const inAddress = (params: Record<string, string>) => sent({ url: `${URL}?${new URLSearchParams(params)}` })

function nameOf(entry: HarEntry): string | null {
  const operation = graphQlOperation(entry)
  return operation && operationText(operation)
}

describe('graphQlOperation', () => {
  it.each([
    ['query Me { me { id } }', 'query Me'],
    ['# Hi\nmutation Add($a: In = {b: [1]}) @live { add(a: $a) }', 'mutation Add'],
    ['subscription OnAdd{a}', 'subscription OnAdd'],
    ['fragment F on T { a { b } } query Q { ...F }', 'query Q'],
    ['{ me { id } }', 'query { me }'],
    ['query ($a: Int) { x: user(id: $a) { id } posts @live ...F }', 'query { user, posts, ...F }'],
    ['mutation @live { a b c d }', 'mutation { a, b, c, … }'],
    ['{ ... on User { id } }', 'query { ...User }'],
  ])('names %j', (query, name) => {
    expect(nameOf(inJson({ query }))).toBe(name)
  })

  it.each([
    'shoes',
    'query builder',
    '{app="web"} |= "error"',
    '{app="web"}',
    '{"status": 1}',
    'up{job="api"}',
    'SELECT { a }',
    '{}',
    '',
  ])('takes %j for something else', (query) => {
    expect(nameOf(inJson({ query }))).toBeNull()
    expect(nameOf(inAddress({ query }))).toBeNull()
  })

  it('goes by the name that was sent when there are several operations', () => {
    const query = 'query A { a } mutation B { b }'
    expect(nameOf(inJson({ query, operationName: 'B' }))).toBe('mutation B')
    expect(nameOf(inJson({ query, operationName: 'C' }))).toBe('query A')
    expect(nameOf(inJson({ query, operationName: null }))).toBe('query A')
  })

  it('has all the operations of a batch', () => {
    const [a, b] = [{ query: 'query A { a }' }, { query: 'query B { b }' }]
    expect(nameOf(inJson([a, b, a]))).toBe('query A, B')
    expect(nameOf(inJson([a, { query: 'mutation C { c }' }]))).toBe('A, C')
    expect(nameOf(inJson([{ event: 'query' }]))).toBeNull()
  })

  it('isn’t confused by a body that is not JSON, or by a malformed capture', () => {
    expect(nameOf(sent({ text: '{"query":"{ a }"' }))).toBeNull()
    expect(nameOf(sent({ text: '"query"' }))).toBeNull()
    expect(nameOf({} as HarEntry)).toBeNull()
  })
})

describe('graphQlRequests', () => {
  const request = (entry: HarEntry) => {
    const [first] = graphQlRequests(entry)
    const { variables, ...rest } = first!
    return { ...rest, variables: variables && formatJson(variables, 0) }
  }

  it('reads JSON, keeping numbers as they were sent', () => {
    const text = '{"query":"query A { a }","variables":{"id":1.0}}'
    expect(request(sent({ text }))).toEqual({
      type: 'query',
      name: 'A',
      query: 'query A { a }',
      id: '',
      variables: '{"id":1.0}',
    })
  })

  it('reads the address', () => {
    expect(request(inAddress({ query: '{ a }', variables: '{"id":1}' }))).toMatchObject({
      name: '{ a }',
      variables: '{"id":1}',
    })
  })

  it('reads a body that is nothing but the query', () => {
    const entry = sent({ mimeType: 'application/graphql; charset=utf-8', text: '{ a }' })
    expect(request(entry)).toMatchObject({ query: '{ a }', variables: undefined })
  })

  it('reads forms', () => {
    const form = {
      fb_api_req_friendly_name: 'FeedQuery',
      variables: '{"count":3}',
      doc_id: '123',
    }
    const mimeType = 'application/x-www-form-urlencoded'
    const expected = { type: 'query', name: 'FeedQuery', query: '', id: '123', variables: '{"count":3}' }
    expect(request(sent({ mimeType, text: String(new URLSearchParams(form)) }))).toEqual(expected)
    const params = Object.entries(form).map(([name, value]) => ({ name, value }))
    expect(request(sent({ mimeType, params }))).toEqual(expected)
  })

  it('reads forms with files', () => {
    const operations = '{"query":"mutation Up($f: Upload!) { up(f: $f) }","variables":{"f":null}}'
    const mimeType = 'multipart/form-data; boundary=x'
    const text = `--x\r\nContent-Disposition: form-data; name="operations"\r\n\r\n${operations}\r\n--x--\r\n`
    expect(request(sent({ mimeType, text }))).toMatchObject({ type: 'mutation', name: 'Up' })
    const params = [{ name: 'operations', value: operations }]
    expect(request(sent({ mimeType, params }))).toMatchObject({ type: 'mutation', name: 'Up' })
  })

  it('knows queries that the server has stored', () => {
    const extensions = { persistedQuery: { version: 1, sha256Hash: 'abc' } }
    const stored = { operationName: 'Home', variables: {}, extensions }
    const expected = { type: '', name: 'Home', query: '', id: 'abc', variables: '{}' }
    expect(request(inJson(stored))).toEqual(expected)
    const params = { operationName: 'Home', variables: '{}', extensions: JSON.stringify(extensions) }
    expect(request(inAddress(params))).toEqual(expected)
    expect(graphQlRequests(inJson({ operationName: 'Home' }))).toEqual([])
  })

  it('knows those that have their name in the path', () => {
    const url =
      'https://x.com/i/api/graphql/V7H0Ap3_Hh2FyS75OCDO3Q/HomeTimeline?variables=%7B%22count%22%3A20%7D'
    expect(request(sent({ url }))).toMatchObject({
      name: 'HomeTimeline',
      id: 'V7H0Ap3_Hh2FyS75OCDO3Q',
      variables: '{"count":20}',
    })
  })
})

describe('graphQlError', () => {
  const answer = (body: unknown) => {
    const entry = harEntry()
    const content = { ...entry.response.content, text: JSON.stringify(body) }
    return graphQlError({ ...entry, response: { ...entry.response, content } })
  }

  it('has the first message and says how many more there are', () => {
    expect(answer({ data: null, errors: [{ message: ' Not found ' }] })).toBe('Not found')
    expect(answer({ errors: [{}, { message: 'A' }, { message: 'B' }] })).toBe('A (and 2 more)')
    expect(answer([{ data: {} }, { errors: [{ message: 'A' }] }])).toBe('A')
    expect(answer({ errors: [{ code: 1 }] })).toBe('Unknown error')
  })

  it('is empty when nothing went wrong', () => {
    expect(answer({ data: { a: 1 } })).toBe('')
    expect(answer({ data: {}, errors: [] })).toBe('')
    expect(answer({ data: { errors: [{ message: 'A' }] } })).toBe('')
    expect(graphQlError({} as HarEntry)).toBe('')
  })
})

describe('the query in a body', () => {
  const body = parseJson('{"operationName":"Me","query":"query Me {\\n  me\\n}","variables":{"id":1.0}}')!

  it('can be read', () => {
    expect(queryIn(body)).toBe('query Me {\n  me\n}')
    expect(queryIn(parseJson('{"query":""}'))).toBe('')
    expect(queryIn(parseJson('{"query":5}'))).toBeNull()
    expect(queryIn(parseJson('[1]'))).toBeNull()
    expect(queryIn(undefined)).toBeNull()
  })

  it('can be replaced without changing anything else', () => {
    expect(withQueryIn(body, '{ "you" }')).toBe(
      '{\n  "operationName": "Me",\n  "query": "{ \\"you\\" }",\n  "variables": {\n    "id": 1.0\n  }\n}',
    )
  })
})
