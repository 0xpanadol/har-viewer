import { useState } from 'react'
import { Section } from '@/components/section'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { queryFields } from '@/har/draft'
import { headerError, isSetByBrowser } from '@/har/headers'
import { formatQuery, isBlank, withQuery, type Field } from '@/har/query'
import type { Entry } from '@/har/types'
import { formatNumber } from '@/lib/format'
import { BodyEditor } from './body-editor'
import { FieldEditor } from './field-editor'
import type { Replay } from './use-replay'

const COMMON_HEADERS = [
  'Accept',
  'Accept-Language',
  'Authorization',
  'Cache-Control',
  'Content-Type',
  'If-Modified-Since',
  'If-None-Match',
  'Range',
  'X-API-Key',
  'X-CSRF-Token',
  'X-Requested-With',
]

const countSent = (fields: readonly Field[]) => fields.filter((f) => f.enabled && !isBlank(f)).length

function Count({ value }: { value: number }) {
  return (
    value > 0 && <span className="font-normal text-subtle-foreground tabular">{formatNumber(value)}</span>
  )
}

function HeadersEditor({ replay: { draft, edit, sender } }: { replay: Replay }) {
  const fromPage = sender === 'page'
  const noteOn = (field: Field) =>
    headerError(field) ??
    (fromPage && isSetByBrowser(field.name)
      ? 'Browsers don’t let a page set this one. It is only used in “Copy as”.'
      : null)

  return (
    <>
      <FieldEditor
        label="header"
        fields={draft.headers}
        onChange={(headers) => edit({ headers })}
        noteOn={noteOn}
        suggestions={COMMON_HEADERS}
      />
      {draft.browserHeaders.length > 0 && (
        <Section
          // Open where they are sent like all others.
          key={sender}
          defaultOpen={!fromPage}
          title="Set by the browser"
          count={countSent(draft.browserHeaders)}
          className="border-t"
        >
          {fromPage && (
            <p className="px-3 pb-2 pl-8 text-xs text-muted-foreground">
              A page can’t change these, so your browser sends its own. “Copy as” uses them as they are here.
            </p>
          )}
          <FieldEditor
            label="browser header"
            fields={draft.browserHeaders}
            onChange={(browserHeaders) => edit({ browserHeaders })}
            extensible={false}
            noteOn={headerError}
          />
        </Section>
      )}
    </>
  )
}

/** Everything about a request but its method and address. */
export function RequestEditor({ entry, replay }: { entry: Entry; replay: Replay }) {
  const { draft, edit } = replay
  const query = queryFields(draft)
  const [tab, setTab] = useState(draft.body ? 'body' : query.length ? 'query' : 'headers')
  const [bodyAsText, setBodyAsText] = useState(false)

  return (
    <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
      <TabsList className="border-b px-5">
        <TabsTrigger value="query">
          Query <Count value={countSent(query)} />
        </TabsTrigger>
        <TabsTrigger value="headers">
          Headers <Count value={countSent(draft.headers)} />
        </TabsTrigger>
        <TabsTrigger value="body">
          Body
          {draft.body && (
            <span className="size-1.5 rounded-full bg-subtle-foreground">
              <span className="sr-only">not empty</span>
            </span>
          )}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="query" className="min-h-0 flex-1 overflow-y-auto outline-none">
        <FieldEditor
          label="parameter"
          multiline
          fields={query}
          onChange={(fields) => edit({ query: fields, url: withQuery(draft.url, formatQuery(fields)) })}
        />
      </TabsContent>
      <TabsContent value="headers" className="min-h-0 flex-1 overflow-y-auto outline-none">
        <HeadersEditor replay={replay} />
      </TabsContent>
      <TabsContent value="body" className="min-h-0 flex-1 outline-none">
        <BodyEditor entry={entry} replay={replay} asText={bodyAsText} onAsTextChange={setBodyAsText} />
      </TabsContent>
    </Tabs>
  )
}
