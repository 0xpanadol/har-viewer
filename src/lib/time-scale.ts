/** A stretch of time, in ms. */
export interface Span {
  start: number
  end: number
}

/** A stretch of time, and the part of it that a chart shows across its width. */
export interface TimeScale {
  whole: Span
  shown: Span
}

/** Captures give the start of a request to the millisecond. A closer look wouldn't tell more. */
const SHORTEST = 1

const lengthOf = ({ start, end }: Span) => end - start

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Shortens and moves a span as far as it takes to have it within another. */
function fitInto(whole: Span, { start, end }: Span): Span {
  const length = clamp(end - start, SHORTEST, lengthOf(whole))
  const from = clamp(start, whole.start, whole.end - length)
  return { start: from, end: from + length }
}

/** The scale for a range of which `zoom` is shown. All of it is shown when that is somewhere else. */
export function scaleOf(range: Span, zoom?: Span): TimeScale {
  const whole = { start: range.start, end: Math.max(range.end, range.start + SHORTEST) }
  const isWithin = zoom && zoom.end > whole.start && zoom.start < whole.end
  return { whole, shown: isWithin ? fitInto(whole, zoom) : whole }
}

export const isZoomed = ({ whole, shown }: TimeScale) => lengthOf(shown) < lengthOf(whole) * 0.999

/** Where a point in time is on the chart: 0 at its left edge, 1 at the right one. */
export const fractionOf = ({ shown }: TimeScale, time: number) => (time - shown.start) / lengthOf(shown)

export const timeAt = ({ shown }: TimeScale, fraction: number) => shown.start + fraction * lengthOf(shown)

/** The part of a span that is on the chart, or null when it is off to a side. */
export function clip({ shown }: TimeScale, { start, end }: Span): Span | null {
  if (start > shown.end || end < shown.start || (end === shown.start && start < end)) return null
  return { start: Math.max(start, shown.start), end: Math.min(end, shown.end) }
}

/**
 * What to show to have `factor` times as much on the chart, with the time that is at `from` now ending
 * up at `to`.
 */
export function reframe(scale: TimeScale, factor: number, from: number, to = from): Span {
  const length = clamp(lengthOf(scale.shown) * factor, SHORTEST, lengthOf(scale.whole))
  const start = timeAt(scale, from) - to * length
  return fitInto(scale.whole, { start, end: start + length })
}

/** What to show to move on by a part of what is shown now. */
export const moveBy = (scale: TimeScale, part: number) => reframe(scale, 1, part, 0)

/** What to show to have a span fill most of the chart. */
export function closeUp({ whole }: TimeScale, { start, end }: Span): Span {
  const length = Math.max(end - start, SHORTEST)
  return fitInto(whole, { start: start - length / 8, end: start + length * 1.125 })
}

/** What to show to have the start of a span on the chart, without looking any closer. */
export function moveTo({ whole, shown }: TimeScale, { start }: Span): Span {
  const from = start - lengthOf(shown) / 10
  return fitInto(whole, { start: from, end: from + lengthOf(shown) })
}

/** Whether a span has what comes last, up to this point in time. */
export const isLast = ({ end }: Span, last: number) => end > last - SHORTEST / 2

/** Moves every span so that it ends at a point in time. */
export function endingAt(spans: Readonly<Record<string, Span>>, end: number): Record<string, Span> {
  return Object.fromEntries(
    Object.entries(spans).map(([key, span]) => [key, { start: end - lengthOf(span), end }]),
  )
}
