import { describe, expect, it } from 'vitest'
import { formatAgo, formatMoment } from './format'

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

describe('formatMoment', () => {
  it('has the time of day only for this year', () => {
    const now = new Date(2026, 11, 1).getTime()
    expect(formatMoment(new Date(2026, 1, 3, 14, 5).getTime(), now)).toMatch(/\D0?5\b/)
    expect(formatMoment(new Date(2025, 1, 3, 14, 5).getTime(), now)).toMatch(/2025/)
  })
})
