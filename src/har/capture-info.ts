import type { AnnotationCount } from './annotations'
import type { Entry } from './types'

/** A file as the browser describes it, which is enough to tell whether it is the same one again. */
export interface SourceFile {
  name: string
  size: number
  lastModified: number
}

/** What tells one saved capture from another, without having to load it. */
export interface CaptureInfo extends AnnotationCount {
  fileName: string
  /** What it was read from: several files when they were merged, none when that isn't known. */
  files: SourceFile[]
  requests: number
  /** The host that it is about. Empty when no request has one. */
  host: string
  /** When the first request started. 0 when no request has a date. */
  startedAt: number
}

/** The host of the first document, or else the one with most requests. */
export function mainHost(entries: readonly Entry[]): string {
  const document = entries.find((e) => e.kind === 'doc' && e.host)
  if (document) return document.host
  const counts = new Map<string, number>()
  let most = ''
  for (const { host } of entries) {
    if (!host) continue
    counts.set(host, (counts.get(host) ?? 0) + 1)
    if (!most || counts.get(host)! > counts.get(most)!) most = host
  }
  return most
}

const keyOf = (files: readonly SourceFile[]) =>
  files
    .map(({ name, size, lastModified }) => JSON.stringify([name, size, lastModified]))
    .toSorted()
    .join()

/** Whether two captures were read from the same files, in whichever order. */
export const sameFiles = (a: readonly SourceFile[], b: readonly SourceFile[]) =>
  a.length > 0 && a.length === b.length && keyOf(a) === keyOf(b)
