import type { Entry } from './types'

/** How urgent the browser found a request, the least urgent first. */
export const PRIORITIES = ['Lowest', 'Low', 'Medium', 'High', 'Highest'] as const
export type Priority = (typeof PRIORITIES)[number]

/** Browsers have the same five levels, or three of them, but not the same names. */
const BY_NAME: Record<string, Priority> = {
  verylow: 'Lowest',
  lowest: 'Lowest',
  low: 'Low',
  normal: 'Medium',
  medium: 'Medium',
  high: 'High',
  highest: 'Highest',
  veryhigh: 'Highest',
}

/** "High, at first Low" for one that turned out to matter more, such as an image that came into view. */
export function priorityDetail({ priority, raw }: Entry): string {
  const initial = priorityOf(raw._initialPriority)
  return initial && initial !== priority ? `${priority}, at first ${initial}` : priority
}

export const priorityOf = (recorded: string | undefined): Priority | '' =>
  BY_NAME[recorded?.toLowerCase() ?? ''] ?? ''
