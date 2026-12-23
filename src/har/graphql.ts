import { formatJson, type JsonNode } from './json'

export interface GraphQlBody {
  query: string
  operationName: string | undefined
  variables: JsonNode | undefined
}

/** The parts of a GraphQL request, or null when the body is some other JSON. */
export function graphQlBody(body: JsonNode | undefined): GraphQlBody | null {
  if (body?.type !== 'object') return null
  const member = (key: string) => body.members.findLast((m) => m.key === key)?.value
  const text = (node: JsonNode | undefined) =>
    node?.type === 'string' ? (JSON.parse(node.source) as string) : undefined
  const query = text(member('query'))
  if (query === undefined) return null
  return { query, operationName: text(member('operationName')), variables: member('variables') }
}

/** The body with another query and everything else as it was. */
export function withGraphQlQuery(body: JsonNode, query: string): string {
  if (body.type !== 'object') return formatJson(body)
  const members = body.members.map((member) =>
    member.key === 'query'
      ? { ...member, value: { type: 'string', source: JSON.stringify(query) } as const }
      : member,
  )
  return formatJson({ type: 'object', members })
}
