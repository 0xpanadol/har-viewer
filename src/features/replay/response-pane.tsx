import { CircleX, Copy, GitCompareArrows, LoaderCircle } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { StatusCode } from '@/components/http-labels'
import { KeyValueList } from '@/components/key-value-list'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Select } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { responseBodyText } from '@/har/body'
import { compareCalls } from '@/har/compare'
import { SNIPPET_FORMATS } from '@/har/export/snippets'
import type { Entry } from '@/har/types'
import { useKeyPress } from '@/hooks/use-key-press'
import { formatBytes, formatDuration, formatNumber } from '@/lib/format'
import { copySnippet } from '@/services/entry-actions'
import { useAppStore } from '@/store'
import { FindArea } from '../inspector/find-area'
import { ResponseTab } from '../inspector/tabs/response-tab'
import type { Answered, Attempt, Replay, Unanswered } from './use-replay'

const timeOf = (sentAt: number) => new Date(sentAt).toLocaleTimeString()

function optionLabel(attempt: Attempt): string {
  const outcome = 'error' in attempt ? 'failed' : attempt.entry.status
  return `Replay ${attempt.number} · ${outcome} · ${timeOf(attempt.sentAt)}`
}

/** Whether the body is still what it was, if both are known. */
function bodyVerdict({ entry, original, result }: Answered): string | null {
  if (result.bodyTruncated || responseBodyText(original) === undefined) return null
  return compareCalls([original, entry]).kinds.includes('response') ? 'different body' : 'same body'
}

function Outcome({ attempt }: { attempt: Answered }) {
  const { original, result } = attempt
  const verdict = bodyVerdict(attempt)
  return (
    <div className="flex min-w-0 flex-col gap-1 border-b px-5 py-2 text-xs text-muted-foreground">
      <p className="flex flex-wrap items-center gap-x-1.5">
        Original: <StatusCode status={original.status} pending={original.pending} />
        <span className="tabular">· {formatDuration(original.time)}</span>
        {verdict && <span>· {verdict}</span>}
      </p>
      {result.redirectedTo && <p className="break-all">Redirected to {result.redirectedTo}</p>}
      {result.bodyTruncated && <p>This is only the beginning of the body.</p>}
    </div>
  )
}

const FIND_ID = 'replay-find'

function Answer({ entry, note }: { entry: Entry; note?: ReactNode }) {
  const headers = entry.raw.response?.headers ?? []
  const [tab, setTab] = useState('body')
  const [query, setQuery] = useState('')
  useKeyPress({
    'Mod+f': () => {
      const field = document.getElementById(FIND_ID) as HTMLInputElement | null
      field?.focus()
      field?.select()
    },
  })
  return (
    <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
      <TabsList className="border-b px-5">
        <TabsTrigger value="body">Body</TabsTrigger>
        <TabsTrigger value="headers">
          Headers{' '}
          <span className="font-normal text-subtle-foreground tabular">{formatNumber(headers.length)}</span>
        </TabsTrigger>
      </TabsList>
      <FindArea
        scope={tab}
        inputId={FIND_ID}
        placeholder={tab === 'body' ? 'Find in body…' : 'Find in headers…'}
        query={query}
        onQueryChange={setQuery}
        className="min-h-0 flex-1"
      >
        <TabsContent value="body" className="h-full outline-none">
          <ResponseTab entry={entry} />
        </TabsContent>
        <TabsContent value="headers" className="h-full overflow-y-auto py-2 outline-none">
          <KeyValueList items={headers} sentAt={entry.startTime} className="px-2" />
          {note && <p className="px-5 pt-3 text-xs text-muted-foreground">{note}</p>}
        </TabsContent>
      </FindArea>
    </Tabs>
  )
}

function Failure({ attempt, entry }: { attempt: Unanswered; entry: Entry }) {
  const curl = SNIPPET_FORMATS[0]
  return (
    <EmptyState
      icon={<CircleX />}
      title="No response"
      description={
        <>
          {attempt.cause} <span className="mt-2 block font-mono">{attempt.error}</span>
        </>
      }
      action={
        <Button
          variant="outline"
          size="sm"
          onClick={() => copySnippet({ ...entry.raw, request: attempt.request }, curl)}
        >
          <Copy /> Copy as {curl.label} to run it in a terminal
        </Button>
      }
      className="flex-1"
    />
  )
}

/** The response to the last attempt, to an earlier one, or the captured one. */
export function ResponsePane({ entry, replay }: { entry: Entry; replay: Replay }) {
  const { attempts, shown, show, sending } = replay
  const openDialog = useAppStore((s) => s.openDialog)

  if (sending) {
    return (
      <div
        className="flex flex-1 items-center justify-center gap-2 text-xs text-muted-foreground"
        role="status"
      >
        <LoaderCircle className="size-4 animate-spin" /> Waiting for {entry.host || 'the server'}…
      </div>
    )
  }

  const attempt = attempts.find((a) => a.number === shown)
  const answered = attempt && 'entry' in attempt ? attempt : null
  const answer = attempt ? answered?.entry : entry

  const compare = (attempt: Answered) => {
    openDialog({
      type: 'diff',
      pairs: [[attempt.original, attempt.entry]],
      index: 0,
      titles: ['Original', `Replay ${attempt.number}`],
      back: { type: 'replay', entryId: entry.id },
    })
  }

  return (
    <>
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-5 py-2 text-xs">
        {attempts.length > 0 ? (
          <Select
            value={shown}
            onChange={(e) => show(Number(e.target.value))}
            aria-label="Response"
            className="h-7 font-medium"
          >
            <option value={0}>Original</option>
            {attempts.map((a) => (
              <option key={a.number} value={a.number}>
                {optionLabel(a)}
              </option>
            ))}
          </Select>
        ) : (
          <span className="font-medium">Original response</span>
        )}
        {answer && (
          <>
            <StatusCode status={answer.status} statusText={answer.statusText} pending={answer.pending} />
            <span className="text-muted-foreground tabular">
              {formatDuration(answer.time)} · {formatBytes(answer.size)}
            </span>
          </>
        )}
        {answered && (
          <Button variant="outline" size="sm" className="ml-auto" onClick={() => compare(answered)}>
            <GitCompareArrows /> Compare
          </Button>
        )}
      </div>
      {answered && <Outcome attempt={answered} />}
      {attempt && 'error' in attempt ? (
        <Failure attempt={attempt} entry={entry} />
      ) : (
        answer && (
          <Answer
            // The folds, scroll position and tab of one response mean nothing for another.
            key={shown}
            entry={answer}
            note={
              answered?.result.headersHidden &&
              'Browsers only show a page the headers that the server exposes to other sites, so there may be more.'
            }
          />
        )
      )}
    </>
  )
}
