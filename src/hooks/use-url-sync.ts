import { useEffect } from 'react'
import { writeCriteriaToHash } from '@/services/url-state'
import { useCriteria } from '@/store/selectors'

/** Keeps the URL hash in sync with the active filters so the current view can be shared. */
export function useUrlHashSync(enabled: boolean): void {
  const criteria = useCriteria()
  useEffect(() => {
    if (enabled) writeCriteriaToHash(criteria)
  }, [criteria, enabled])
}
