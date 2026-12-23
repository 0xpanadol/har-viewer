import { ChevronRight, EyeOff } from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { useState, type ReactNode } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import type { FacetOption } from '@/har/facets'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'
import { ALT } from '@/lib/platform'

interface FacetSectionProps {
  title: string
  activeCount?: number
  onClear?: () => void
  defaultOpen?: boolean
  children: ReactNode
}

export function FacetSection({
  title,
  activeCount = 0,
  onClear,
  defaultOpen = true,
  children,
}: FacetSectionProps) {
  return (
    <Collapsible.Root defaultOpen={defaultOpen} className="group/facet border-b px-2 py-1.5">
      <div className="flex h-7 items-center">
        <Collapsible.Trigger className="flex h-full flex-1 cursor-default items-center gap-1.5 rounded-md px-1.5 text-xs font-medium text-muted-foreground outline-none select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40">
          <ChevronRight className="size-3.5 transition-transform group-data-[state=open]/facet:rotate-90" />
          {title}
          {activeCount > 0 && (
            <span className="rounded bg-primary/12 px-1 text-2xs text-primary tabular">{activeCount}</span>
          )}
        </Collapsible.Trigger>
        {activeCount > 0 && onClear && (
          <button
            type="button"
            onClick={onClear}
            className="rounded px-1.5 text-2xs text-subtle-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            Clear
          </button>
        )}
      </div>
      <Collapsible.Content className="pt-0.5">{children}</Collapsible.Content>
    </Collapsible.Root>
  )
}

interface FacetListProps<Option extends FacetOption> {
  options: readonly Option[]
  selected: readonly string[]
  hidden?: readonly string[]
  onToggle: (value: Option['value']) => void
  onOnly: (value: Option['value']) => void
  /** Missing when values can't be hidden. */
  onHide?: (value: Option['value']) => void
  renderLabel?: (option: Option) => ReactNode
  /** What to call a value whose own text says little. */
  nameOf?: (option: Option) => string
  /** Collapse long lists behind "Show all". */
  limit?: number
}

const action =
  'rounded px-1 py-0.5 text-2xs font-medium text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40'

/** Faded rather than hidden, so that the keyboard can still reach them. */
const revealed = 'pointer-fine:opacity-0 group-hover/opt:opacity-100 focus-visible:opacity-100'

export function FacetList<Option extends FacetOption>({
  options,
  selected,
  hidden = [],
  onToggle,
  onOnly,
  onHide,
  renderLabel,
  nameOf,
  limit,
}: FacetListProps<Option>) {
  const [expanded, setExpanded] = useState(false)
  const shown = limit && !expanded ? options.slice(0, limit) : options

  return (
    <ul className="flex flex-col">
      {shown.map((option) => {
        const { value } = option
        const name = nameOf?.(option) ?? (value || '(none)')
        const checked = selected.includes(value)
        const isHidden = hidden.includes(value)
        return (
          <li key={value} className="group/opt relative flex items-center rounded-md hover:bg-muted">
            <label
              className="flex h-7 min-w-0 flex-1 cursor-default items-center gap-2 px-1.5 text-xs select-none"
              onClick={(e) => {
                if (!e.altKey || !onHide) return
                e.preventDefault()
                onHide(value)
              }}
            >
              <Checkbox checked={checked} onCheckedChange={() => onToggle(value)} />
              <span
                className={cn(
                  'min-w-0 flex-1 truncate',
                  checked ? 'text-foreground' : 'text-muted-foreground',
                  isHidden && 'text-subtle-foreground line-through decoration-danger',
                )}
              >
                {renderLabel ? renderLabel(option) : name}
              </span>
              <span
                className={cn(
                  'text-2xs text-subtle-foreground tabular group-hover/opt:opacity-0 group-has-[button:focus-visible]/opt:opacity-0',
                  isHidden && 'pointer-fine:opacity-0',
                )}
              >
                {formatNumber(option.count)}
              </span>
            </label>
            {/* On hover, except on touch screens, where they take a place of their own. */}
            <div className="flex items-center rounded-md group-hover/opt:bg-muted pointer-fine:absolute pointer-fine:right-0.5">
              <button
                type="button"
                onClick={() => onOnly(value)}
                className={cn(action, revealed)}
                aria-label={`Show only ${name}`}
              >
                Only
              </button>
              {onHide && (
                <button
                  type="button"
                  onClick={() => onHide(value)}
                  className={cn(action, isHidden ? 'text-danger' : revealed)}
                  aria-label={`Hide ${name}`}
                  aria-pressed={isHidden}
                  title={isHidden ? 'Show again' : `Hide (${ALT}-click the row)`}
                >
                  <EyeOff className="size-3.5" />
                </button>
              )}
            </div>
          </li>
        )
      })}
      {limit !== undefined && options.length > limit && (
        <li>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="h-7 w-full rounded-md px-1.5 text-left text-xs text-primary outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            {expanded ? 'Show less' : `Show all ${options.length}`}
          </button>
        </li>
      )}
    </ul>
  )
}
