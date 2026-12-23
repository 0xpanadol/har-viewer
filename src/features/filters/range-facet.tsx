import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/cn'

interface RangeFacetProps {
  min: number | null
  max: number | null
  onChange: (min: number | null, max: number | null) => void
  parse: (input: string) => number | null
  format: (value: number) => string
  presets: ReadonlyArray<{ label: string; min: number }>
  placeholder: [string, string]
}

/** Min/max pair that commits on blur/Enter, plus one-click "at least" presets. */
export function RangeFacet({ min, max, onChange, parse, format, presets, placeholder }: RangeFacetProps) {
  return (
    <div className="flex flex-col gap-2 px-1.5 pb-1">
      <div className="flex items-center gap-1.5">
        <BoundInput
          value={min}
          format={format}
          parse={parse}
          placeholder={placeholder[0]}
          onCommit={(v) => onChange(v, max)}
        />
        <span className="text-subtle-foreground">–</span>
        <BoundInput
          value={max}
          format={format}
          parse={parse}
          placeholder={placeholder[1]}
          onCommit={(v) => onChange(min, v)}
        />
      </div>
      <div className="flex flex-wrap gap-1">
        {presets.map((p) => {
          const active = min === p.min && max === null
          return (
            <button
              key={p.label}
              type="button"
              onClick={() => (active ? onChange(null, null) : onChange(p.min, null))}
              className={cn(
                'h-6 rounded-md border px-2 text-2xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                active
                  ? 'border-primary/40 bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {p.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

interface BoundInputProps {
  value: number | null
  format: (v: number) => string
  parse: (input: string) => number | null
  placeholder: string
  onCommit: (value: number | null) => void
}

function BoundInput({ value, format, parse, placeholder, onCommit }: BoundInputProps) {
  const [shown, setShown] = useState(value)
  /** What is being typed, or null while the field says what applies. */
  const [draft, setDraft] = useState<string | null>(null)
  if (value !== shown) {
    setShown(value)
    setDraft(null)
  }

  const parsed = draft?.trim() ? parse(draft) : null
  const invalid = Boolean(draft?.trim()) && parsed === null
  // Only what was typed counts: "1.5kb" can stand for 1500 bytes, which it wouldn't be read as.
  const commit = () => {
    if (draft === null || invalid) return
    setDraft(null)
    if (parsed !== value) onCommit(parsed)
  }
  return (
    <Input
      value={draft ?? (value === null ? '' : format(value))}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
      aria-label={placeholder}
      placeholder={placeholder}
      aria-invalid={invalid}
      className="h-7 px-2 font-mono text-xs"
    />
  )
}
