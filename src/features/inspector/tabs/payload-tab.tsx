import { Send } from 'lucide-react'
import { KeyValueList } from '@/components/key-value-list'
import { Section } from '@/components/section'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { decodeHint } from '@/har/decode'
import { graphQlRequests } from '@/har/graphql'
import { sentBody } from '@/har/sent-request'
import type { Entry } from '@/har/types'
import { formatBytes } from '@/lib/format'
import { GraphQlSections } from './graphql-sections'
import { PayloadBody } from './payload-body'

export function PayloadTab({ entry }: { entry: Entry }) {
  const { text = '', params = [] } = entry.raw.request?.postData ?? {}
  const { mimeType } = sentBody(entry.raw.request)
  const hasBody = Boolean(text || params.length)
  const operations = entry.operation ? graphQlRequests(entry.raw) : []
  if (!hasBody && !operations.length) {
    return (
      <EmptyState
        icon={<Send />}
        title="No request body"
        description={`This ${entry.method} request was sent without a payload.`}
      />
    )
  }

  // What a GraphQL request is about comes first, and what else there is stays below.
  const open = !operations.length
  return (
    <>
      <div className="flex items-center gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
        {hasBody ? (
          <Badge tone="outline" size="md" className="font-mono">
            {mimeType.replace(/;\s*boundary=[^;]*/i, '') || 'unknown type'}
          </Badge>
        ) : (
          'Sent in the address, without a body'
        )}
        {text && <span className="tabular">{formatBytes(new Blob([text]).size)}</span>}
      </div>
      <GraphQlSections requests={operations} />
      {!text && params.length > 0 && (
        <Section title="Form fields" count={params.length} defaultOpen={open}>
          <KeyValueList
            items={params.map((p) => ({
              name: p.name,
              value: p.fileName ? `📎 ${p.fileName}` : p.value,
            }))}
            hint={decodeHint}
            sentAt={entry.startTime}
          />
        </Section>
      )}
      {text && <PayloadBody text={text} mimeType={mimeType} sentAt={entry.startTime} open={open} />}
    </>
  )
}
