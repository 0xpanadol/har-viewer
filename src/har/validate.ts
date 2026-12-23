import type { Entry, HarLog, ValidationIssue } from './types'

/** Structural sanity checks on the log and its current entries; surfaced in the header, never blocking. */
export function validateHar(log: HarLog, entries: readonly Entry[]): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const push = (entryId: number | null, level: ValidationIssue['level'], message: string) =>
    issues.push({ entryId, level, message })

  if (!log.version) push(null, 'warning', 'Missing HAR version field')
  if (!log.creator) push(null, 'warning', 'Missing HAR creator field')

  for (const { id, raw: e } of entries) {
    if (!e.request?.url) push(id, 'error', 'Missing request URL')
    if (!e.request?.method) push(id, 'warning', 'Missing request method')
    if (!e.startedDateTime) push(id, 'warning', 'Missing startedDateTime')
    if (!e.timings) push(id, 'warning', 'Missing timings data')
    if (e.time !== undefined && e.time < 0) push(id, 'warning', `Negative time: ${e.time}`)
    if (e.response?.bodySize !== undefined && e.response.bodySize < -1) {
      push(id, 'warning', `Negative body size: ${e.response.bodySize}`)
    }
    if (e.response?.content?.size !== undefined && e.response.content.size < -1) {
      push(id, 'warning', `Negative content size: ${e.response.content.size}`)
    }
    if (e.response?.status === 0 && !e.response.statusText) {
      push(id, 'warning', 'Status 0 — request was blocked, aborted or never completed')
    }
  }

  return issues
}
