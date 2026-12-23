import { useEffect } from 'react'
import { refreshCaptures } from '@/services/library'
import { useAppStore } from '@/store'

/** What is saved in this browser, used last first. Null until that is known. */
export function useSavedCaptures() {
  useEffect(() => {
    const refresh = () => void refreshCaptures()
    refresh()
    // It may have changed in another tab.
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])
  return useAppStore((s) => s.savedCaptures)
}
