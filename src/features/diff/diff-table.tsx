import { useVirtualizer } from '@tanstack/react-virtual'
import { ArrowDown, ArrowUp, UnfoldVertical } from 'lucide-react'
import { useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import type { Language } from '@/har/body'
import { pathToLine } from '@/har/json'
import { useKeyPress } from '@/hooks/use-key-press'
import { cn } from '@/lib/cn'
import type { TextRange } from '@/lib/diff'
import { formatNumber, pluralize } from '@/lib/format'
import { childPath } from '../inspector/response/json-paths'
import { CodeLine } from './code-line'
import { changedWords, type DiffRow, type FoldRow, type LineRow, type TextComparison } from './diff-rows'

const LINE_HEIGHT = 20
const FOLD_HEIGHT = 28

type Side = 'a' | 'b'

const TONES = {
  a: { sign: '−', line: 'bg-danger/8', number: 'bg-danger/14 text-danger', mark: 'rounded-xs bg-danger/28' },
  b: {
    sign: '+',
    line: 'bg-success/8',
    number: 'bg-success/14 text-success',
    mark: 'rounded-xs bg-success/28',
  },
}

interface CellProps {
  side: Side
  /** Undefined when this side has no line to show next to the other. */
  text: string | undefined
  changed: boolean
  language: Language
  marks?: readonly TextRange[]
}

function LineNumber({ side, line, changed }: { side: Side; line: number; changed: boolean }) {
  return (
    <span
      className={cn(
        'pr-2 text-right text-subtle-foreground tabular select-none',
        changed && (line < 0 ? 'bg-muted/50' : TONES[side].number),
      )}
    >
      {line >= 0 && line + 1}
    </span>
  )
}

function LineText({ side, text, changed, language, marks }: CellProps) {
  if (text === undefined) return <span className="bg-muted/50" />
  const Element = !changed ? 'span' : side === 'a' ? 'del' : 'ins'
  return (
    <Element data-side={side} className={cn('flex min-w-0 no-underline', changed && TONES[side].line)}>
      <span className="w-5 shrink-0 text-center text-subtle-foreground select-none">
        {changed && TONES[side].sign}
      </span>
      <span className="min-w-0 flex-1 pr-3 wrap-anywhere whitespace-pre-wrap">
        <CodeLine text={text} language={language} marks={marks} markClassName={TONES[side].mark} />
      </span>
    </Element>
  )
}

interface LineProps {
  row: LineRow
  comparison: TextComparison
  languages: readonly [Language, Language]
  stacked: boolean
}

function Line({ row, comparison, languages, stacked }: LineProps) {
  const { changed, show } = row
  const words = changedWords(comparison, row)
  const textA = comparison.a[row.a]
  const textB = comparison.b[row.b]

  if (stacked) {
    const side = show === 'a' ? 'a' : 'b'
    return (
      <div className="grid grid-cols-[var(--gutter)_var(--gutter)_minmax(0,1fr)]">
        <LineNumber side={side} line={show === 'b' ? -1 : row.a} changed={changed} />
        <LineNumber side={side} line={show === 'a' ? -1 : row.b} changed={changed} />
        <LineText
          side={side}
          text={side === 'a' ? textA : textB}
          changed={changed}
          language={languages[side === 'a' ? 0 : 1]}
          marks={words?.[side]}
        />
      </div>
    )
  }
  return (
    <div className="grid grid-cols-[var(--gutter)_minmax(0,1fr)_var(--gutter)_minmax(0,1fr)]">
      <LineNumber side="a" line={row.a} changed={changed} />
      <LineText side="a" text={textA} changed={changed} language={languages[0]} marks={words?.a} />
      <LineNumber side="b" line={row.b} changed={changed} />
      <LineText side="b" text={textB} changed={changed} language={languages[1]} marks={words?.b} />
    </div>
  )
}

/** Where in the JSON the lines after a fold are, for example `$.products[3]`. */
function Place({ lines, at }: { lines: readonly string[]; at: number }) {
  const path = pathToLine(lines, at)
  if (!path.length) return null
  return <span className="truncate font-mono">{path.reduce(childPath, '$') as string}</span>
}

function Fold({
  row,
  comparison,
  json,
  onOpen,
}: {
  row: FoldRow
  comparison: TextComparison
  json: boolean
  onOpen: () => void
}) {
  const next = row.b + row.count
  return (
    <button
      type="button"
      onClick={onOpen}
      style={{ height: FOLD_HEIGHT }}
      className="flex w-full items-center gap-3 border-y border-border/60 bg-muted/40 px-3 text-left font-sans text-xs text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:bg-muted focus-visible:text-foreground"
    >
      <UnfoldVertical className="size-3.5 shrink-0" />
      <span className="shrink-0">{pluralize(row.count, 'unchanged line')}</span>
      {json && next < comparison.b.length && <Place lines={comparison.b} at={next} />}
    </button>
  )
}

interface DiffTableProps {
  comparison: TextComparison
  rows: readonly DiffRow[]
  /** The row at which each change starts. */
  starts: readonly number[]
  languages: readonly [Language, Language]
  stacked: boolean
  onOpenFold: (fold: FoldRow) => void
  /** Controls to show left and right of the ones for stepping through the changes. */
  options: ReactNode
  actions: ReactNode
}

/** The compared texts, drawing only the rows in view, with controls to step through the changes. */
export function DiffTable(props: DiffTableProps) {
  const { comparison, rows, starts, languages, stacked, onOpenFold, options, actions } = props
  const scrollRef = useRef<HTMLDivElement>(null)
  const [current, setCurrent] = useState(-1)
  const json = languages[0] === 'json' && languages[1] === 'json'

  // TanStack Virtual is opaque to the React Compiler, which therefore skips this component.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => (rows[index]?.type === 'fold' ? FOLD_HEIGHT : LINE_HEIGHT),
    overscan: 20,
  })

  const goTo = (change: number) => {
    const row = starts[change]
    if (row === undefined) return
    setCurrent(change)
    // Leaves the lines above it in view, which often say what the change is part of.
    virtualizer.scrollToIndex(Math.max(0, row - 3), { align: 'start' })
  }

  useKeyPress({ n: () => goTo(current + 1), p: () => goTo(current - 1) })

  /** Keeps a selection to the side it started on, so copying doesn't mix both texts. */
  const onMouseDown = (e: MouseEvent<HTMLElement>) => {
    const side = (e.target as HTMLElement).closest<HTMLElement>('[data-side]')?.dataset.side
    e.currentTarget.dataset.selecting = side ?? ''
  }

  const digits = String(Math.max(comparison.a.length, comparison.b.length)).length
  const items = virtualizer.getVirtualItems()

  return (
    <>
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-1 gap-y-0.5 border-b px-3 py-1.5 sm:px-5">
        {options}
        <span className="ml-auto px-1 text-xs text-muted-foreground tabular" aria-live="polite">
          {current >= 0 && `${formatNumber(current + 1)} of `}
          {pluralize(starts.length, 'change')}
        </span>
        <Tooltip content="Previous change" shortcut={['P']}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Previous change"
            disabled={current <= 0}
            onClick={() => goTo(current - 1)}
          >
            <ArrowUp />
          </Button>
        </Tooltip>
        <Tooltip content="Next change" shortcut={['N']}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Next change"
            disabled={current >= starts.length - 1}
            onClick={() => goTo(current + 1)}
          >
            <ArrowDown />
          </Button>
        </Tooltip>
        {actions}
      </div>
      <div
        ref={scrollRef}
        tabIndex={0}
        role="group"
        aria-label="Compared text"
        onMouseDown={onMouseDown}
        className={cn(
          'min-h-0 flex-1 overflow-y-auto font-mono text-xs leading-5 outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset',
          !stacked &&
            'data-[selecting=b]:**:data-[side=a]:select-none data-[selecting=a]:**:data-[side=b]:select-none',
        )}
      >
        <div
          className="relative"
          style={
            { height: virtualizer.getTotalSize(), '--gutter': `calc(${digits}ch + 1.25rem)` } as CSSProperties
          }
        >
          <div
            className="absolute inset-x-0 top-0"
            style={{ transform: `translateY(${items[0]?.start ?? 0}px)` }}
          >
            {items.map(({ index }) => {
              const row = rows[index]!
              return (
                <div
                  key={index}
                  ref={virtualizer.measureElement}
                  data-index={index}
                  className={cn(index === starts[current] && 'shadow-[inset_3px_0_var(--color-primary)]')}
                >
                  {row.type === 'fold' ? (
                    <Fold row={row} comparison={comparison} json={json} onOpen={() => onOpenFold(row)} />
                  ) : (
                    <Line row={row} comparison={comparison} languages={languages} stacked={stacked} />
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </>
  )
}
