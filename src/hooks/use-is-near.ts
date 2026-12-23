import { useEffect, useState, type RefObject } from 'react'

/** How far out of view something may be to still count as near. */
const MARGIN = '200px'

/** Whether an element is in view or about to be, so that what is in it only has to exist when it is. */
export function useIsNear(ref: RefObject<HTMLElement | null>): boolean {
  const [isNear, setIsNear] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(([entry]) => setIsNear(entry?.isIntersecting ?? false), {
      root: el.closest('.overflow-y-auto'),
      rootMargin: MARGIN,
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  return isNear
}
