import { ArrowDownAZ, Columns2, Equal, LoaderCircle, Rows2, UnfoldVertical } from 'lucide-react'
import { useState } from 'react'
import { CopyButton } from '@/components/copy-button'
import { EmptyState } from '@/components/ui/empty-state'
import { SegmentedControl, SegmentedItem, Toggle } from '@/components/ui/tabs'
import { Tooltip } from '@/components/ui/tooltip'
import { comparableSources, type Body } from '@/har/body'
import type { Source } from '@/har/source'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useSource } from '@/hooks/use-source'
import { formatPatch, type Change } from '@/lib/diff'
import { formatNumber } from '@/lib/format'
import { useAppStore } from '@/store'
import type { DiffLayout } from '@/store/ui-slice'
import { buildRows, compareLines } from './diff-rows'
import { DiffTable } from './diff-table'

export interface TextSide extends Body {
  name: string
}

const linesOf = ({ text }: Source) => (text ? text.split('\n') : [])

const TOOLBAR = 'flex min-h-11 shrink-0 items-center gap-1 border-b px-3 sm:px-5'

const lineCount = (changes: readonly Change[], start: 'aStart' | 'bStart', end: 'aEnd' | 'bEnd') =>
  changes.reduce((sum, change) => sum + change[end] - change[start], 0)

/** Two different texts, line by line. */
export function TextDiff({ before, after }: { before: TextSide; after: TextSide }) {
  const preferredLayout = useAppStore((s) => s.diffLayout)
  const setLayout = useAppStore((s) => s.setDiffLayout)
  const wide = useMediaQuery('(min-width: 768px)')
  const layout = wide ? preferredLayout : 'stacked'
  const [sorted, setSorted] = useState(false)
  const [open, setOpen] = useState<ReadonlySet<number> | 'all'>(new Set())

  const [requestA, requestB] = comparableSources([before, after], { sorted })
  const json = requestA.language === 'json' && requestB.language === 'json'
  const sideA = useSource(requestA)
  const sideB = useSource(requestB)
  const sources =
    sideA.source && !sideA.pending && sideB.source && !sideB.pending
      ? ([sideA.source, sideB.source] as const)
      : null
  const comparison = sources && compareLines(linesOf(sources[0]), linesOf(sources[1]), { json })
  const changes = comparison?.changes ?? []
  const options = (
    <>
      {wide && (
        <SegmentedControl
          type="single"
          value={layout}
          onValueChange={(value) => value && setLayout(value as DiffLayout)}
          aria-label="Layout"
        >
          <SegmentedItem value="split">
            <Columns2 /> Side by side
          </SegmentedItem>
          <SegmentedItem value="stacked">
            <Rows2 /> Stacked
          </SegmentedItem>
        </SegmentedControl>
      )}
      {json && (
        <Tooltip content="Ignore the order of keys">
          <Toggle
            pressed={sorted}
            onPressedChange={(pressed) => {
              setSorted(pressed)
              setOpen(new Set())
            }}
            aria-label="Ignore the order of keys"
            className="size-7"
          >
            <ArrowDownAZ />
          </Toggle>
        </Tooltip>
      )}
      <Tooltip content="Show unchanged lines">
        <Toggle
          pressed={open === 'all'}
          onPressedChange={(pressed) => setOpen(pressed ? 'all' : new Set())}
          aria-label="Show unchanged lines"
          className="size-7"
        >
          <UnfoldVertical />
        </Toggle>
      </Tooltip>
      {changes.length > 0 && (
        <span className="px-2 text-xs tabular">
          <span className="text-success">+{formatNumber(lineCount(changes, 'bStart', 'bEnd'))}</span>{' '}
          <span className="text-danger">−{formatNumber(lineCount(changes, 'aStart', 'aEnd'))}</span>
          <span className="sr-only"> lines</span>
        </span>
      )}
    </>
  )

  if (!sources || !comparison) {
    return (
      <>
        <div className={TOOLBAR}>{options}</div>
        <p
          className="flex flex-1 items-center justify-center gap-2 text-xs text-muted-foreground"
          role="status"
        >
          <LoaderCircle className="size-4 animate-spin" /> Comparing…
        </p>
      </>
    )
  }
  if (!changes.length) {
    return (
      <>
        <div className={TOOLBAR}>{options}</div>
        <EmptyState
          icon={<Equal />}
          title="Same content"
          description={
            sorted
              ? 'Only the order of keys or the formatting differs.'
              : 'Only the formatting differs, such as spaces and line breaks.'
          }
          className="flex-1"
        />
      </>
    )
  }
  const { rows, starts } = buildRows(comparison, { layout, open })
  return (
    <DiffTable
      // A change found in one arrangement means nothing in another.
      key={`${layout} ${sorted}`}
      comparison={comparison}
      rows={rows}
      starts={starts}
      sources={sources}
      stacked={layout === 'stacked'}
      onOpenFold={(fold) => open !== 'all' && setOpen(new Set([...open, fold.a]))}
      options={options}
      actions={
        <CopyButton
          value={() => formatPatch(comparison.a, comparison.b, changes, [before.name, after.name])}
          label="Copy as patch"
          size="icon-sm"
        />
      }
    />
  )
}
