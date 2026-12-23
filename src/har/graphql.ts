import { readGraphQl } from '@/lib/code/graphql-lexer'
import { isForm } from './body'
import { responseText } from './decode'
import { formatJson, parseJson, type JsonNode } from './json'
import { isMultipart } from './multipart'
import type { HarEntry, HarPostData } from './types'

export type OperationType = 'query' | 'mutation' | 'subscription'

export interface Operation {
  /** Empty when only the name was sent, or when a batch has several types. */
  type: OperationType | ''
  /** What a query without a name asks for takes the place of one: "{ me, posts }". */
  name: string
}

/** One operation as it was sent. */
export interface GraphQlRequest extends Operation {
  /** Empty when the server has the query, and only what it is stored as was sent. */
  query: string
  /** What the server has the query stored as. */
  id: string
  variables: JsonNode | undefined
}

/** "mutation AddToCart" */
export const operationText = ({ type, name }: Operation): string => (type ? `${type} ${name}` : name)

const TYPES: readonly string[] = ['query', 'mutation', 'subscription'] satisfies OperationType[]
/** Which root fields a name is made of, at most. */
const SHOWN_FIELDS = 3

function fieldsName(fields: readonly string[]): string {
  const more = fields.length > SHOWN_FIELDS ? ', …' : ''
  return `{ ${fields.slice(0, SHOWN_FIELDS).join(', ')}${more} }`
}

/**
 * The operations in a document. Stops at the first thing that GraphQL can't have in that place,
 * because plenty of other languages are sent as a `query`, too: `{app="web"}` is one for logs.
 */
function* operationsIn(document: string): Generator<Operation, void> {
  let depth = 0
  let head: string[] = []
  let fields: string[] = []
  let inBody = false
  let before = ''

  for (const { kind, text } of readGraphQl(document)) {
    if (kind === 'comment') continue
    if (!depth && !head.length && text !== '{' && text !== 'fragment' && !TYPES.includes(text)) return
    const [type, name] = head
    if (text === '(' || text === '[' || text === '{') {
      if (!depth && text === '{') {
        inBody = true
        if (name && type !== 'fragment') yield { type: type as OperationType, name }
      }
      depth++
    } else if (text === ')' || text === ']' || text === '}') {
      depth--
      if (!depth && inBody) {
        if (!name && fields.length)
          yield { type: (type ?? 'query') as OperationType, name: fieldsName(fields) }
        head = []
        fields = []
        inBody = false
      }
    } else if (!depth) {
      // Directives come after the name, if there is one.
      if (head.length < 2) head.push(kind === 'name' ? text : '')
    } else if (depth === 1 && inBody) {
      const isSpread = before === '...'
      // The type that comes next says more.
      if (isSpread && text === 'on') continue
      if (kind === 'name') fields.push(isSpread ? `...${text}` : text)
      // What came before was another name for the field that comes next.
      else if (text === ':') fields.pop()
      else if (text !== '...' && kind !== 'directive') return
    }
    before = text
  }
}

/** The operation of that name, or else the first one. Null when the text isn't GraphQL. */
function operationIn(document: string, name: string): Operation | null {
  let first: Operation | null = null
  for (const operation of operationsIn(document)) {
    if (!name || operation.name === name) return operation
    first ??= operation
  }
  return first
}

/** What was sent under a name: in JSON, in the address or in a form. */
type Fields = (name: string) => JsonNode | undefined

const memberOf = (node: JsonNode | undefined, key: string): JsonNode | undefined =>
  node?.type === 'object' ? node.members.findLast((member) => member.key === key)?.value : undefined

const textOf = (node: JsonNode | undefined): string =>
  node?.type === 'string' ? (JSON.parse(node.source) as string) : ''

/** Forms and addresses have JSON inside text. */
const formFields =
  (params: URLSearchParams): Fields =>
  (name) => {
    const value = params.get(name)
    if (value === null) return undefined
    const isJson = name === 'variables' || name === 'extensions'
    return isJson ? parseJson(value) : { type: 'string', source: JSON.stringify(value) }
  }

const firstText = (fields: Fields, names: readonly string[]) =>
  names.map((name) => textOf(fields(name))).find(Boolean) ?? ''

const NAME_FIELDS = ['operationName', 'fb_api_req_friendly_name']
const ID_FIELDS = ['documentId', 'doc_id', 'queryId', 'id']

/** X has the name and what the query is stored as in the path: /graphql/V7H0Ap3_Hh2FyS75OCDO3Q/HomeTimeline */
const NAMED_PATH = /\/graphql\/([\w-]{16,})\/(\w+)\/?(?:[?#]|$)/i

/** Relay makes sure that names end like this. */
const typeInName = (name: string) =>
  (/(?:Query|Mutation|Subscription)$/.exec(name)?.[0].toLowerCase() ?? '') as Operation['type']

function readRequest(fields: Fields, url: string): GraphQlRequest | null {
  const query = textOf(fields('query'))
  const variables = fields('variables')
  const name = firstText(fields, NAME_FIELDS)
  if (query) {
    const operation = operationIn(query, name)
    return operation && { ...operation, query, id: '', variables }
  }
  const [, pathId = '', pathName = ''] = NAMED_PATH.exec(url) ?? []
  const hash = textOf(memberOf(memberOf(fields('extensions'), 'persistedQuery'), 'sha256Hash'))
  const id = hash || firstText(fields, ID_FIELDS) || pathId
  const known = name || pathName
  if (!known || !(variables || id)) return null
  return { type: typeInName(known), name: known, query, id, variables }
}

function requestsInJson(text: string, url: string): GraphQlRequest[] {
  const body = parseJson(text)
  const nodes = body?.type === 'array' ? body.items : [body]
  return nodes.flatMap((node) => readRequest((name) => memberOf(node, name), url) ?? [])
}

/** The text of one field of a form that has parts, which is how files are sent along with a query. */
function partOf({ text = '', params }: HarPostData, name: string): string {
  const part = new RegExp(`name="${name}"[^]*?\\r?\\n\\r?\\n([^]*?)\\r?\\n--`).exec(text)
  return part?.[1] ?? params?.find((param) => param.name === name)?.value ?? ''
}

/** Reading a body takes time, so it has to have one of these in it. */
const CLUE = /query|operationName|variables/

function requestsInBody(postData: HarPostData, url: string): GraphQlRequest[] {
  const { text = '', mimeType = '', params = [] } = postData
  if (isMultipart(mimeType)) return requestsInJson(partOf(postData, 'operations'), url)
  if (isForm(mimeType)) {
    const form = text ? new URLSearchParams(text) : new URLSearchParams(params.map((p) => [p.name, p.value]))
    const request = readRequest(formFields(form), url)
    return request ? [request] : []
  }
  if (/^application\/graphql\s*(?:;|$)/i.test(mimeType)) {
    const operation = operationIn(text, '')
    return operation ? [{ ...operation, query: text, id: '', variables: undefined }] : []
  }
  return /^\s*[[{]/.test(text) && CLUE.test(text) ? requestsInJson(text, url) : []
}

/** What a request asks a GraphQL server for. A batch has several operations, and most requests none. */
export function graphQlRequests({ request }: HarEntry): GraphQlRequest[] {
  const { url = '', postData } = request ?? {}
  const sent = postData ? requestsInBody(postData, url) : []
  if (sent.length || !CLUE.test(url)) return sent
  const start = url.indexOf('?')
  if (start < 0) return []
  const params = new URLSearchParams(url.slice(start).replace(/#.*/s, ''))
  const asked = readRequest(formFields(params), url)
  return asked ? [asked] : []
}

/** What a request is listed as, or null when it isn't GraphQL. */
export function graphQlOperation(raw: HarEntry): Operation | null {
  const requests = graphQlRequests(raw)
  const [first] = requests
  if (!first) return null
  return {
    type: requests.every(({ type }) => type === first.type) ? first.type : '',
    name: [...new Set(requests.map(({ name }) => name))].join(', '),
  }
}

/**
 * What the server says went wrong with an operation, or empty. The response usually has the status 200
 * all the same.
 */
export function graphQlError({ response }: HarEntry): string {
  const text = responseText(response?.content)
  if (!/"errors"\s*:\s*\[\s*\{/.test(text)) return ''
  const body = parseJson(text)
  const answers = body?.type === 'array' ? body.items : [body]
  const errors = answers.flatMap((answer) => {
    const list = memberOf(answer, 'errors')
    return list?.type === 'array' ? list.items : []
  })
  if (!errors.length) return ''
  const message = errors.map((error) => textOf(memberOf(error, 'message')).trim()).find(Boolean)
  return (message ?? 'Unknown error') + (errors.length > 1 ? ` (and ${errors.length - 1} more)` : '')
}

/** The query in a body of JSON, or null when it has none. */
export function queryIn(body: JsonNode | undefined): string | null {
  const query = memberOf(body, 'query')
  return query?.type === 'string' ? textOf(query) : null
}

/** The body with another query and everything else as it was. */
export function withQueryIn(body: JsonNode, query: string): string {
  if (body.type !== 'object') return formatJson(body)
  const members = body.members.map((member) =>
    member.key === 'query'
      ? { ...member, value: { type: 'string', source: JSON.stringify(query) } as const }
      : member,
  )
  return formatJson({ type: 'object', members })
}
