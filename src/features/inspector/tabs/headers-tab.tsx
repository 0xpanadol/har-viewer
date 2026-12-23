import { CopyButton } from '@/components/copy-button'
import { KeyValueList, type KeyValue } from '@/components/key-value-list'
import { Section } from '@/components/section'
import { cacheDetail } from '@/har/cache'
import { credentialsHint, decodeHint } from '@/har/decode'
import { operationText } from '@/har/graphql'
import { initiatorDetail } from '@/har/initiators'
import { KIND_LABELS } from '@/har/kind'
import { priorityDetail } from '@/har/priority'
import type { Entry, HarNameValue } from '@/har/types'
import { formatTimestamp } from '@/lib/format'
import { useAppStore } from '@/store'
import { selectPageMap } from '@/store/selectors'

const asText = (headers: HarNameValue[]) => headers.map((h) => `${h.name}: ${h.value}`).join('\n')

export function HeadersTab({ entry }: { entry: Entry }) {
  const { request, response, serverIPAddress, connection, startedDateTime } = entry.raw
  const requestHeaders = request?.headers ?? []
  const responseHeaders = response?.headers ?? []
  const queryString = request?.queryString ?? []
  const pages = useAppStore(selectPageMap)

  const general: KeyValue[] = [
    { name: 'Request URL', value: entry.url },
    { name: 'Request method', value: entry.method },
    ...(entry.operation ? [{ name: 'GraphQL', value: operationText(entry.operation) }] : []),
    { name: 'Status code', value: `${entry.status} ${entry.statusText}`.trim() },
    ...(entry.error ? [{ name: 'Error', value: entry.error }] : []),
    { name: 'Requested as', value: KIND_LABELS[entry.kind] },
    ...(entry.initiator ? [{ name: 'Initiator', value: initiatorDetail(entry) }] : []),
    ...(entry.priority ? [{ name: 'Priority', value: priorityDetail(entry) }] : []),
    ...(entry.cache ? [{ name: 'Served from', value: cacheDetail(entry) }] : []),
    ...(serverIPAddress ? [{ name: 'Remote address', value: serverIPAddress }] : []),
    ...(entry.httpVersion ? [{ name: 'Protocol', value: entry.httpVersion }] : []),
    ...(connection ? [{ name: 'Connection ID', value: connection }] : []),
    ...(response?.redirectURL ? [{ name: 'Redirects to', value: response.redirectURL }] : []),
    ...(pages.size > 1 ? [{ name: 'Page', value: pages.get(entry.page)?.title ?? '' }] : []),
    { name: 'Started', value: formatTimestamp(startedDateTime) },
  ]

  return (
    <>
      <Section title="General">
        <KeyValueList items={general} />
      </Section>
      <Section
        title="Response headers"
        count={responseHeaders.length}
        actions={<CopyButton value={() => asText(responseHeaders)} label="Copy response headers" />}
      >
        <KeyValueList items={responseHeaders} sentAt={entry.startTime} />
      </Section>
      <Section
        title="Request headers"
        count={requestHeaders.length}
        actions={<CopyButton value={() => asText(requestHeaders)} label="Copy request headers" />}
      >
        <KeyValueList items={requestHeaders} hint={credentialsHint} sentAt={entry.startTime} />
      </Section>
      {queryString.length > 0 && (
        <Section title="Query string parameters" count={queryString.length}>
          <KeyValueList items={queryString} hint={decodeHint} sentAt={entry.startTime} />
        </Section>
      )}
    </>
  )
}
