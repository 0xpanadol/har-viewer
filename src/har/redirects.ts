import { groupBy } from '@/lib/group-by'
import { findHeader } from './headers'
import type { Entry } from './types'

/** Not 304, which says that nothing has changed. */
export const isRedirect = ({ status }: Pick<Entry, 'status'>) =>
  status >= 300 && status < 400 && status !== 304

const withoutFragment = (url: string) => url.split('#', 1)[0]!

/** Where a redirect leads, or empty when the capture doesn't tell. */
function targetOf({ url, raw: { response } }: Entry): string {
  const target = response?.redirectURL || findHeader(response?.headers, 'location')
  // Most are only a path, to go to on the same server.
  return target && URL.canParse(target, url) ? withoutFragment(new URL(target, url).href) : ''
}

const byStart = (a: Entry, b: Entry) => a.startTime - b.startTime

/** Redirects with the request that each led to, which can be a redirect itself. */
export function redirectChains(entries: readonly Entry[]): Entry[][] {
  const redirects = groupBy(entries.filter(isRedirect).sort(byStart), targetOf)
  redirects.delete('')
  if (!redirects.size) return []

  const next = new Map<Entry, Entry>()
  const requests = groupBy(entries, (e) => withoutFragment(e.url))
  for (const [url, sources] of redirects) {
    const targets = (requests.get(url) ?? []).toSorted(byStart)
    // Both are in the order they were sent, and no two redirects lead to the same request.
    let at = 0
    for (const source of sources) {
      while (at < targets.length && (targets[at] === source || byStart(targets[at]!, source) < 0)) at++
      const target = targets[at++]
      if (target) next.set(source, target)
    }
  }

  const reached = new Set(next.values())
  return [...next.keys()]
    .filter((e) => !reached.has(e))
    .map((first) => {
      const chain = [first]
      for (let hop = next.get(first); hop; hop = next.get(hop)) chain.push(hop)
      return chain
    })
}
