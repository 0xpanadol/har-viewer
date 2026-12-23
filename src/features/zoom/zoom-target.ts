import { isZoomed, scaleOf, type Span, type TimeScale } from '@/lib/time-scale'
import { useAppStore } from '@/store'

/** A time scale that is zoomed on its own. */
export interface ZoomTarget {
  id: string
  scale: TimeScale
}

/** Looks up the time scale of a page or, without one, the scale that all requests share. */
export function useZoomTargets(): (range: Span, page?: string) => ZoomTarget {
  const zooms = useAppStore((s) => s.zooms)
  return (range, page) => {
    const id = page === undefined ? 'shared' : `page ${page}`
    return { id, scale: scaleOf(range, zooms[id]) }
  }
}

export function showSpan({ id, scale: { whole } }: ZoomTarget, span: Span): void {
  const isPart = isZoomed({ whole, shown: span })
  useAppStore.getState().setZoom(id, isPart ? span : null)
}

export const showAll = ({ id }: ZoomTarget) => useAppStore.getState().setZoom(id, null)
