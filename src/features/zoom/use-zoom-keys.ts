import { useEffect, useEffectEvent, useRef, type RefObject } from 'react'
import { spanOf } from '@/har/timings'
import type { Entry } from '@/har/types'
import { isEditableTarget, isOverlayOpen } from '@/lib/platform'
import { clip, closeUp, fractionOf, isZoomed, moveBy, moveTo, reframe } from '@/lib/time-scale'
import { useAppStore } from '@/store'
import { useSelectedEntry } from '@/store/selectors'
import { showAll, showSpan, type ZoomTarget } from './zoom-target'

const STEP = 2
/** How much of the chart an arrow key moves it by. */
const SHIFT = 0.2

/**
 * Zooms in or out around the start of one of these requests: the first when that is on the chart, or
 * else the one that is closest to the middle. There may be nothing to see in the middle itself.
 */
export function zoomBy(target: ZoomTarget, direction: 'in' | 'out', near: readonly Entry[]): void {
  const { scale } = target
  const places = near.map((entry) => fractionOf(scale, entry.startTime))
  const isOnChart = (place: number) => place >= 0 && place <= 1
  const [first = -1, ...others] = places
  const around = isOnChart(first)
    ? first
    : others
        .filter(isOnChart)
        .reduce((best, place) => (Math.abs(place - 0.5) < Math.abs(best - 0.5) ? place : best), Infinity)
  showSpan(target, reframe(scale, direction === 'in' ? 1 / STEP : STEP, isOnChart(around) ? around : 0.5))
}

interface KeyOptions {
  chartRef: RefObject<HTMLElement | null>
  /** The scale to zoom, when it is up to the chart. */
  current: () => ZoomTarget | null
  onZoom: (target: ZoomTarget, direction: 'in' | 'out') => void
  /** The scale of a request; null for one that the chart doesn't have. */
  targetOf: (entry: Entry) => ZoomTarget | null
}

/** Zooms a chart from the keyboard, and moves it along when another request gets selected. */
export function useZoomKeys({ chartRef, current, onZoom, targetOf }: KeyOptions): void {
  const selected = useSelectedEntry()

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
    if (isEditableTarget(e.target) || isOverlayOpen()) return
    const target = current()
    if (!target) return
    const { scale } = target
    switch (e.key) {
      case '+':
      case '=':
        onZoom(target, 'in')
        break
      case '-':
        onZoom(target, 'out')
        break
      case '0':
        showAll(target)
        break
      case 'z': {
        const itsTarget = selected && targetOf(selected)
        if (!itsTarget) return
        showSpan(itsTarget, closeUp(itsTarget.scale, spanOf(selected)))
        break
      }
      case 'ArrowLeft':
      case 'ArrowRight': {
        // The inspector has uses of its own for them.
        const isHere =
          e.target === document.body || (e.target instanceof Node && chartRef.current?.contains(e.target))
        if (!isHere || !isZoomed(scale)) return
        showSpan(target, moveBy(scale, e.key === 'ArrowRight' ? SHIFT : -SHIFT))
        break
      }
      default:
        return
    }
    e.preventDefault()
  })
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const selectedId = useAppStore((s) => s.selectedId)
  const seenId = useRef(selectedId)
  const bringIntoView = useEffectEvent(() => {
    const target = selected && targetOf(selected)
    if (!target || clip(target.scale, spanOf(selected))) return
    showSpan(target, moveTo(target.scale, spanOf(selected)))
  })
  useEffect(() => {
    // Not when the chart comes up, which would undo where the user has moved it to.
    if (seenId.current === selectedId) return
    seenId.current = selectedId
    bringIntoView()
  }, [selectedId])
}
