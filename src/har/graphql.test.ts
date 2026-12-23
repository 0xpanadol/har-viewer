import { describe, expect, it } from 'vitest'
import { graphQlBody, withGraphQlQuery } from './graphql'
import { parseJson } from './json'

describe('GraphQL bodies', () => {
  const body = parseJson(
    '{"operationName":"Me","query":"query Me {\\n  me { id }\\n}","variables":{"id":1.0}}',
  )!

  it('finds the query, the operation and the variables', () => {
    expect(graphQlBody(body)).toMatchObject({ query: 'query Me {\n  me { id }\n}', operationName: 'Me' })
    expect(graphQlBody(parseJson('{"query":5}'))).toBeNull()
    expect(graphQlBody(parseJson('[1]'))).toBeNull()
    expect(graphQlBody(undefined)).toBeNull()
  })

  it('replaces the query and nothing else', () => {
    expect(withGraphQlQuery(body, '{ "you" }')).toBe(
      '{\n  "operationName": "Me",\n  "query": "{ \\"you\\" }",\n  "variables": {\n    "id": 1.0\n  }\n}',
    )
  })
})
