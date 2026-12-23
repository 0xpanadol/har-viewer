import { useEffect, useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react'
import { newestSide } from '@/har/filter'
import { isRequest, type ListRow } from '@/har/pages'
import { useAppStore } from '@/store'
import { selectFollowedSide, selectPinnedSet, selectSeenSet, useCriteria } from '@/store/selectors'

/** How close to the end counts as there: scroll offsets can be fractions of a pixel. */
const THERE_PX = 2

interface LiveScrollOptions {
  rows: readonly ListRow[]
  /** In px. */
  rowHeight: number
  scrollRef: RefObject<HTMLElement | null>
  /** Indexes of the rows in view. */
  first: number
  last: number
}

interface LiveScroll {
  /** How many requests have come in out of view since the list stopped following. */
  newRequests: number
  /** Scrolls without that telling where the user wants to be. */
  quietly: (scroll: () => void) => void
}

/**
 * Keeps the newest requests of a live capture in view until the user scrolls away from them, and
 * again once they are back. In between, the rows in view stay in place whatever comes in above them.
 */
export function useLiveScroll({ rows, rowHeight, scrollRef, first, last }: LiveScrollOptions): LiveScroll {
  const isLive = useAppStore((s) => s.source === 'live')
  const followed = useAppStore(selectFollowedSide)
  const seen = useAppStore(selectSeenSet)
  const sort = useAppStore((s) => s.sort)
  const pinned = useAppStore(selectPinnedSet)
  const criteria = useCriteria()
  const side = newestSide(sort)

  const isQuiet = useRef(false)
  const lastTop = useRef(0)
  /** The row at the top and how far it is scrolled out, along with what the order of the rows is up to. */
  const anchor = useRef<{ id: number; offset: number; order: readonly unknown[] } | null>(null)

  const remember = (el: HTMLElement) => {
    lastTop.current = el.scrollTop
    const index = Math.floor(el.scrollTop / rowHeight)
    const row = rows[index]
    anchor.current =
      row && isRequest(row)
        ? { id: row.id, offset: el.scrollTop - index * rowHeight, order: [sort, pinned, criteria] }
        : null
  }

  const settle = useEffectEvent((el: HTMLElement) => {
    if (!isLive) return
    const { current } = anchor
    if (followed) el.scrollTop = followed === 'end' ? el.scrollHeight : 0
    else if (current && [sort, pinned, criteria].every((by, i) => by === current.order[i])) {
      const index = rows.findIndex((row) => isRequest(row) && row.id === current.id)
      if (index >= 0) el.scrollTop = index * rowHeight + current.offset
    }
    remember(el)
  })
  useLayoutEffect(() => {
    if (scrollRef.current) settle(scrollRef.current)
  }, [rows, followed, scrollRef])

  const onScroll = useEffectEvent((el: HTMLElement) => {
    if (!isLive) return
    const wasQuiet = isQuiet.current
    const moved = el.scrollTop - lastTop.current
    isQuiet.current = false
    remember(el)
    if (wasQuiet || !side || !moved) return
    const left = side === 'end' ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop
    const isThere = left <= THERE_PX
    const isAway = !isThere && (side === 'end' ? moved < 0 : moved > 0)
    if (followed ? isAway : isThere) useAppStore.getState().setFollowing(isThere)
  })
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const listener = () => onScroll(el)
    el.addEventListener('scroll', listener, { passive: true })
    return () => el.removeEventListener('scroll', listener)
  }, [scrollRef])

  const beyond = side === 'end' ? rows.slice(last + 1) : side === 'start' ? rows.slice(0, first) : []
  const isStopped = isLive && !followed
  return {
    newRequests: isStopped ? beyond.filter((row) => isRequest(row) && !seen.has(row.id)).length : 0,
    quietly: (scroll) => {
      const el = scrollRef.current
      const before = el?.scrollTop
      scroll()
      if (el && el.scrollTop !== before) isQuiet.current = true
    },
  }
}
