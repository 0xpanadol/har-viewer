import { EyeOff, X } from 'lucide-react'
import { MARK_LABELS } from '@/har/annotations'
import { FACET_KINDS, FACET_LABELS, type FacetKind } from '@/har/facets'
import type { FilterCriteria } from '@/har/filter'
import type { Page } from '@/har/pages'
import { cn } from '@/lib/cn'
import { formatBytes, formatDuration, shortenStart } from '@/lib/format'
import { useAppStore } from '@/store'
import { selectPageMap, useCriteria } from '@/store/selectors'

interface Chip {
  key: string
  label: string
  value: string
  /** All of it, when the value is shortened. */
  title?: string
  /** Whether the chip leaves something out instead of narrowing down to it. */
  hidden?: boolean
  clear: () => void
}

function rangeText(min: number | null, max: number | null, format: (n: number) => string) {
  if (min !== null && max !== null) return `${format(min)} – ${format(max)}`
  if (min !== null) return `≥ ${format(min)}`
  return `≤ ${format(max!)}`
}

function listText(kind: FacetKind, values: readonly string[], pages: ReadonlyMap<string, Page>) {
  const names = values.map((value) => (kind === 'pages' && pages.get(value)?.title) || value || '(none)')
  // The end of a URL tells most, and a chip has no room for two of them.
  const [shown, limit] = kind === 'urls' ? [names.map((name) => shortenStart(name, 28)), 1] : [names, 2]
  const more = shown.length > limit ? ` +${shown.length - limit}` : ''
  return { value: shown.slice(0, limit).join(', ') + more, title: names.join('\n') }
}

function buildChips(c: FilterCriteria, pages: ReadonlyMap<string, Page>): Chip[] {
  const s = useAppStore.getState
  const chips: Chip[] = []
  for (const kind of FACET_KINDS) {
    // The bar above shows these.
    if (kind === 'kinds') continue
    const label = FACET_LABELS[kind]
    const { [kind]: picked, hidden } = c
    if (picked.length) {
      chips.push({ key: kind, label, ...listText(kind, picked, pages), clear: () => s().setPicked(kind, []) })
    }
    if (hidden[kind]) {
      chips.push({
        key: `hidden-${kind}`,
        label,
        ...listText(kind, hidden[kind], pages),
        hidden: true,
        clear: () => s().setHidden(kind, []),
      })
    }
  }
  if (c.marks.length) {
    chips.push({
      key: 'marks',
      label: 'Marked',
      value: c.marks.map((mark) => MARK_LABELS[mark]).join(', '),
      clear: () => s().setMarks([]),
    })
  }
  if (c.minTime !== null || c.maxTime !== null) {
    chips.push({
      key: 'time',
      label: 'Duration',
      value: rangeText(c.minTime, c.maxTime, formatDuration),
      clear: () => s().setTimeRange(null, null),
    })
  }
  if (c.minSize !== null || c.maxSize !== null) {
    chips.push({
      key: 'size',
      label: 'Size',
      value: rangeText(c.minSize, c.maxSize, formatBytes),
      clear: () => s().setSizeRange(null, null),
    })
  }
  if (c.timeWindow) {
    chips.push({
      key: 'window',
      label: 'Started',
      value: `${formatDuration(c.timeWindow[0])} – ${formatDuration(c.timeWindow[1])}`,
      clear: () => s().setTimeWindow(null),
    })
  }
  return chips
}

/** Removable summary of active facet filters (the query stays visible in the search field). */
export function ActiveFilters() {
  const chips = buildChips(useCriteria(), useAppStore(selectPageMap))
  const reset = useAppStore((s) => s.resetFilters)
  if (!chips.length) return null

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chips.map((chip) => (
        <span
          key={chip.key}
          title={chip.title}
          className="inline-flex h-6 items-center gap-1 rounded-md border bg-background pr-0.5 pl-2 text-xs"
        >
          {chip.hidden && <EyeOff className="size-3 text-danger" aria-label="Hidden" />}
          <span className="text-muted-foreground">{chip.label}</span>
          <span
            className={cn(
              'max-w-56 truncate font-medium',
              chip.hidden && 'line-through decoration-danger/60',
            )}
          >
            {chip.value}
          </span>
          <button
            type="button"
            onClick={chip.clear}
            aria-label={chip.hidden ? `Show hidden ${chip.label} again` : `Remove ${chip.label} filter`}
            className="grid size-5 place-items-center rounded text-subtle-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={reset}
        className="h-6 rounded-md px-1.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        Clear all
      </button>
    </div>
  )
}
