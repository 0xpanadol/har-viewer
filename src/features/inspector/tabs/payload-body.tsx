import { Paperclip } from 'lucide-react'
import { Code, CodeBlock, CodeScroller } from '@/components/code-block'
import { Highlight } from '@/components/highlight'
import { KeyValueList } from '@/components/key-value-list'
import { Section } from '@/components/section'
import { TokenList } from '@/components/token-list'
import { detectLanguage, isBinary, isForm } from '@/har/body'
import { decodeHint } from '@/har/decode'
import { findTokens } from '@/har/jwt'
import { formBoundary, readParts } from '@/har/multipart'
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

/** The tokens somewhere in a body, if there are any. */
function Tokens({ text, sentAt }: { text: string; sentAt: number }) {
  const tokens = findTokens(text)
  if (!tokens.length) return null
  return (
    <Section title="Tokens in the body" count={tokens.length}>
      <div className="px-3">
        <TokenList tokens={tokens} sentAt={sentAt} />
      </div>
    </Section>
  )
}

function Multipart({ text, boundary, open }: { text: string; boundary: string; open: boolean }) {
  const parts = readParts(text, boundary)
  return (
    <Section title="Multipart form data" count={parts.length} defaultOpen={open}>
      <ul className="flex flex-col gap-2 px-3">
        {parts.map(({ name, value, fileName, contentType }, i) => (
          <li key={i} className="rounded-md border bg-muted/40 p-2.5 font-mono text-xs">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              {name && (
                <span className="text-syntax-key">
                  <Highlight text={name} />
                </span>
              )}
              {fileName && (
                <span className="inline-flex items-center gap-1 text-syntax-attr">
                  <Paperclip className="size-3" />
                  <Highlight text={fileName} />
                </span>
              )}
              {contentType && <span className="text-subtle-foreground">{contentType}</span>}
            </div>
            {value.length > 4000 ? (
              <span className="text-subtle-foreground">
                Binary or large content · {formatBytes(value.length)}
              </span>
            ) : (
              <CodeScroller className="max-h-32">
                <Code
                  source={prepareSource({
                    text: value,
                    language: detectLanguage(contentType ?? '', value),
                    layout: 'formatted',
                  })}
                />
              </CodeScroller>
            )}
          </li>
        ))}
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
  graphql: 'GraphQL body',
  text: 'Body',
}

interface PayloadBodyProps {
  text: string
  mimeType: string
  sentAt: number
  /** Whether to show it right away. */
  open: boolean
}

/** Picks the most useful rendering for a request body based on its type and shape. */
export function PayloadBody({ text, mimeType, sentAt, open }: PayloadBodyProps) {
  const boundary = formBoundary(mimeType)
  if (boundary) {
    return (
      <>
        <Multipart text={text} boundary={boundary} open={open} />
        <Tokens text={text} sentAt={sentAt} />
      </>
    )
  }

  if (isBinary(text)) {
    return (
      <>
        <p className="border-b p-3 text-xs text-muted-foreground">
          The body isn’t text, so the capture may not have it exactly as it was sent.
        </p>
        <RawBody text={text} />
      </>
    )
  }

  const language = detectLanguage(mimeType, text)
  if (isForm(mimeType) && language === 'text' && text.includes('=')) {
    const fields = [...new URLSearchParams(text)].map(([name, value]) => ({ name, value }))
    return (
      <>
        <Section title="Form data" count={fields.length} defaultOpen={open}>
          <KeyValueList items={fields} hint={decodeHint} sentAt={sentAt} />
        </Section>
        <RawBody text={text} />
      </>
    )
  }

  return (
    <>
      <Section title={TITLES[language]} defaultOpen={open}>
        <CodeBlock content={text} language={language} />
      </Section>
      <Tokens text={text} sentAt={sentAt} />
      {language !== 'text' && <RawBody text={text} />}
    </>
  )
}
