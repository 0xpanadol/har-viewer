const BYTE_UNITS = ['B', 'KB', 'MB', 'GB'] as const

export function formatBytes(bytes: number): string {
  if (bytes < 0 || !Number.isFinite(bytes)) return '—'
  if (bytes === 0) return '0 B'
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1)
  const value = bytes / 1024 ** i
  return `${value.toFixed(i === 0 ? 0 : value < 10 ? 1 : value < 100 ? 1 : 0)} ${BYTE_UNITS[i]}`
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || ms < 0 || !Number.isFinite(ms)) return '—'
  if (ms < 1) return '<1 ms'
  // Up to where rounding would make it "1000 ms", "10.00 s", "60.0 s" or "1m 60s".
  if (ms < 999.5) return `${Math.round(ms)} ms`
  if (ms < 9995) return `${(ms / 1000).toFixed(2)} s`
  if (ms < 59_950) return `${(ms / 1000).toFixed(1)} s`
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

/** Signed delta, e.g. "+120 ms" / "−1.2 KB". */
export function formatDelta(value: number, formatter: (n: number) => string): string {
  if (value === 0) return '±0'
  return `${value > 0 ? '+' : '−'}${formatter(Math.abs(value))}`
}

const numberFormat = new Intl.NumberFormat()
export const formatNumber = (n: number) => numberFormat.format(n)

export const formatPercent = (ratio: number, digits = 0) => `${(ratio * 100).toFixed(digits)}%`

const timeFormat = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

export function formatTimestamp(iso: string | number | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? String(iso) : timeFormat.format(date)
}

const dayFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const dateFormat = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' })

/** For telling things apart: with the time of day this year, and only the date before that. */
export function formatMoment(time: number, now = Date.now()): string {
  const isThisYear = new Date(time).getFullYear() === new Date(now).getFullYear()
  return (isThisYear ? dayFormat : dateFormat).format(time)
}

const SPAN_UNITS = [
  ['second', 1000, 120],
  ['minute', 60_000, 120],
  ['hour', 3_600_000, 48],
  ['day', 86_400_000, 60],
  ['month', 2_629_800_000, 24],
  ['year', 31_557_600_000, Infinity],
] as const

/** "45 seconds", "90 minutes", "30 days" */
export function formatSpan(ms: number): string {
  const [unit, length] = SPAN_UNITS.find(([, length, most]) => ms / length < most)!
  return pluralize(Math.floor(ms / length), unit)
}

const agoFormat = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
const AGO_UNITS = [
  ['minute', 60_000, 60],
  ['hour', 3_600_000, 24],
  ['day', 86_400_000, 7],
  ['week', 604_800_000, 5],
  ['month', 2_629_800_000, 12],
  ['year', 31_557_600_000, Infinity],
] as const

/** "just now", "5 minutes ago", "yesterday" */
export function formatAgo(time: number, now = Date.now()): string {
  const passed = Math.max(0, now - time)
  if (passed < 60_000) return 'just now'
  const [unit, length] = AGO_UNITS.find(([, length, most]) => passed / length < most)!
  return agoFormat.format(-Math.floor(passed / length), unit)
}

export const pluralize = (count: number, singular: string, plural = `${singular}s`) =>
  `${formatNumber(count)} ${count === 1 ? singular : plural}`

/** How many decimals it takes to tell multiples of a round number apart. */
const decimalsOf = (step: number) => Math.max(0, Math.ceil(-Math.log10(step) - 1e-6))

/** The label of a tick, as exact as the distance to the next one needs it. */
export function formatTick(ms: number, step: number): string {
  if (ms === 0) return '0'
  if (ms < 1000) return `${ms.toFixed(decimalsOf(step))} ms`
  const digits = decimalsOf(step / 1000)
  if (ms < 60_000) return `${(ms / 1000).toFixed(digits)} s`
  // Without a rounding error that would make it "1m 60s".
  const micros = Math.round(ms * 1000)
  return `${Math.floor(micros / 6e7)}m ${((micros % 6e7) / 1e6).toFixed(digits)}s`
}

/** Drops the start of text whose end tells most, such as a path: "…/v1/users/heartbeat". */
export function shortenStart(text: string, length: number): string {
  return text.length > length ? `…${text.slice(1 - length)}` : text
}
