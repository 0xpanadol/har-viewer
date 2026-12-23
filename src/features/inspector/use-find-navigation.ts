import { useEffect, useState, type RefObject } from 'react'
import type { OwnMatches } from '@/components/find-query'

const MARKS = 'mark[data-hl]'

/**
 * Browser-style find over whatever <Highlight> rendered inside the container: counts the
 * marks, tracks the active one and scrolls it into view. `scope` (e.g. the active tab)
 * resets the position when the content is swapped out. A view that counts its own matches
 * (see OwnMatches) also takes care of the rest.
 */
export function useFindNavigation(containerRef: RefObject<HTMLElement | null>, query: string, scope: string) {
  const [marks, setMarks] = useState(0)
  const [ownCount, setOwnCount] = useState<number | null>(null)
  const [active, setActive] = useState(0)
  const [lastScope, setLastScope] = useState(scope)
  const [lastQuery, setLastQuery] = useState(query)

  if (scope !== lastScope || query !== lastQuery) {
    setLastScope(scope)
    setLastQuery(query)
    setActive(0)
  }

  // Recount whenever the rendered content changes (tab switch, sections toggled, lazy content).
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const sync = () => setMarks(el.querySelectorAll(MARKS).length)
    const observer = new MutationObserver(sync)
    observer.observe(el, { childList: true, subtree: true, characterData: true })
    const frame = requestAnimationFrame(sync)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [containerRef])

  const isOwn = ownCount !== null
  const count = ownCount ?? marks
  const index = count ? Math.min(active, count - 1) : 0

  const ownMatches: OwnMatches = { active: index, setCount: setOwnCount }

  // Flag the active match (attribute changes are not observed, so this can't loop).
  useEffect(() => {
    if (isOwn) return
    const elements = containerRef.current?.querySelectorAll<HTMLElement>(MARKS)
    elements?.forEach((mark, i) => mark.toggleAttribute('data-active', i === index))
  }, [containerRef, index, count, query, isOwn])

  // Reveal it — only on navigation, query or scope change, never on unrelated re-renders.
  useEffect(() => {
    if (isOwn) return
    const target = containerRef.current?.querySelectorAll<HTMLElement>(MARKS)[index]
    target?.scrollIntoView({ block: 'center' })
  }, [containerRef, index, query, scope, isOwn])

  return {
    count,
    index,
    ownMatches,
    next: () => count && setActive((index + 1) % count),
    previous: () => count && setActive((index - 1 + count) % count),
  }
}
