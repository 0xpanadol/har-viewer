import { CircleX, LoaderCircle, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CopyButton } from '@/components/copy-button'
import { StatusCode } from '@/components/http-labels'
import { Section } from '@/components/section'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { Entry } from '@/har/types'
import { formatDuration } from '@/lib/format'
import { isReadOnly, replayBody, replayEntry, replaysFromPage, type ReplayResult } from '@/services/replay'
import { defaultStreamLabel } from '@/services/stream'
import { useAppStore } from '@/store'
import { selectEntryMap } from '@/store/selectors'

type ReplayState =
  | { status: 'ready' }
  | { status: 'sending' }
  | { status: 'done'; result: ReplayResult }
  | { status: 'error'; message: string }

const PREVIEW_LIMIT = 10_000

function Preview({ entry }: { entry: Entry }) {
  const body = replayBody(entry)
  return (
    <div className="space-y-3 text-xs">
      {body && (
        <pre
          aria-label="Request body"
          className="max-h-40 overflow-auto rounded-md border bg-muted/40 p-3 font-mono break-all whitespace-pre-wrap"
        >
          {body.length > PREVIEW_LIMIT ? `${body.slice(0, PREVIEW_LIMIT)}…` : body}
        </pre>
      )}
      {!isReadOnly(entry) && (
        <p className="flex gap-2">
          <TriangleAlert className="size-4 shrink-0 text-warning" />
          This sends a real {entry.method} to {entry.host || 'the server'} again, which can change data there.
        </p>
      )}
      <p className="text-muted-foreground">
        {replaysFromPage()
          ? 'Sent from this page, without cookies. It only works if the server allows requests from other sites (CORS).'
          : `Sent by ${defaultStreamLabel()}.`}
      </p>
    </div>
  )
}

function Failure({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <CircleX className="size-5 text-danger" />
      <p className="text-[13px] font-medium">The request didn’t go through</p>
      <p className="max-w-md text-xs text-muted-foreground">
        {message}.{' '}
        {replaysFromPage()
          ? 'Browsers block cross-origin replays unless the server allows this page’s origin via CORS — copy the request as cURL to run it from a terminal instead.'
          : 'The replay didn’t complete — check the stream host logs for details.'}
      </p>
    </div>
  )
}

function Response({ entry, result }: { entry: Entry; result: ReplayResult }) {
  return (
    <div className="-mx-5 -my-4">
      <div className="flex items-center gap-3 border-b px-5 py-3 text-xs">
        <StatusCode status={result.status} statusText={result.statusText} className="text-[13px]" />
        <span className="text-muted-foreground tabular">{formatDuration(result.durationMs)}</span>
        <span className="ml-auto text-muted-foreground">Original: {entry.status}</span>
      </div>
      <Section title="Response headers" count={result.headers.length} defaultOpen={false}>
        <dl className="grid grid-cols-[minmax(96px,34%)_1fr] gap-y-1 px-3 font-mono text-xs">
          {result.headers.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="truncate text-muted-foreground">{name}</dt>
              <dd className="break-all">{value}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <Section title="Body" actions={<CopyButton value={result.body} label="Copy body" />}>
        <pre className="mx-3 max-h-[40vh] overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs break-all whitespace-pre-wrap">
          {result.body || '(empty)'}
        </pre>
      </Section>
    </div>
  )
}

function Replay({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const [state, setState] = useState<ReplayState>({ status: 'ready' })
  const request = useRef<AbortController | null>(null)
  const sending = state.status === 'sending'
  const readOnly = isReadOnly(entry)

  useEffect(() => () => request.current?.abort(), [])

  const send = () => {
    if (sending) return
    const { signal } = (request.current = new AbortController())
    setState({ status: 'sending' })
    replayEntry(entry, signal)
      .then((result) => setState({ status: 'done', result }))
      .catch((error: unknown) => {
        if (signal.aborted) return
        setState({ status: 'error', message: error instanceof Error ? error.message : String(error) })
      })
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Replay request</DialogTitle>
        <DialogDescription className="max-h-24 overflow-y-auto font-mono break-all">
          {entry.method} {entry.url}
        </DialogDescription>
      </DialogHeader>
      <DialogBody>
        {state.status === 'ready' && <Preview entry={entry} />}
        {sending && (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" /> Sending request…
          </div>
        )}
        {state.status === 'error' && <Failure message={state.message} />}
        {state.status === 'done' && <Response entry={entry} result={state.result} />}
      </DialogBody>
      <DialogFooter>
        <Button size="sm" autoFocus={!readOnly} onClick={onClose}>
          {state.status === 'done' ? 'Close' : 'Cancel'}
        </Button>
        <Button
          variant="primary"
          size="sm"
          autoFocus={readOnly}
          aria-disabled={sending}
          className="aria-disabled:opacity-50"
          // Holding Enter must not send the request over and over.
          onKeyDown={(e) => e.repeat && e.preventDefault()}
          onClick={send}
        >
          {state.status === 'ready' ? 'Send request' : 'Send again'}
        </Button>
      </DialogFooter>
    </>
  )
}

export function ReplayDialog() {
  const closeDialog = useAppStore((s) => s.closeDialog)
  const entry = useAppStore((s) =>
    s.dialog.type === 'replay' ? selectEntryMap(s).get(s.dialog.entryId) : undefined,
  )

  return (
    <Dialog open={!!entry} onOpenChange={(open) => !open && closeDialog()}>
      <DialogContent className="max-w-2xl">
        {entry && <Replay key={entry.id} entry={entry} onClose={closeDialog} />}
      </DialogContent>
    </Dialog>
  )
}
