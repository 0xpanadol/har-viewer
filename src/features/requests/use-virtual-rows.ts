import { defaultRangeExtractor, useVirtualizer, type Range, type VirtualItem } from '@tanstack/react-virtual'
import { useCallback, useEffect, useEffectEvent, useMemo, type CSSProperties, type RefObject } from 'react'
import { isHeading, type ListRow } from '@/har/pages'
import { useAppStore } from '@/store'
import { selectPinnedSet, useCriteria } from '@/store/selectors'
import { useLiveScroll } from '../live/use-live-scroll'
import { useBulkActionsSpace } from './use-bulk-actions-space'

/** Where a row goes. */
export interface Placement {
  style: CSSProperties
  className: string
}

interface VirtualRows {
  /** The rows in and around the visible part. */
  items: VirtualItem[]
  /** Those that are in view. */
  inView: readonly ListRow[]
  /** How many requests of a live capture have come in out of view while the list doesn't follow it. */
  newRequests: number
  /** Of all rows together, in pixels. */
  height: number
  /** Puts a row in its place. The heading of the page in view sticks to the top. */
  place: (item: VirtualItem) => Placement
  /** Has to run before the page of a heading is folded. */
  beforeFold: (heading: VirtualItem) => void
  /** What is at a height on the screen. */
  rowAt: (clientY: number) => ListRow | undefined
  /** Scrolls to a row and puts it in the middle. */
  scrollTo: (index: number) => void
}

/** Renders only the rows in view of a list of requests, and keeps the selected one among them. */
export function useVirtualRows(
  rows: readonly ListRow[],
  rowHeight: number,
  scrollRef: RefObject<HTMLElement | null>,
): VirtualRows {
  const selectedId = useAppStore((s) => s.selectedId)
  const pinned = useAppStore(selectPinnedSet)
  const sort = useAppStore((s) => s.sort)
  const criteria = useCriteria()
  const headings = useMemo(() => rows.flatMap((row, i) => (isHeading(row) ? i : [])), [rows])
  const grouped = headings.length > 0
  const selectedIndex = useMemo(
    () => rows.findIndex((row) => !isHeading(row) && row.id === selectedId),
    [rows, selectedId],
  )
  const endSpace = useBulkActionsSpace()

  // TanStack Virtual is opaque to the React Compiler, which therefore skips this hook. Components
  // only get what it returns, never the virtualizer, whose reference doesn't change when it does.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 12,
    getItemKey: useCallback(
      (index: number) => {
        const row = rows[index]
        return !row ? index : isHeading(row) ? `page ${row.page.id}` : row.id
      },
      [rows],
    ),
    // A row is only in view below the heading that sticks to the top.
    scrollPaddingStart: grouped ? rowHeight : 0,
    scrollPaddingEnd: endSpace,
    paddingEnd: endSpace,
    rangeExtractor: useCallback(
      (range: Range) => {
        const indexes = new Set(defaultRangeExtractor(range))
        const stuck = headings.findLast((index) => index <= range.startIndex)
        if (stuck !== undefined) indexes.add(stuck)
        // Screen readers are told that this is the row the keyboard is on.
        if (selectedIndex >= 0) indexes.add(selectedIndex)
        return [...indexes].toSorted((a, b) => a - b)
      },
      [headings, selectedIndex],
    ),
  })
  const { startIndex, endIndex } = virtualizer.range ?? { startIndex: 0, endIndex: -1 }
  const stuck = headings.findLast((index) => index <= startIndex)
  const { newRequests, quietly } = useLiveScroll({
    rows,
    rowHeight,
    scrollRef,
    first: startIndex,
    last: endIndex,
  })

  // When the selection moves, or a filter, sort, pin or grouping rearranges the rows. Not whenever
  // the rows change: a live capture adds some all the time while the user scrolls.
  const revealSelection = useEffectEvent(() => {
    if (selectedIndex >= 0) quietly(() => virtualizer.scrollToIndex(selectedIndex, { align: 'auto' }))
  })
  useEffect(() => revealSelection(), [selectedId, criteria, sort, pinned, grouped])

  return {
    items: virtualizer.getVirtualItems(),
    inView: rows.slice(startIndex, endIndex + 1),
    newRequests,
    height: virtualizer.getTotalSize(),
    place: (item) =>
      item.index === stuck
        ? { style: { height: rowHeight }, className: 'sticky top-0 z-10' }
        : {
            style: { height: rowHeight, transform: `translateY(${item.start}px)` },
            className: 'absolute inset-x-0 top-0',
          },
    // Folding a page from halfway down must not end up in the middle of another.
    beforeFold: (heading) => {
      const el = scrollRef.current
      if (el && el.scrollTop > heading.start) el.scrollTop = heading.start
    },
    rowAt: (clientY) => {
      const el = scrollRef.current
      if (!el) return undefined
      const top = clientY - el.getBoundingClientRect().top
      const isStuck = stuck !== undefined && top < rowHeight
      return rows[isStuck ? stuck : Math.floor((top + el.scrollTop) / rowHeight)]
    },
    scrollTo: (index) => quietly(() => virtualizer.scrollToIndex(index, { align: 'center' })),
  }
}
