import { findHeader } from './headers'
import { groupByPage } from './pages'
import { isRedirect } from './redirects'
import type { Entry } from './types'

/** What never leaves the computer is as good as encrypted, which is what makes local development work. */
const LOOPBACK = /^(?:localhost|.+\.localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?$/i

const isInsecure = ({ url, host }: Entry) => /^(?:http|ws):/i.test(url) && !LOOPBACK.test(host)

/** Whether the browser itself went on to HTTPS, because it knew that the server has it (HSTS). */
const isUpgraded = ({ raw: { response } }: Entry) =>
  findHeader(response?.headers, 'non-authoritative-reason') !== undefined

/** Plain HTTP requests of pages that were opened over HTTPS. When in doubt there aren't any. */
export function mixedContent(entries: readonly Entry[]): Entry[] {
  return [...groupByPage(entries)].flatMap(([page, members]) => {
    const inOrder = members.toSorted((a, b) => a.startTime - b.startTime)
    // What comes before the document are redirects to it, usually from HTTP.
    const opened = inOrder.findIndex((e) => e.kind === 'doc' && !isRedirect(e))
    // A capture that starts later doesn't have it, but its requests may say where they came from.
    const address = inOrder[opened]?.url ?? inOrder.find((e) => e.initiator)?.initiator
    if (!address?.toLowerCase().startsWith('https:')) return []

    const loaded = inOrder.slice(opened + 1)
    // Unless requests say which page they belong to, the next document may be another page.
    const end = page ? -1 : loaded.findIndex((e) => e.kind === 'doc' && isInsecure(e))
    return (end < 0 ? loaded : loaded.slice(0, end)).filter((e) => isInsecure(e) && !isUpgraded(e))
  })
}
