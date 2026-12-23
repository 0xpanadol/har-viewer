import { Binary, Equal, FileX, Send } from 'lucide-react'
import { useState } from 'react'
import { EmptyState } from '@/components/ui/empty-state'
import { isBinary, requestBodyText, requestMime, responseBodyText, responseMime } from '@/har/body'
import type { EntryPair } from '@/har/compare'
import { dataUrl } from '@/har/decode'
import { detectMedia } from '@/har/media'
import type { Entry } from '@/har/types'
import { formatBytes } from '@/lib/format'
import { TextDiff } from './text-diff'

interface BodyDiffProps {
  pair: EntryPair
  /** What to call each side. */
  names: readonly [string, string]
}

interface BodiesProps extends Pick<BodyDiffProps, 'names'> {
  part: 'request' | 'response'
  texts: readonly [string | undefined, string | undefined]
  mimeTypes: readonly [string, string]
  /** The addresses, when they say something about what is in the bodies. */
  urls?: readonly [string, string]
}

function Bodies({ part, texts: [before, after], mimeTypes, urls, names }: BodiesProps) {
  if (before === undefined || after === undefined) {
    const missing = before === after ? 'either request' : before === undefined ? 'A' : 'B'
    return (
      <EmptyState
        icon={<FileX />}
        title={`The ${part} body of ${missing} wasn’t captured`}
        description="The capture mentions a body but doesn’t include it. In Chrome DevTools use “Save all as HAR (with content)” to keep bodies."
        className="flex-1"
      />
    )
  }
  if (before === after) {
    return before ? (
      <EmptyState
        icon={<Equal />}
        title={`The ${part} bodies are the same`}
        description={`${formatBytes(before.length)} of ${mimeTypes[1] || 'unknown type'}`}
        className="flex-1"
      />
    ) : (
      <EmptyState
        icon={<Send />}
        title={`Neither has a ${part} body`}
        description={
          part === 'request' ? 'Both requests were sent without a payload.' : 'Both responses are empty.'
        }
        className="flex-1"
      />
    )
  }
  if (isBinary(before) || isBinary(after)) {
    return (
      <EmptyState
        icon={<Binary />}
        title={`The ${part} bodies differ`}
        description="They aren’t text, so there are no lines to compare."
        className="flex-1"
      />
    )
  }
  return (
    <TextDiff
      before={{ text: before, mimeType: mimeTypes[0], url: urls?.[0], name: names[0] }}
      after={{ text: after, mimeType: mimeTypes[1], url: urls?.[1], name: names[1] }}
    />
  )
}

export function RequestBodyDiff({ pair, names }: BodyDiffProps) {
  return (
    <Bodies
      names={names}
      part="request"
      texts={[requestBodyText(pair[0]), requestBodyText(pair[1])]}
      mimeTypes={[requestMime(pair[0]), requestMime(pair[1])]}
    />
  )
}

function Picture({ entry, label }: { entry: Entry; label: string }) {
  const content = entry.raw.response.content
  const [size, setSize] = useState('')
  return (
    <figure className="flex min-h-0 min-w-0 flex-col gap-2">
      <div className="grid min-h-0 flex-1 place-items-center overflow-hidden rounded-md border bg-[conic-gradient(var(--muted)_25%,transparent_0_50%,var(--muted)_0_75%,transparent_0)] bg-size-[16px_16px] p-4">
        <img
          src={dataUrl(content)}
          alt={label}
          onLoad={({ currentTarget: image }) => setSize(`${image.naturalWidth} × ${image.naturalHeight}`)}
          className="max-h-full max-w-full object-contain shadow-sm"
        />
      </div>
      <figcaption className="text-center text-xs text-muted-foreground tabular">
        {[label, size, formatBytes(content.size), content.mimeType].filter(Boolean).join(' · ')}
      </figcaption>
    </figure>
  )
}

export function ResponseBodyDiff({ pair, names }: BodyDiffProps) {
  const [before, after] = pair
  const mimeTypes = [responseMime(before), responseMime(after)] as const
  const contents = pair.map((e) => e.raw.response?.content)
  const isChanged = contents[0]?.text !== contents[1]?.text
  if (isChanged && contents.every((content) => content?.text && detectMedia(content)?.kind === 'image')) {
    return (
      <div className="grid min-h-0 flex-1 gap-4 p-5 max-md:grid-rows-2 md:grid-cols-2">
        <Picture entry={before} label="A" />
        <Picture entry={after} label="B" />
      </div>
    )
  }
  return (
    <Bodies
      names={names}
      part="response"
      texts={[responseBodyText(before), responseBodyText(after)]}
      mimeTypes={mimeTypes}
      urls={[before.url, after.url]}
    />
  )
}
