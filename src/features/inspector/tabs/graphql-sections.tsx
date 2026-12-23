import { CodeBlock } from '@/components/code-block'
import { KeyValueList } from '@/components/key-value-list'
import { Section } from '@/components/section'
import type { GraphQlRequest } from '@/har/graphql'
import { formatJson } from '@/har/json'

function Operation({ request, prefix }: { request: GraphQlRequest; prefix: string }) {
  const { type, name, query, id, variables } = request
  return (
    <>
      <Section title={`${prefix}GraphQL ${type || 'operation'} · ${name}`}>
        {query ? (
          <CodeBlock content={query} language="graphql" />
        ) : (
          <>
            <p className="px-3 pb-2 text-xs text-muted-foreground">
              The server has this query stored, so the text of it wasn’t sent.
            </p>
            {id && <KeyValueList items={[{ name: 'Stored as', value: id }]} />}
          </>
        )}
      </Section>
      {variables?.type === 'object' && variables.members.length > 0 && (
        <Section title={`${prefix}Variables`} count={variables.members.length}>
          <CodeBlock content={formatJson(variables)} language="json" />
        </Section>
      )}
    </>
  )
}

/** What each operation of a request asks for, and with which variables. */
export function GraphQlSections({ requests }: { requests: readonly GraphQlRequest[] }) {
  return requests.map((request, i) => (
    <Operation key={i} request={request} prefix={requests.length > 1 ? `${i + 1}. ` : ''} />
  ))
}
