import { KeyRound } from 'lucide-react'
import { TokenList } from '@/components/token-list'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { findTokens, MOST_TOKENS } from '@/har/jwt'
import { pluralize } from '@/lib/format'

/** Opens the tokens that a body has, for the usual case of one that has none: nothing. */
export function TokensButton({ text, sentAt }: { text: string; sentAt: number }) {
  const tokens = findTokens(text)
  if (!tokens.length) return null
  const label = pluralize(tokens.length, 'token')
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 px-1.5" aria-label={label}>
          <KeyRound /> <span className="hidden @md:inline">{label}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={label}
        className="max-h-(--radix-popover-content-available-height) w-md max-w-[calc(100vw-1rem)] overflow-y-auto text-xs"
      >
        <p className="mb-1 font-medium">
          {tokens.length === MOST_TOKENS
            ? `The first ${label} in this response`
            : `${label} in this response`}
        </p>
        <TokenList tokens={tokens} sentAt={sentAt} />
      </PopoverContent>
    </Popover>
  )
}
