import type { Hint } from '@/har/decode'
import { Highlight } from './highlight'

const LABELS: Record<Hint['kind'], string> = { url: 'decoded', base64: 'base64' }

/** What a value stands for, below the value. */
export function ValueHint({ hint }: { hint: Hint }) {
  return (
    <span className="mt-0.5 block text-subtle-foreground">
      <span className="mr-1 rounded-sm bg-muted px-1 font-sans text-2xs">{LABELS[hint.kind]}</span>
      <Highlight text={hint.text} />
    </span>
  )
}
