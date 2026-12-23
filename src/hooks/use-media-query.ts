import { useSyncExternalStore } from 'react'

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query)
      mql.addEventListener('change', onChange)
      return () => mql.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** Desktop layout: persistent sidebar + resizable inspector. Below this they become sheets. */
const DESKTOP = '(min-width: 1024px)'

export const useIsDesktop = () => useMediaQuery(DESKTOP)
export const isDesktop = () => window.matchMedia(DESKTOP).matches
