import { defaultRangeExtractor, useVirtualizer, type Range, type VirtualItem } from '@tanstack/react-virtual'
import { useCallback, useEffect, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import type { Source } from '@/har/source'
import { blockAt, rowInBlock, rowsOf, type Layout } from '@/lib/code/blocks'
import { samePlace } from '@/lib/code/same-place'
import { selectedBlocks } from './text-selection'

export const ROW_HEIGHT = 20
const PADDING = 8

/** The part of a source that is in view. */
export interface Place {
  source: Source
  offset: number
  /** How far the row with that is above the top, in pixels. For the first one, all that is above it. */
  above: number
}

interface VirtualBlocks {
  /** The blocks in and around the visible part, and those that a selection starts and ends in. */
  items: VirtualItem[]
  /** Of all blocks together, in pixels. */
  height: number
  measure: (element: HTMLElement | null) => void
  /** Puts a place in the text in the middle, unless it is in view already. */
  reveal: (offset: number) => void
  /** Draws the first and the last block, so that a selection can go from one to the other. */
  drawEnds: () => void
}

/**
 * Renders only the blocks in view. It doesn't react to another layout, which needs a new one of this:
 * `placeRef` holds what was in view, so that it still is.
 */
export function useBlocks(
  source: Source,
  layout: Layout,
  scrollRef: RefObject<HTMLElement | null>,
  placeRef: RefObject<Place>,
): VirtualBlocks {
  const [selected, setSelected] = useState<readonly number[]>([])
  const count = layout.starts.length - 1

  // TanStack Virtual is opaque to the React Compiler, which therefore skips this hook. Components
  // only get what it returns, never the virtualizer, whose reference doesn't change when it does.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer<HTMLElement, HTMLElement>({
    count,
    getScrollElement: () => scrollRef.current,
    estimateSize: (block) => (layout.rows[block + 1]! - layout.rows[block]!) * ROW_HEIGHT,
    paddingStart: PADDING,
    paddingEnd: PADDING,
    overscan: 1,
    initialOffset: () => {
      const { source: before, offset, above } = placeRef.current
      if (offset === 0) return above
      const now = before === source ? offset : samePlace(before.text, offset, source.text)
      const block = blockAt(layout, now)
      return PADDING + (layout.rows[block]! + rowInBlock(layout, source, now)) * ROW_HEIGHT + above
    },
    rangeExtractor: useCallback(
      (range: Range) => {
        const inView = defaultRangeExtractor(range)
        if (!selected.length) return inView
        return [...new Set([...selected, ...inView])].sort((a, b) => a - b)
      },
      [selected],
    ),
  })

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const remember = () => {
      const item = virtualizer.getVirtualItemForOffset(el.scrollTop)
      if (!item) return
      const rows = rowsOf(layout, source, item.index)
      const top = Math.max(0, el.scrollTop - item.start)
      const index = Math.min(rows.length - 1, Math.floor(top / ROW_HEIGHT))
      const row = rows[index]!
      // Going by the start of the row each time would add up while the view is being resized.
      const last = placeRef.current
      const isInRow = last.source === source && last.offset > row.start && last.offset < row.end
      const offset = isInRow ? last.offset : row.start
      const above = offset ? Math.min(ROW_HEIGHT - 1, top - index * ROW_HEIGHT) : el.scrollTop
      placeRef.current = { source, offset, above }
    }
    remember()
    el.addEventListener('scroll', remember, { passive: true })
    return () => el.removeEventListener('scroll', remember)
  }, [virtualizer, scrollRef, placeRef, source, layout])

  // The page forgets a selection when what it starts or ends in is no longer drawn.
  useEffect(() => {
    const onChange = () => {
      const blocks = scrollRef.current ? selectedBlocks(scrollRef.current) : []
      setSelected((previous) => (previous.join() === blocks.join() ? previous : blocks))
    }
    document.addEventListener('selectionchange', onChange)
    return () => document.removeEventListener('selectionchange', onChange)
  }, [scrollRef])

  return {
    items: virtualizer.getVirtualItems(),
    height: virtualizer.getTotalSize(),
    measure: virtualizer.measureElement,
    reveal: (offset) => {
      const el = scrollRef.current
      if (!el) return
      const block = blockAt(layout, offset)
      const start = virtualizer.measurementsCache[block]?.start ?? 0
      const top = start + rowInBlock(layout, source, offset) * ROW_HEIGHT
      if (top >= el.scrollTop && top + ROW_HEIGHT <= el.scrollTop + el.clientHeight) return
      virtualizer.scrollToOffset(top - (el.clientHeight - ROW_HEIGHT) / 2)
    },
    drawEnds: () => flushSync(() => setSelected([...new Set([0, count - 1])])),
  }
}
