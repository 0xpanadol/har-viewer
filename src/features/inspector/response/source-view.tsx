import { ChevronRight } from 'lucide-react'
import {
  Fragment,
  memo,
  use,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useRef,
  type ClipboardEvent,
  type CSSProperties,
  type RefObject,
} from 'react'
import { CodeText } from '@/components/code-text'
import { MIN_QUERY, OwnMatchesContext, useFindQuery } from '@/components/find-query'
import { childCount } from '@/har/json-lines'
import type { Source } from '@/har/source'
import { useElementWidth } from '@/hooks/use-element-size'
import { cn } from '@/lib/cn'
import { layoutBlocks, piecesOf, type Layout } from '@/lib/code/blocks'
import { findMatches, NO_MATCHES, type Matches } from '@/lib/code/find'
import { foldsAround, textStart } from '@/lib/code/folds'
import { createRuler } from '@/lib/code/rows'
import { formatNumber, pluralize } from '@/lib/format'
import { isModKey } from '@/lib/platform'
import { lastUpTo } from '@/lib/search-sorted'
import { selectedText, selectPieces } from './text-selection'
import { useBlocks, type Place } from './use-blocks'
import type { Folding } from './use-folds'

/** Browsers can't scroll through elements that are much higher than this many rows. */
const MAX_ROWS = 800_000
/** Even without wrapping there is an end to how wide a row gets. */
const UNWRAPPED_COLUMNS = 2000
const MIN_COLUMNS = 20
/** Next to the text, in pixels, as well as left of the line numbers. */
const MARGIN = 12
const FOLD_WIDTH = 20
const PROBE_LENGTH = 100

/** What is folded away has to leave as many rows as the layout has. It can always be opened to see the rest. */
const ONE_ROW = 'min-w-0 overflow-hidden text-ellipsis whitespace-pre'

/** Only code has something to fold, and only when it isn't on a single line. */
const canFold = (source: Source) => source.folds.ends.length > 0

interface BlockProps {
  source: Source
  layout: Layout
  index: number
  matches: Matches
  /** The match to make stand out, or -1 when it isn't in this block. */
  active: number
  lineNumbers: boolean
  /** The line to make stand out, or -1. */
  picked: number
  onToggleFold: (line: number) => void
  /** The line that the button has to get the focus back for, once it is drawn again. */
  toggledRef: RefObject<number>
}

type FoldProps = Pick<BlockProps, 'source' | 'onToggleFold'> & { line: number }

function FoldButton({
  line,
  isFolded,
  onToggleFold,
  toggledRef,
}: Omit<FoldProps, 'source'> & Pick<BlockProps, 'toggledRef'> & { isFolded: boolean }) {
  return (
    <button
      type="button"
      ref={(button) => {
        if (!button || toggledRef.current !== line) return
        toggledRef.current = -1
        button.focus({ preventScroll: true })
      }}
      aria-expanded={!isFolded}
      aria-label={`${isFolded ? 'Expand' : 'Collapse'} line ${formatNumber(line + 1)}`}
      onClick={() => onToggleFold(line)}
      className="grid size-5 place-items-center rounded text-subtle-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset"
    >
      <ChevronRight className={cn('size-3', !isFolded && 'rotate-90')} />
    </button>
  )
}

interface FoldedLinesProps extends FoldProps, Pick<BlockProps, 'matches' | 'active'> {
  last: number
}

/** What follows a folded line: how much is hidden, and the line that closes it. */
function FoldedLines({ source, line, last, matches, active, onToggleFold }: FoldedLinesProps) {
  const isClosed = source.folds.closed[line] === 1
  const lastHidden = isClosed ? last - 1 : last
  const isList = source.text[source.lines[line + 1]! - 2] === '['
  // Otherwise there can be anything on a line.
  const isJson = source.language === 'json' && source.formatted
  return (
    <>
      <button
        type="button"
        onClick={() => onToggleFold(line)}
        className="mx-1 shrink-0 self-center rounded bg-muted px-1 font-sans text-2xs/4 text-muted-foreground outline-none select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        {isJson
          ? pluralize(childCount(source, line, lastHidden), isList ? 'item' : 'key')
          : `… ${pluralize(lastHidden - line, 'line')}`}
      </button>
      {isClosed && (
        <span data-offset={textStart(source, last)} className={cn(ONE_ROW, 'shrink-9999')}>
          <CodeText
            source={source}
            start={textStart(source, last)}
            end={source.lines[last + 1]! - 1}
            matches={matches}
            active={active}
          />
        </span>
      )}
    </>
  )
}

const Block = memo(function Block(props: BlockProps) {
  const { source, layout, index, matches, active, lineNumbers, picked, onToggleFold, toggledRef } = props
  return piecesOf(layout, source, index).map(({ line, rows }) => {
    const isStart = rows[0]!.start === source.lines[line]
    const isEnd = rows.at(-1)!.end === source.lines[line + 1]! - 1
    const lastFolded = layout.folded.get(line)
    return (
      <div
        key={line}
        data-line={line}
        className={cn('flex', line === picked ? 'bg-selection' : 'hover:bg-muted/40')}
      >
        <span className="w-(--numbers) shrink-0 text-right text-subtle-foreground tabular select-none">
          {lineNumbers && isStart && line + 1}
        </span>
        <span className="w-(--folds) shrink-0 select-none">
          {isStart && source.folds.ends[line] ? (
            <FoldButton
              line={line}
              isFolded={lastFolded !== undefined}
              onToggleFold={onToggleFold}
              toggledRef={toggledRef}
            />
          ) : null}
        </span>
        <div className="min-h-5 max-w-(--text) wrap-anywhere whitespace-break-spaces [tab-size:4]">
          {rows.map(({ start, end, indent }, i) => {
            const isFolded = lastFolded !== undefined && isEnd && i === rows.length - 1
            const text = (
              <span
                data-offset={start}
                className={isFolded ? ONE_ROW : undefined}
                style={indent ? { paddingLeft: `calc(${indent} * var(--char))` } : undefined}
              >
                <CodeText source={source} start={start} end={end} matches={matches} active={active} />
              </span>
            )
            return (
              <Fragment key={start}>
                {i > 0 && <br />}
                {isFolded ? (
                  <span className="flex">
                    {text}
                    <FoldedLines
                      source={source}
                      line={line}
                      last={lastFolded}
                      matches={matches}
                      active={active}
                      onToggleFold={onToggleFold}
                    />
                  </span>
                ) : (
                  text
                )}
              </Fragment>
            )
          })}
        </div>
      </div>
    )
  })
})

interface BlocksProps extends Omit<BlockProps, 'index' | 'onToggleFold' | 'toggledRef'> {
  folds: Folding
  scrollRef: RefObject<HTMLElement | null>
  placeRef: RefObject<Place>
  /** What was searched for, and which match of it is the active one. */
  search: string
  /** The search whose active match was brought into view last. */
  revealedRef: RefObject<string>
  toggledRef: RefObject<number>
  minWidth: number
}

/** Has to be replaced, by giving it another key, when the layout changes. */
function Blocks({
  folds,
  scrollRef,
  placeRef,
  search,
  revealedRef,
  toggledRef,
  minWidth,
  ...props
}: BlocksProps) {
  const { source, layout, matches, active } = props
  const { items, height, measure, reveal, drawEnds } = useBlocks(source, layout, scrollRef, placeRef)
  const activeStart = matches.starts[active] ?? Infinity
  const activeEnd = matches.ends[active] ?? -1

  // Not when only the layout has changed: that keeps what is in view.
  const revealActive = useEffectEvent(() => {
    if (revealedRef.current === search) return
    const hiddenIn = activeEnd < 0 ? [] : foldsAround(layout.folded, lastUpTo(source.lines, activeStart))
    // Comes back here once it is laid out anew.
    if (hiddenIn.length) return folds.open(hiddenIn)
    revealedRef.current = search
    if (activeEnd >= 0) reveal(activeStart)
  })
  useEffect(() => revealActive(), [search])

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (!isModKey(e) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'a') return
    e.preventDefault()
    drawEnds()
    selectPieces(scrollRef.current!)
  })
  useEffect(() => {
    const el = scrollRef.current
    el?.addEventListener('keydown', onKeyDown)
    return () => el?.removeEventListener('keydown', onKeyDown)
  }, [scrollRef])

  const onToggleFold = (line: number) => {
    toggledRef.current = line
    folds.toggle(line)
  }

  return (
    <div className="relative" style={{ height, minWidth }}>
      {items.map(({ index, start }) => {
        const isActive = activeStart < layout.starts[index + 1]! && activeEnd > layout.starts[index]!
        return (
          <div
            key={index}
            ref={measure}
            data-index={index}
            className="absolute top-0 left-0 w-max min-w-full"
            style={{ transform: `translateY(${start}px)` }}
          >
            <Block
              {...props}
              index={index}
              active={isActive ? active : -1}
              onToggleFold={onToggleFold}
              toggledRef={toggledRef}
            />
          </div>
        )
      })}
    </div>
  )
}

interface SourceViewProps {
  source: Source
  label: string
  wrap: boolean
  lineNumbers: boolean
  folds: Folding
  /** The line to make stand out, if any. */
  picked?: number
}

/** Text in its colors. Only draws the part in view, so that the length of it makes no difference. */
export function SourceView({ source, label, wrap, lineNumbers, folds, picked = -1 }: SourceViewProps) {
  const { text, lines, formatted } = source
  const scrollRef = useRef<HTMLDivElement>(null)
  const charRef = useRef<HTMLSpanElement>(null)
  const wideCharRef = useRef<HTMLSpanElement>(null)
  const placeRef = useRef<Place>({ source, offset: 0, above: 0 })
  const revealedRef = useRef('')
  const toggledRef = useRef(-1)

  const width = useElementWidth(scrollRef)
  const charWidth = useElementWidth(charRef) / PROBE_LENGTH
  const wideCharWidth = useElementWidth(wideCharRef) / PROBE_LENGTH
  const numbersWidth = lineNumbers ? String(lines.length - 1).length * charWidth + MARGIN : 0
  const foldsWidth = canFold(source) ? FOLD_WIDTH : MARGIN
  const gutter = numbersWidth + foldsWidth
  const fitting = Math.max(MIN_COLUMNS, Math.floor((width - gutter - MARGIN) / charWidth))
  const columns = wrap ? fitting : UNWRAPPED_COLUMNS
  const isMeasured = width > 0 && charWidth > 0 && wideCharWidth > 0
  const ruler = isMeasured ? createRuler(source, wideCharWidth / charWidth) : null
  const layout = ruler && layoutBlocks(source, ruler, columns, { maxRows: MAX_ROWS, folded: folds.folded })
  const end = layout?.starts.at(-1) ?? 0

  const find = use(OwnMatchesContext)
  const query = useDeferredValue(useFindQuery())
  const isFinding = find !== null && query.length >= MIN_QUERY
  const matches = isFinding ? findMatches(text.slice(0, end), query, { loose: formatted }) : NO_MATCHES
  const count = matches.starts.length
  const setCount = find?.setCount
  useEffect(() => setCount?.(count), [setCount, count])
  useEffect(() => () => setCount?.(null), [setCount])

  const onCopy = (e: ClipboardEvent<HTMLElement>) => {
    const selected = selectedText(e.currentTarget)
    if (!selected) return
    e.clipboardData.setData('text/plain', text.slice(...selected))
    e.preventDefault()
  }

  return (
    <div className="flex h-full min-h-0 flex-col font-mono text-xs leading-5">
      <div className="invisible h-0 overflow-hidden whitespace-nowrap" aria-hidden>
        <span ref={charRef} className="inline-block">
          {'0'.repeat(PROBE_LENGTH)}
        </span>
        <span ref={wideCharRef} className="inline-block">
          {'漢'.repeat(PROBE_LENGTH)}
        </span>
      </div>
      <div
        ref={scrollRef}
        tabIndex={0}
        role="group"
        aria-label={label}
        data-scroller=""
        onCopy={onCopy}
        className="min-h-0 flex-1 [scrollbar-gutter:stable] overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset"
        style={
          {
            '--char': `${charWidth}px`,
            '--numbers': `${numbersWidth}px`,
            '--folds': `${foldsWidth}px`,
            // With room for a space at the end of a row, which may be over the edge.
            '--text': `${(columns + 1.5) * charWidth}px`,
          } as CSSProperties
        }
      >
        {layout && (
          <Blocks
            key={`${columns} ${lineNumbers} ${formatted} ${folds.version}`}
            source={source}
            layout={layout}
            scrollRef={scrollRef}
            placeRef={placeRef}
            matches={matches}
            active={find?.active ?? -1}
            search={`${find?.active} ${query}`}
            revealedRef={revealedRef}
            toggledRef={toggledRef}
            folds={folds}
            lineNumbers={lineNumbers}
            picked={picked}
            minWidth={wrap ? 0 : gutter + layout.widest * charWidth + MARGIN}
          />
        )}
      </div>
      {layout && (source.cut || end <= text.length) && (
        <p className="border-t px-3 py-2 font-sans text-muted-foreground">
          Showing the first {formatNumber(lastUpTo(lines, end - 1) + 1)} lines. Download the body to see the
          rest.
        </p>
      )}
    </div>
  )
}
