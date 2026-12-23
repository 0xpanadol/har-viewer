import { ChevronDown, Square, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { GrowingInput, inputBase } from '@/components/ui/input'
import { KbdCombo } from '@/components/ui/kbd'
import { Select } from '@/components/ui/select'
import { SegmentedControl, SegmentedItem } from '@/components/ui/tabs'
import { isReadOnly, toRequest } from '@/har/draft'
import { SNIPPET_FORMATS } from '@/har/export/snippets'
import type { Entry } from '@/har/types'
import { useDialog } from '@/hooks/use-dialog'
import { useKeyPress } from '@/hooks/use-key-press'
import { cn } from '@/lib/cn'
import { isModKey, MOD } from '@/lib/platform'
import { copySnippet } from '@/services/entry-actions'
import { senderOf } from '@/services/replay'
import { defaultStreamLabel } from '@/services/stream'
import { useAppStore } from '@/store'
import { selectEntryMap } from '@/store/selectors'
import { RequestEditor } from './request-editor'
import { ResponsePane } from './response-pane'
import { useReplay, type Replay } from './use-replay'

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

/** What is wrong with an address, or null when a request can go there. */
function urlError(url: string): string | null {
  if (!URL.canParse(url)) return 'This isn’t a complete address. It starts with https:// or http://.'
  return /^https?:$/.test(new URL(url).protocol) ? null : 'Only https:// and http:// addresses can be sent.'
}

function RequestLine({
  replay,
  error,
  onSend,
}: {
  replay: Replay
  error: string | null
  onSend: () => void
}) {
  const { draft, edit, sending, stop } = replay
  const methods = METHODS.includes(draft.method) ? METHODS : [draft.method, ...METHODS]
  return (
    <div className="flex flex-wrap items-start gap-2">
      <Select
        value={draft.method}
        onChange={(e) => edit({ method: e.target.value })}
        aria-label="Method"
        className="w-28 font-mono text-xs font-medium"
      >
        {methods.map((method) => (
          <option key={method}>{method}</option>
        ))}
      </Select>
      <GrowingInput
        value={draft.url}
        onValueChange={(url) => edit({ url })}
        onKeyDown={(e) => e.key === 'Enter' && !isModKey(e) && e.preventDefault()}
        aria-label="URL"
        aria-invalid={error !== null}
        className={cn(
          inputBase,
          'h-auto max-h-24 min-h-8 min-w-0 flex-1 py-1.5 font-mono text-xs leading-[18px] max-sm:order-last max-sm:basis-full',
        )}
      />
      {sending ? (
        <Button className="max-sm:ml-auto" onClick={stop}>
          <Square className="fill-current" /> Stop
        </Button>
      ) : (
        <Button
          variant="primary"
          className="max-sm:ml-auto"
          disabled={error !== null}
          // Holding Enter must not send the request over and over.
          onKeyDown={(e) => e.repeat && e.preventDefault()}
          onClick={onSend}
        >
          Send
          <KbdCombo keys={[MOD, '↵']} onPrimary className="max-sm:hidden pointer-coarse:hidden" />
        </Button>
      )}
    </div>
  )
}

/** Who sends the request, and what that means. */
function SenderNote({ replay }: { replay: Replay }) {
  const { draft, sender, edited, withCookies, setWithCookies } = replay
  const host = URL.canParse(draft.url) ? new URL(draft.url).host : ''
  const source = defaultStreamLabel()
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {sender === 'page' ? (
        <>
          <span>
            Sent from this page
            {edited && senderOf(false) !== 'page' && `, because ${source} can’t send edits`}. The server has
            to allow other sites (CORS).
          </span>
          <label className="flex items-center gap-1.5">
            <Checkbox
              checked={withCookies}
              onCheckedChange={(checked) => setWithCookies(checked === true)}
              aria-label="Send cookies"
            />
            Send this browser’s cookies
          </label>
        </>
      ) : (
        <span>Sent by {source}.</span>
      )}
      {!isReadOnly(draft.method) && (
        <span className="flex items-center gap-1.5">
          <TriangleAlert className="size-3.5 shrink-0 text-warning" />A real {draft.method}, which can change
          data{host && ` on ${host}`}.
        </span>
      )}
    </div>
  )
}

function ReplayContent({ entry }: { entry: Entry }) {
  const replay = useReplay(entry)
  const { draft, edited, reset } = replay
  // Only one fits on a narrow screen.
  const [pane, setPane] = useState<'request' | 'response'>(replay.shown ? 'response' : 'request')
  const error = urlError(draft.url.trim())

  const send = () => {
    if (error) return
    setPane('response')
    void replay.send()
  }
  useKeyPress({ 'Mod+Enter': (e) => !e.repeat && send() })

  return (
    <>
      <DialogHeader className="flex-row items-center gap-1 py-3">
        <DialogTitle className="mr-auto">Edit and resend</DialogTitle>
        <DialogDescription className="sr-only">
          Change request #{entry.id + 1} and send it to see how the response differs
        </DialogDescription>
        {edited && (
          <Button variant="ghost" size="sm" onClick={reset}>
            Undo all edits
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm">
              Copy as <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {SNIPPET_FORMATS.map((format) => (
              <DropdownMenuItem
                key={format.id}
                onSelect={() =>
                  copySnippet({ ...entry.raw, request: toRequest(draft, entry.raw.request) }, format)
                }
              >
                {format.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </DialogHeader>

      <div className="flex shrink-0 flex-col gap-2 border-b px-5 py-3">
        <RequestLine replay={replay} error={error} onSend={send} />
        {error ? <p className="text-xs text-danger">{error}</p> : <SenderNote replay={replay} />}
        <SegmentedControl
          type="single"
          value={pane}
          onValueChange={(value) => value && setPane(value as typeof pane)}
          aria-label="Show"
          className="self-start md:hidden"
        >
          <SegmentedItem value="request">Request</SegmentedItem>
          <SegmentedItem value="response">Response</SegmentedItem>
        </SegmentedControl>
      </div>

      <div className="grid min-h-0 flex-1 md:grid-cols-2 md:divide-x">
        <section
          aria-label="Request"
          className={cn('flex min-h-0 min-w-0 flex-col', pane !== 'request' && 'max-md:hidden')}
        >
          <RequestEditor entry={entry} replay={replay} />
        </section>
        <section
          aria-label="Response"
          className={cn('flex min-h-0 min-w-0 flex-col', pane !== 'response' && 'max-md:hidden')}
        >
          <ResponsePane entry={entry} replay={replay} />
        </section>
      </div>
    </>
  )
}

export function ReplayDialog() {
  const { open, shown } = useDialog('replay')
  const closeDialog = useAppStore((s) => s.closeDialog)
  const entry = useAppStore((s) => (shown ? selectEntryMap(s).get(shown.entryId) : undefined))

  return (
    <Dialog open={open && !!entry} onOpenChange={(next) => !next && closeDialog()}>
      <DialogContent full>{entry && <ReplayContent key={entry.id} entry={entry} />}</DialogContent>
    </Dialog>
  )
}
