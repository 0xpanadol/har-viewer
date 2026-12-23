import { describe, expect, it } from 'vitest'
import { formatAgo, formatDuration, formatMoment, formatSpan, formatTick } from './format'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

describe('formatAgo', () => {
  it.each([
    [0, 'just now'],
    [-5 * MINUTE, 'just now'],
    [MINUTE, '1 minute ago'],
    [59 * MINUTE, '59 minutes ago'],
    [90 * MINUTE, '1 hour ago'],
    [DAY, 'yesterday'],
    [6 * DAY, '6 days ago'],
    [7 * DAY, 'last week'],
    [31 * DAY, '4 weeks ago'],
    [100 * DAY, '3 months ago'],
    [800 * DAY, '2 years ago'],
  ])('puts %i ms into words', (passed, text) => {
    expect(formatAgo(0, passed)).toBe(text)
  })
})

describe('formatDuration', () => {
  it.each([
    [null, '—'],
    [-1, '—'],
    [0.4, '<1 ms'],
    [999.4, '999 ms'],
    [999.6, '1.00 s'],
    [9994, '9.99 s'],
    [9999, '10.0 s'],
    [59_940, '59.9 s'],
    [59_960, '1m 0s'],
    [119_400, '1m 59s'],
    [119_600, '2m 0s'],
  ])('writes %s ms as %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text)
  })
})

describe('formatSpan', () => {
  it.each([
    [1000, '1 second'],
    [119_999, '119 seconds'],
    [2 * MINUTE, '2 minutes'],
    [90 * MINUTE, '90 minutes'],
    [36 * 60 * MINUTE, '36 hours'],
    [30 * DAY, '30 days'],
    [365 * DAY, '11 months'],
    [3653 * DAY, '10 years'],
  ])('puts %i ms into words', (ms, text) => {
    expect(formatSpan(ms)).toBe(text)
  })
})

describe('formatMoment', () => {
  it('has the time of day only for this year', () => {
    const now = new Date(2026, 11, 1).getTime()
    expect(formatMoment(new Date(2026, 1, 3, 14, 5).getTime(), now)).toMatch(/\D0?5\b/)
    expect(formatMoment(new Date(2025, 1, 3, 14, 5).getTime(), now)).toMatch(/2025/)
  })
})

describe('formatTick', () => {
  it.each([
    [0, 200, '0'],
    [400, 200, '400 ms'],
    [12.4, 0.2, '12.4 ms'],
    [2000, 500, '2.0 s'],
    [12_340.2, 0.2, '12.3402 s'],
    [20_000, 5000, '20 s'],
    [120_000, 30_000, '2m 0s'],
    [119_999.999999, 1000, '2m 0s'],
    [63_450, 50, '1m 3.45s'],
  ])('labels %d ms, with ticks %d ms apart', (ms, step, text) => {
    expect(formatTick(ms, step)).toBe(text)
  })
})
