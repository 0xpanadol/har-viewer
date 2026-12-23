import { formatBytes, formatMoment, pluralize } from '@/lib/format'
import type { SavedCapture } from '@/store/library-slice'

export const captureSize = ({ files }: SavedCapture) => files.reduce((sum, file) => sum + file.size, 0)

/** What helps to recognize a capture whose name doesn't say much. */
export function captureDetails(capture: SavedCapture): string {
  const { fileName, host, requests, startedAt } = capture
  const size = captureSize(capture)
  return [
    pluralize(requests, 'request'),
    size > 0 && formatBytes(size),
    host && !fileName.includes(host) && host,
    startedAt > 0 && `captured ${formatMoment(startedAt)}`,
  ]
    .filter(Boolean)
    .join(' · ')
}
