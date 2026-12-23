import type { HarNameValue } from './types'

/** The first header with this name, whatever its case. */
export function findHeader(headers: HarNameValue[] | undefined, name: string): string | undefined {
  const lower = name.toLowerCase()
  return headers?.find((h) => h.name.toLowerCase() === lower)?.value
}
