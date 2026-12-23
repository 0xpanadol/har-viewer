import { describe, expect, it } from 'vitest'
import {
  clip,
  closeUp,
  endingAt,
  fractionOf,
  isLast,
  isZoomed,
  moveBy,
  moveTo,
  reframe,
  scaleOf,
  timeAt,
} from './time-scale'

const whole = { start: 1000, end: 2000 }
const zoomed = scaleOf(whole, { start: 1400, end: 1600 })

describe('scaleOf', () => {
  it('shows everything unless told otherwise', () => {
    expect(scaleOf(whole).shown).toEqual(whole)
    expect(isZoomed(scaleOf(whole))).toBe(false)
    expect(zoomed.shown).toEqual({ start: 1400, end: 1600 })
    expect(isZoomed(zoomed)).toBe(true)
  })

  it('keeps the part within a range that has changed', () => {
    expect(scaleOf(whole, { start: 1900, end: 2100 }).shown).toEqual({ start: 1800, end: 2000 })
    expect(scaleOf(whole, { start: 0, end: 5000 }).shown).toEqual(whole)
    expect(scaleOf(whole, { start: 3000, end: 3100 }).shown).toEqual(whole)
  })

  it('has a length even when nothing took any time', () => {
    const scale = scaleOf({ start: 1000, end: 1000 })
    expect(fractionOf(scale, 1000)).toBe(0)
    expect(isZoomed(scale)).toBe(false)
  })

  it('does not take a rounding error for a zoom', () => {
    const range = { start: 1767261600000.1, end: 1767261604321.7 }
    expect(isZoomed(scaleOf(range, { start: range.start - 1, end: range.end + 1 }))).toBe(false)
  })
})

it('converts between time and place', () => {
  expect(fractionOf(zoomed, 1450)).toBe(0.25)
  expect(timeAt(zoomed, 0.25)).toBe(1450)
})

describe('clip', () => {
  it('leaves what is on the chart', () => {
    expect(clip(zoomed, { start: 1450, end: 1500 })).toEqual({ start: 1450, end: 1500 })
    expect(clip(zoomed, { start: 1000, end: 1500 })).toEqual({ start: 1400, end: 1500 })
    expect(clip(zoomed, { start: 1000, end: 2000 })).toEqual({ start: 1400, end: 1600 })
  })

  it('tells when nothing is', () => {
    expect(clip(zoomed, { start: 1000, end: 1399 })).toBeNull()
    expect(clip(zoomed, { start: 1601, end: 1700 })).toBeNull()
    expect(clip(zoomed, { start: 1300, end: 1400 })).toBeNull()
  })

  it('counts what took no time', () => {
    expect(clip(zoomed, { start: 1400, end: 1400 })).toEqual({ start: 1400, end: 1400 })
    expect(clip(scaleOf(whole), { start: 2000, end: 2000 })).toEqual({ start: 2000, end: 2000 })
  })
})

describe('reframe', () => {
  it('zooms around a point that stays in place', () => {
    const closer = scaleOf(whole, reframe(zoomed, 0.5, 0.25))
    expect(closer.shown).toEqual({ start: 1425, end: 1525 })
    expect(fractionOf(closer, 1450)).toBe(0.25)
  })

  it('zooms and moves at once', () => {
    expect(reframe(zoomed, 0.5, 0.5, 0)).toEqual({ start: 1500, end: 1600 })
  })

  it('stops at the ends, at everything and at a millisecond', () => {
    expect(reframe(zoomed, 4, 0)).toEqual({ start: 1200, end: 2000 })
    expect(reframe(zoomed, 100, 0.5)).toEqual(whole)
    expect(reframe(zoomed, 1e-9, 0.5)).toEqual({ start: 1499.5, end: 1500.5 })
  })
})

it('moves along without going past the ends', () => {
  expect(moveBy(zoomed, 0.5)).toEqual({ start: 1500, end: 1700 })
  expect(moveBy(zoomed, -10)).toEqual({ start: 1000, end: 1200 })
  expect(moveBy(zoomed, 10)).toEqual({ start: 1800, end: 2000 })
})

it('takes a closer look at a span', () => {
  expect(closeUp(zoomed, { start: 1200, end: 1280 })).toEqual({ start: 1190, end: 1290 })
  expect(closeUp(zoomed, { start: 1000, end: 1008 })).toEqual({ start: 1000, end: 1010 })
  expect(closeUp(zoomed, { start: 1500, end: 1500 })).toEqual({ start: 1499.875, end: 1501.125 })
})

it('moves to a span as it is', () => {
  expect(moveTo(zoomed, { start: 1720, end: 1990 })).toEqual({ start: 1700, end: 1900 })
  expect(moveTo(zoomed, { start: 1010, end: 1011 })).toEqual({ start: 1000, end: 1200 })
})

it('keeps up with a scale that grows', () => {
  expect(isLast({ start: 1400, end: 1999.8 }, 2000)).toBe(true)
  expect(isLast({ start: 1400, end: 1900 }, 2000)).toBe(false)
  expect(endingAt({ a: { start: 1900, end: 2000 }, b: { start: 1500, end: 2000 } }, 2300)).toEqual({
    a: { start: 2200, end: 2300 },
    b: { start: 1800, end: 2300 },
  })
})
