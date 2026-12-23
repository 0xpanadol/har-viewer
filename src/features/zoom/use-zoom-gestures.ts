import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type HTMLAttributes,
  type PointerEvent,
  type RefObject,
} from 'react'
import { isZoomed, moveBy, reframe, timeAt, type Span } from '@/lib/time-scale'
import { showSpan, type ZoomTarget } from './zoom-target'

/** Marks what is dragged for something else than a stretch of time. */
export const OWN_DRAG = { 'data-own-drag': '' }

/** How far a press has to move to be more than a click or a tap. */
const DRAG_PX = 4

/** What a notch of a mouse wheel counts for at most. A pinch on a trackpad comes in smaller steps. */
const NOTCH = 40
const LINE_PX = 16

/** The stretch of time that is being dragged across, on the scale with this id. */
export interface Band extends Span {
  id: string
}

interface Press {
  target: ZoomTarget
  x: number
}

/** One or two fingers on the chart, as they were when they came down. */
interface Touch extends Press {
  y: number
  /** Between two fingers; 0 for one. */
  distance: number
  /** Whether it is a gesture of the chart. One finger may still turn out to scroll the page. */
  isOurs: boolean
}

interface GestureOptions {
  /** What the gestures are made on. */
  chartRef: RefObject<HTMLElement | null>
  /** Something in it that is as wide as its time scales, and in line with them. */
  plotRef: RefObject<HTMLElement | null>
  /** The scale at a height on the screen. */
  targetAt: (clientY: number) => ZoomTarget | null
}

function middleOf(touches: TouchList) {
  const [a, b = a] = touches
  return {
    x: (a!.clientX + b!.clientX) / 2,
    y: (a!.clientY + b!.clientY) / 2,
    distance: Math.hypot(a!.clientX - b!.clientX, a!.clientY - b!.clientY),
  }
}

/**
 * Zooms a chart with ⌘/Ctrl and the wheel, by pinching or by dragging across a stretch of time, and
 * moves it sideways with the wheel or a finger.
 */
export function useZoomGestures({ chartRef, plotRef, targetAt }: GestureOptions): {
  band: Band | null
  handlers: HTMLAttributes<HTMLElement>
} {
  const [band, setBand] = useState<Band | null>(null)
  const press = useRef<Press | null>(null)
  const touch = useRef<Touch | null>(null)
  const isDragged = useRef(false)

  const widthOf = () => plotRef.current?.getBoundingClientRect().width || 1
  /** Where a point is on the time scales, from 0 to 1. */
  const place = (clientX: number) => {
    const left = plotRef.current?.getBoundingClientRect().left ?? 0
    return Math.min(1, Math.max(0, (clientX - left) / widthOf()))
  }

  /* Mouse and pen */

  const letGo = () => {
    press.current = null
    setBand(null)
  }

  const onPointerDown = (e: PointerEvent) => {
    isDragged.current = false
    if (e.pointerType === 'touch' || e.button !== 0) return
    if (e.target instanceof Element && e.target.closest('[data-own-drag]')) return
    const rect = plotRef.current?.getBoundingClientRect()
    if (!rect || e.clientX < rect.left - DRAG_PX || e.clientX > rect.right + DRAG_PX) return
    const target = targetAt(e.clientY)
    press.current = target && { target, x: e.clientX }
  }

  const onPointerMove = (e: PointerEvent) => {
    if (!press.current) return
    const { target, x } = press.current
    if (!band && Math.abs(e.clientX - x) < DRAG_PX) return
    // Not before, because it would also take the click away from what was pressed.
    if (!band) e.currentTarget.setPointerCapture(e.pointerId)
    isDragged.current = true
    const [from, to] = [place(x), place(e.clientX)].sort((a, b) => a - b) as [number, number]
    setBand({ id: target.id, start: timeAt(target.scale, from), end: timeAt(target.scale, to) })
  }

  const onPointerUp = () => {
    if (press.current && band) showSpan(press.current.target, band)
    letGo()
  }

  const isDragging = band !== null
  const onEscape = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    letGo()
  })
  useEffect(() => {
    if (!isDragging) return
    window.addEventListener('keydown', onEscape, { capture: true })
    return () => window.removeEventListener('keydown', onEscape, { capture: true })
  }, [isDragging])

  /* Wheel, trackpad and fingers. React's own listeners for these can't keep the page from moving. */

  const onWheel = useEffectEvent((e: WheelEvent) => {
    const target = targetAt(e.clientY)
    if (!target) return
    const unit = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : LINE_PX
    // A pinch on a trackpad comes in as the wheel with Ctrl held down.
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      const turned = Math.min(NOTCH, Math.max(-NOTCH, e.deltaY * unit))
      showSpan(target, reframe(target.scale, Math.exp(turned / 100), place(e.clientX)))
      return
    }
    const [across, down] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY]
    if (!isZoomed(target.scale) || Math.abs(across) <= Math.abs(down)) return
    e.preventDefault()
    showSpan(target, moveBy(target.scale, (across * unit) / widthOf()))
  })

  const onTouchChange = useEffectEvent(({ touches }: TouchEvent) => {
    if (!touches.length || touches.length > 2) {
      touch.current = null
      return
    }
    const middle = middleOf(touches)
    const target = targetAt(middle.y)
    touch.current = target && { target, ...middle, isOurs: touches.length === 2 }
  })

  const onTouchMove = useEffectEvent((e: TouchEvent) => {
    const start = touch.current
    if (!start) return
    const { x, y, distance } = middleOf(e.touches)
    if (!start.isOurs) {
      const across = Math.abs(x - start.x)
      if (!isZoomed(start.target.scale) || Math.hypot(across, y - start.y) < DRAG_PX) return
      if (across <= Math.abs(y - start.y)) {
        touch.current = null
        return
      }
      start.isOurs = true
    }
    if (e.cancelable) e.preventDefault()
    const factor = start.distance ? start.distance / Math.max(1, distance) : 1
    showSpan(start.target, reframe(start.target.scale, factor, place(start.x), place(x)))
  })

  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    const listeners = new AbortController()
    const { signal } = listeners
    chart.addEventListener('wheel', onWheel, { passive: false, signal })
    chart.addEventListener('touchstart', onTouchChange, { passive: true, signal })
    chart.addEventListener('touchmove', onTouchMove, { passive: false, signal })
    chart.addEventListener('touchend', onTouchChange, { passive: true, signal })
    chart.addEventListener('touchcancel', onTouchChange, { passive: true, signal })
    return () => listeners.abort()
  }, [chartRef])

  return {
    band,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: letGo,
      // The end of a drag isn't a click on whatever is there.
      onClickCapture: (e) => isDragged.current && e.stopPropagation(),
    },
  }
}
