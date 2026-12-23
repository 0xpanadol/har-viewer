import { newestSide } from '@/har/filter'
import type { Entry } from '@/har/types'
import { endingAt } from '@/lib/time-scale'
import type { AppState, SliceCreator } from './types'

export interface LiveSlice {
  /**
   * What had come in of a live capture when the user turned to something in particular. Null while the
   * views follow it, which is to keep the newest requests in view.
   */
  seenEntries: Entry[] | null

  setFollowing: (following: boolean) => void
}

export const isFollowing = ({ source, seenEntries }: AppState): boolean =>
  source === 'live' && seenEntries === null

/** Goes along with changes that take the user somewhere else than to the newest requests. */
export const unfollowed = (s: AppState): Pick<AppState, 'seenEntries'> => ({
  seenEntries: s.source === 'live' ? (s.seenEntries ?? s.entries) : null,
})

export const createLiveSlice: SliceCreator<LiveSlice> = (set, get) => ({
  seenEntries: null,

  setFollowing: (following) => {
    const s = get()
    if (s.source !== 'live') return
    if (!following) set(unfollowed(s))
    else
      set({
        seenEntries: null,
        zooms: endingAt(s.zooms, s.range.end),
        // Any other order has the newest requests all over the list.
        sort: newestSide(s.sort) ? s.sort : { column: null, direction: 'asc' },
      })
  },
})
