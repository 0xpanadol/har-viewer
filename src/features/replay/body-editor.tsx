import { AlignLeft, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { SegmentedControl, SegmentedItem } from '@/components/ui/tabs'
import { isBinary, isForm, requestBodyText } from '@/har/body'
import { contentType, formFields, layOut, withContentType } from '@/har/draft'
import { queryIn, withQueryIn } from '@/har/graphql'
import { jsonError, parseJson } from '@/har/json'
import { formatQuery } from '@/har/query'
import type { Entry } from '@/har/types'
import { pageSendsBody } from '@/services/replay'
import { FieldEditor } from './field-editor'
import type { Replay } from './use-replay'

const CONTENT_TYPES: Record<string, string> = {
  '': 'No content type',
  'application/json': 'JSON',
  'application/x-www-form-urlencoded': 'Form',
  'application/xml': 'XML',
  'text/plain': 'Text',
}

function warningsFor(entry: Entry, { draft, sender }: Replay): string[] {
  const { method, body } = draft
  const { text, params = [] } = entry.raw.request?.postData ?? {}
  const warnings: string[] = []
  if (!body) {
    if (requestBodyText(entry) === undefined) warnings.push('The capture leaves out the body that was sent.')
    return warnings
  }
  if (sender === 'page' && !pageSendsBody(method)) {
    warnings.push(`Browsers don’t send a body with ${method}. It is only used in “Copy as”.`)
  }
  if (!text && params.some((p) => p.fileName && !p.value)) {
    warnings.push('The capture leaves out what was in the files that were sent.')
  }
  if (isBinary(body)) warnings.push('This isn’t text, so the capture may not have it exactly as it was sent.')
  const error = /json/i.test(contentType(draft)) ? jsonError(body) : null
  if (error) warnings.push(`Not valid JSON. ${error}`)
  return warnings
}

interface TextProps {
  value: string
  onChange: (value: string) => void
  label: string
}

function Text({ value, onChange, label }: TextProps) {
  // A text field turns every line end into a line feed, but the parts of a form need both characters.
  const lineEnd = value.includes('\r\n') ? '\r\n' : '\n'
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value.replaceAll('\n', lineEnd))}
      aria-label={label}
      placeholder="No body"
      autoCapitalize="off"
      spellCheck={false}
      className="min-h-0 flex-1 resize-none bg-transparent px-4 py-3 font-mono text-xs leading-5 break-all outline-none placeholder:font-sans placeholder:text-subtle-foreground"
    />
  )
}

interface BodyEditorProps {
  entry: Entry
  replay: Replay
  asText: boolean
  onAsTextChange: (asText: boolean) => void
}

/** The body as text or, for forms and GraphQL, by the part that people want to change. */
export function BodyEditor({ entry, replay, asText, onAsTextChange }: BodyEditorProps) {
  const { draft, edit } = replay

  const type = contentType(draft)
  const mime = type.split(';')[0]!.trim().toLowerCase()
  const laidOut = layOut(draft.body, type)
  const json = parseJson(draft.body)
  // Goes by what was captured, because the query needn't be a valid one while it is edited.
  const query = entry.operation ? queryIn(json) : null
  const part = isForm(type) ? 'Fields' : query === null ? null : 'Query'
  const warnings = warningsFor(entry, replay)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-2 border-b px-3 py-1.5">
        <Select
          value={mime}
          onChange={(e) => edit(withContentType(draft, e.target.value))}
          aria-label="Content type"
          className="h-7 max-w-52 text-xs"
        >
          {!(mime in CONTENT_TYPES) && <option value={mime}>{mime}</option>}
          {Object.entries(CONTENT_TYPES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        {part && (
          <SegmentedControl
            type="single"
            value={asText ? 'text' : 'part'}
            onValueChange={(value) => value && onAsTextChange(value === 'text')}
            aria-label="Edit the body as"
          >
            <SegmentedItem value="part">{part}</SegmentedItem>
            <SegmentedItem value="text">{part === 'Query' ? 'JSON' : 'Text'}</SegmentedItem>
          </SegmentedControl>
        )}
        {laidOut !== draft.body && (!part || asText) && (
          <Button variant="ghost" size="sm" onClick={() => edit({ body: laidOut })}>
            <AlignLeft /> Format
          </Button>
        )}
      </div>

      {part === 'Fields' && !asText ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <FieldEditor
            label="field"
            multiline
            fields={formFields(draft)}
            onChange={(form) => edit({ form, body: formatQuery(form) })}
          />
        </div>
      ) : json && query !== null && !asText ? (
        <Text
          label="GraphQL query"
          value={query}
          onChange={(value) => edit({ body: withQueryIn(json, value) })}
        />
      ) : (
        <Text label="Body" value={draft.body} onChange={(body) => edit({ body })} />
      )}

      {warnings.length > 0 && (
        <ul className="shrink-0 space-y-1 border-t px-4 py-2 text-xs">
          {warnings.map((warning) => (
            <li key={warning} className="flex gap-2">
              <TriangleAlert className="mt-px size-3.5 shrink-0 text-warning" />
              <span className="min-w-0 break-words">{warning}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
