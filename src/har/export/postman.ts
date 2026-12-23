import { noteIn } from '../annotations'
import { graphQlOperation, operationText } from '../graphql'
import { findHeader, isNamed } from '../headers'
import { sentRequest } from '../sent-request'
import type { HarEntry } from '../types'

function toItem(entry: HarEntry) {
  const { method, url, headers, body } = sentRequest(entry.request)
  let parsed: URL | null = null
  try {
    parsed = new URL(url)
  } catch {
    /* keep raw url only */
  }

  const request: Record<string, unknown> = {
    method,
    // Postman asks for the encodings that it can read.
    header: headers
      .filter((h) => !isNamed('accept-encoding')(h))
      .map(({ name, value }) => ({ key: name, value })),
    url: {
      raw: url,
      protocol: parsed?.protocol.replace(':', '') ?? 'https',
      host: parsed?.hostname.split('.') ?? [],
      port: parsed?.port ?? '',
      path: parsed?.pathname.split('/').filter(Boolean) ?? [],
      query: parsed ? [...parsed.searchParams].map(([key, value]) => ({ key, value })) : [],
    },
  }

  const note = noteIn(entry)
  if (note) request.description = note

  if (body) {
    const contentType = findHeader(headers, 'content-type') ?? ''
    const language = contentType.includes('json') ? 'json' : contentType.includes('xml') ? 'xml' : undefined
    request.body = { mode: 'raw', raw: body, ...(language ? { options: { raw: { language } } } : {}) }
  }

  const operation = graphQlOperation(entry)
  return { name: operation ? operationText(operation) : `${method} ${parsed?.pathname ?? url}`, request }
}

/** Postman Collection v2.1 */
export function toPostmanCollection(entries: readonly HarEntry[], name: string): string {
  const collection = {
    info: {
      name,
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    item: entries.map(toItem),
  }
  return JSON.stringify(collection, null, 2)
}
