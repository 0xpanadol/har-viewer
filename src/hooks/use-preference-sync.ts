import { useEffect } from 'react'
import { STORAGE_KEY, useAppStore } from '@/store'

/** Picks up the theme, columns and saved views as soon as another tab changes them. */
export function usePreferenceSync(): void {
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue !== null) void useAppStore.persist.rehydrate()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
}
