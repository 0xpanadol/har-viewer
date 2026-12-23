import { useEffect, useEffectEvent } from 'react'
import { useAppStore } from '@/store'

const QUIET_MS = 200

/** Calls back when the user is done zooming or moving a chart, and once when the chart comes up. */
export function useZoomSettled(onSettled: () => void): void {
  const zooms = useAppStore((s) => s.zooms)
  const settled = useEffectEvent(onSettled)
  useEffect(() => {
    const timer = setTimeout(settled, QUIET_MS)
    return () => clearTimeout(timer)
  }, [zooms])
}
