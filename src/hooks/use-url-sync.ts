import { useEffect, useRef } from 'react'
import { writeCriteriaToHash } from '@/services/url-state'
import { useCriteria } from '@/store/selectors'

/** Safari throws an error when a page changes its address more than 100 times in 30 seconds. */
const INTERVAL_MS = 350

/** Keeps the URL hash in sync with the active filters so the current view can be shared. */
export function useUrlHashSync(enabled: boolean): void {
  const criteria = useCriteria()
  const writtenAt = useRef(0)
  useEffect(() => {
    if (!enabled) return
    const write = () => {
      writtenAt.current = Date.now()
      writeCriteriaToHash(criteria)
    }
    const timer = setTimeout(write, Math.max(0, writtenAt.current + INTERVAL_MS - Date.now()))
    return () => clearTimeout(timer)
  }, [criteria, enabled])
}
