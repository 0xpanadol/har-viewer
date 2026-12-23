import { Paperclip } from 'lucide-react'
import { Code, CodeBlock, CodeScroller } from '@/components/code-block'
import { Highlight } from '@/components/highlight'
import { KeyValueList } from '@/components/key-value-list'
import { Section } from '@/components/section'
import { detectLanguage, formBoundary, isForm } from '@/har/body'
import { graphQlBody, type GraphQlBody } from '@/har/graphql'
import { formatJson, parseJson } from '@/har/json'
import { prepareSource } from '@/har/source'
import type { Language } from '@/lib/code/scan'
import { formatBytes } from '@/lib/format'

/** Exactly what was sent. */
function RawBody({ text }: { text: string }) {
  return (
    <Section title="Raw body" defaultOpen={false}>
      <CodeBlock content={text} language="text" />
    </Section>
  )
}

function GraphQl({ body, text }: { body: GraphQlBody; text: string }) {
  const { query, operationName, variables } = body
  return (
    <>
      <Section title={operationName ? `GraphQL · ${operationName}` : 'GraphQL query'}>
        <CodeBlock content={query} language="text" />
      </Section>
      {variables?.type === 'object' && variables.members.length > 0 && (
        <Section title="Variables" count={variables.members.length}>
          <CodeBlock content={formatJson(variables)} language="json" />
        </Section>
      )}
      <Section title="JSON body" defaultOpen={false}>
        <CodeBlock content={text} language="json" />
      </Section>
      <RawBody text={text} />
    </>
  )
}

function Multipart({ text, boundary }: { text: string; boundary: string }) {
  const parts = text.split(`--${boundary}`).filter((p) => p.trim() && p.trim() !== '--')
  return (
    <Section title="Multipart form data" count={parts.length}>
      <ul className="flex flex-col gap-2 px-3">
        {parts.map((part, i) => {
          const [head = '', ...rest] = part.split(/\r?\n\r?\n/)
          const body = rest.join('\n\n').trim()
          const name = head.match(/name="([^"]*)"/)?.[1]
          const file = head.match(/filename="([^"]*)"/)?.[1]
          const type = head.match(/Content-Type:\s*(.+)/i)?.[1]?.trim()
          return (
            <li key={i} className="rounded-md border bg-muted/40 p-2.5 font-mono text-xs">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                {name && (
                  <span className="text-syntax-key">
                    <Highlight text={name} />
                  </span>
                )}
                {file && (
                  <span className="inline-flex items-center gap-1 text-syntax-attr">
                    <Paperclip className="size-3" />
                    <Highlight text={file} />
                  </span>
                )}
                {type && <span className="text-subtle-foreground">{type}</span>}
              </div>
              {body.length > 4000 ? (
                <span className="text-subtle-foreground">
                  Binary or large content · {formatBytes(body.length)}
                </span>
              ) : (
                <CodeScroller className="max-h-32">
                  <Code
                    source={prepareSource({
                      text: body,
                      language: detectLanguage(type ?? '', body),
                      layout: 'formatted',
                    })}
                  />
                </CodeScroller>
              )}
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

const TITLES: Record<Language, string> = {
  json: 'JSON body',
  xml: 'XML body',
  html: 'HTML body',
  js: 'JavaScript body',
  css: 'CSS body',
  text: 'Body',
}

/** Picks the most useful rendering for a request body based on its type and shape. */
export function PayloadBody({ text, mimeType }: { text: string; mimeType: string }) {
  const graphQl = graphQlBody(parseJson(text))
  if (graphQl) return <GraphQl body={graphQl} text={text} />

  const boundary = formBoundary(mimeType)
  if (boundary) return <Multipart text={text} boundary={boundary} />

  const language = detectLanguage(mimeType, text)
  if (isForm(mimeType) && language === 'text' && text.includes('=')) {
    const fields = [...new URLSearchParams(text)].map(([name, value]) => ({ name, value }))
    return (
      <>
        <Section title="Form data" count={fields.length}>
          <KeyValueList items={fields} decode />
        </Section>
        <RawBody text={text} />
      </>
    )
  }

  return (
    <>
      <Section title={TITLES[language]}>
        <CodeBlock content={text} language={language} />
      </Section>
      {language !== 'text' && <RawBody text={text} />}
    </>
  )
}
