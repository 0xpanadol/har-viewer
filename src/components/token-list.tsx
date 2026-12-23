import { ChevronRight, Copy } from 'lucide-react'
import { useState } from 'react'
import { timeFromSending, tokenState, validityText, type Token, type TokenTimes } from '@/har/jwt'
import { prepareSource } from '@/har/source'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { formatTimestamp } from '@/lib/format'
import { Code, CodeScroller } from './code-block'
import { CopyButton } from './copy-button'
import { matchesQuery, useFindQuery } from './find-query'
import { Highlight } from './highlight'
import { Button } from './ui/button'

const TIMES: ReadonlyArray<[keyof TokenTimes, string]> = [
  ['signedIn', 'Signed in'],
  ['issued', 'Issued'],
  ['starts', 'Valid from'],
  ['expires', 'Expires'],
]

function Times({ times, sentAt }: { times: TokenTimes; sentAt: number }) {
  const known = TIMES.flatMap(([key, label]) => {
    const time = times[key]
    return time === undefined ? [] : [{ label, time }]
  })
  if (!known.length) return null
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 px-2.5 py-2">
      {known.map(({ label, time }) => (
        <div key={label} className="col-span-2 grid grid-cols-subgrid">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="tabular">
            {formatTimestamp(time)}
            {sentAt > 0 && <span className="text-subtle-foreground"> · {timeFromSending(time, sentAt)}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Part({ title, json }: { title: string; json: string }) {
  return (
    <div className="px-2.5 py-1.5">
      <div className="flex h-6 items-center justify-between font-medium">
        {title}
        <CopyButton value={json} label={`Copy ${title.toLowerCase()}`} />
      </div>
      <CodeScroller className="max-h-96 leading-relaxed">
        <Code source={prepareSource({ text: json, language: 'json', layout: 'original' })} />
      </CodeScroller>
    </div>
  )
}

function TokenDetails({ token, sentAt }: { token: Token; sentAt: number }) {
  const { header, claims, isEncrypted, isSigned, times } = token
  return (
    <div className="my-1 divide-y rounded-md border bg-background font-sans wrap-anywhere">
      <Times times={times} sentAt={sentAt} />
      {claims && <Part title="Claims" json={claims} />}
      <Part title="Header" json={header} />
      <div className="flex items-center justify-between gap-3 py-1.5 pr-1.5 pl-2.5 text-muted-foreground">
        {isEncrypted
          ? 'The claims are encrypted. Reading them takes the key of whoever the token is for.'
          : isSigned
            ? 'Whether the signature is right isn’t checked. That takes a key.'
            : 'This token isn’t signed, so anybody could have made it.'}
        <Button variant="ghost" size="xs" onClick={() => copyText(token.text, 'Token copied')}>
          <Copy /> Copy token
        </Button>
      </div>
    </div>
  )
}

interface TokenItemProps {
  token: Token
  /** Zero if it isn't known. */
  sentAt: number
  /** Where the line goes that is there before the user opens the token. */
  lineClassName?: string
}

function TokenItem({ token, sentAt, lineClassName }: TokenItemProps) {
  const { name, header, claims, subject, isEncrypted, isSigned } = token
  const query = useFindQuery()
  const [chosen, setChosen] = useState<boolean | null>(null)
  const open = chosen ?? (matchesQuery(header, query) || matchesQuery(claims ?? '', query))
  const isUsable = tokenState(token, sentAt) === 'valid'

  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setChosen(!open)}
        className={cn(
          'flex items-start gap-1 rounded-sm py-1 text-left font-sans text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
          lineClassName,
        )}
      >
        <ChevronRight className={cn('mt-0.5 size-3 shrink-0 transition-transform', open && 'rotate-90')} />
        <span className="min-w-0 wrap-anywhere">
          <span className="mr-1 rounded-sm bg-muted px-1 text-2xs text-muted-foreground">JWT</span>
          {name && (
            <>
              <span className="font-mono">
                <Highlight text={name} />
              </span>
              {' · '}
            </>
          )}
          {subject && (
            <>
              <Highlight text={subject} />
              {' · '}
            </>
          )}
          <span className={isUsable ? undefined : 'text-danger'}>{validityText(token, sentAt)}</span>
          {!isSigned && !isEncrypted && <span className="text-warning"> · not signed</span>}
        </span>
      </button>
      {open && <TokenDetails token={token} sentAt={sentAt} />}
    </li>
  )
}

interface TokenListProps {
  tokens: readonly Token[]
  sentAt: number
  lineClassName?: string
}

/** Who tokens are for and until when, with all that is in them on a click. */
export function TokenList({ tokens, ...props }: TokenListProps) {
  return (
    <ul>
      {tokens.map((token) => (
        <TokenItem key={token.text} token={token} {...props} />
      ))}
    </ul>
  )
}
