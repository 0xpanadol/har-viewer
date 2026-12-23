import { useShallow } from 'zustand/react/shallow'
import { countAnnotations, NO_MARKS, type Annotations, type Marks } from '@/har/annotations'
import { mainHost, type CaptureInfo } from '@/har/capture-info'
import { computeFacets, countValues } from '@/har/facets'
import {
  applyTimeWindow,
  CRITERIA_KEYS,
  EMPTY_CRITERIA,
  filterEntries,
  newestSide,
  pinFirst,
  sortEntries,
  type FilterCriteria,
} from '@/har/filter'
import { detectIssues, duplicateGroups, issueCount } from '@/har/issues'
import { isRequest, listByPage, pagesOf, rangeOfPages, type ListRow, type Page } from '@/har/pages'
import type { CaptureRange, Entry, ValidationIssue } from '@/har/types'
import { validateHar } from '@/har/validate'
import { memoizeOne } from '@/lib/memo'
import { pick } from '@/lib/pick'
import { useAppStore, type AppState } from './index'
import { isFollowing } from './live-slice'

/*
 * Derived data is computed once per relevant state change and shared by every subscriber.
 * Each selector is memoized on the exact state fields it reads, so it returns a stable
 * reference (no re-render) when unrelated state changes.
 */

let criteria: FilterCriteria = EMPTY_CRITERIA

export function selectCriteria(s: AppState): FilterCriteria {
  if (CRITERIA_KEYS.some((key) => s[key] !== criteria[key])) criteria = pick(s, CRITERIA_KEYS)
  return criteria
}

const asSet = () => memoizeOne((ids: number[]) => new Set(ids))
const checkedSet = asSet()
const pinnedSet = asSet()

export const selectCheckedSet = (s: AppState) => checkedSet(s.checkedIds)
export const selectPinnedSet = (s: AppState) => pinnedSet(s.pinnedIds)

const marks = memoizeOne((notes: Annotations['notes'], pinned: ReadonlySet<number>): Marks => ({
  notes,
  pinned,
}))
export const selectMarks = (s: AppState): Marks => marks(s.notes, selectPinnedSet(s))

const facetFiltered = memoizeOne(filterEntries)

/** Every filter except the time window — what the histogram plots. */
export const selectFilteredEntries = (s: AppState): Entry[] =>
  // Other filters don't look at notes and pins, so changing one doesn't filter everything again.
  facetFiltered(s.entries, selectCriteria(s), s.query || s.marks.length ? selectMarks(s) : NO_MARKS)

const visible = memoizeOne(
  (
    base: Entry[],
    window: FilterCriteria['timeWindow'],
    start: number,
    sort: AppState['sort'],
    pinned: ReadonlySet<number>,
  ) => pinFirst(sortEntries(applyTimeWindow(base, window, start), sort), pinned),
)

/** The requests to show: filtered, windowed, sorted, pinned first. */
export const selectVisibleEntries = (s: AppState): Entry[] =>
  visible(selectFilteredEntries(s), s.timeWindow, s.range.start, s.sort, selectPinnedSet(s))

const pages = memoizeOne(pagesOf)
/** In the order they were opened. A capture that doesn't know about pages has a single one. */
export const selectPages = (s: AppState): Page[] => pages(s.log?.pages, s.entries)

const pagesById = memoizeOne((all: Page[]) => new Map(all.map((page) => [page.id, page])))
export const selectPageMap = (s: AppState) => pagesById(selectPages(s))

const pagesOfEntries = memoizeOne((entries: Entry[], all: Page[]) => {
  if (all.length < 2) return entries.length ? all : []
  const shown = new Set(entries.map((e) => e.page))
  return all.filter((page) => shown.has(page.id))
})
/** Those that have requests to show. */
export const selectVisiblePages = (s: AppState): Page[] =>
  pagesOfEntries(selectVisibleEntries(s), selectPages(s))

const timeScale = memoizeOne(rangeOfPages)
/** What the time axis has to cover to show the visible requests along with the pages they belong to. */
export const selectTimeScale = (s: AppState): CaptureRange => timeScale(selectVisiblePages(s))

export const selectIsGrouped = (s: AppState): boolean => s.groupByPage && selectPages(s).length > 1

const grouped = memoizeOne(listByPage)
/** The visible requests, with a heading above those of each page when they are grouped. */
export const selectRows = (s: AppState): ListRow[] =>
  selectIsGrouped(s)
    ? grouped(selectVisibleEntries(s), selectPages(s), selectPinnedSet(s), s.collapsedPages)
    : selectVisibleEntries(s)

const withoutHeadings = memoizeOne((rows: ListRow[]) => rows.filter(isRequest))
/** The requests as they are listed, without those of collapsed pages. */
export const selectListedEntries = (s: AppState): Entry[] =>
  selectIsGrouped(s) ? withoutHeadings(selectRows(s)) : selectVisibleEntries(s)

const checkedAmong = memoizeOne((entries: Entry[], checked: ReadonlySet<number>) =>
  entries.filter((e) => checked.has(e.id)).map((e) => e.id),
)

/** Which end of the list to stay at to follow a live capture; null when not to. */
export const selectFollowedSide = (s: AppState) => (isFollowing(s) ? newestSide(s.sort) : null)

const seenIds = memoizeOne((entries: Entry[] | null) => new Set(entries?.map((e) => e.id)))
/** Ids of what had come in when the list stopped following a live capture. */
export const selectSeenSet = (s: AppState): ReadonlySet<number> => seenIds(s.seenEntries)

/** Ticks outlive filter changes, so some may be out of sight. Deleting only ever applies to these. */
export const selectVisibleCheckedIds = (s: AppState): number[] =>
  s.checkedIds.length ? checkedAmong(selectVisibleEntries(s), selectCheckedSet(s)) : s.checkedIds

const checkedEntries = memoizeOne((entries: Entry[], checked: ReadonlySet<number>) =>
  entries.filter((e) => checked.has(e.id)),
)
/** What bulk actions are about: the ticked requests when there are any, otherwise everything visible. */
export const selectTargetEntries = (s: AppState): Entry[] =>
  s.checkedIds.length ? checkedEntries(s.entries, selectCheckedSet(s)) : selectVisibleEntries(s)

const byId = memoizeOne((entries: Entry[]) => new Map(entries.map((e) => [e.id, e])))
export const selectEntryMap = (s: AppState) => byId(s.entries)

export const selectSelectedEntry = (s: AppState): Entry | undefined =>
  s.selectedId === null ? undefined : selectEntryMap(s).get(s.selectedId)

const annotations = memoizeOne(countAnnotations)
/** How many notes and pins there are, leaving out those on deleted requests. */
export const selectAnnotations = (s: AppState) => annotations(s.entries, selectMarks(s))

const targetAnnotations = memoizeOne(countAnnotations)
export const selectTargetAnnotations = (s: AppState) =>
  targetAnnotations(selectTargetEntries(s), selectMarks(s))

const host = memoizeOne(mainHost)
/** What the open capture is listed with once it is saved. */
export const selectCaptureInfo = (s: AppState): CaptureInfo => ({
  fileName: s.fileName,
  files: s.files,
  requests: s.entries.length,
  host: host(s.entries),
  startedAt: s.range.start,
  ...selectAnnotations(s),
})

const duplicates = memoizeOne(
  (entries: Entry[]): ReadonlySet<number> =>
    new Set(duplicateGroups(entries).flatMap((group) => group.map((e) => e.id))),
)
/** The ids of the requests that were sent more than once. */
export const selectDuplicates = (s: AppState) => duplicates(s.entries)

const facets = memoizeOne(computeFacets)
export const selectFacets = (s: AppState) => facets(s.entries)

const urlOptions = memoizeOne((entries: Entry[], picked: string[], hidden: string[] = []) =>
  countValues(entries, 'urls', [...picked, ...hidden]),
)
/** Only the URLs that are filtered on. There can be thousands, so they are picked from a request. */
export const selectUrlOptions = (s: AppState) => urlOptions(s.entries, s.urls, s.hidden.urls)

const issues = memoizeOne(detectIssues)
export const selectIssues = (s: AppState) => issues(s.entries)

const issueTotal = memoizeOne(issueCount)
export const selectIssueCount = (s: AppState) => issueTotal(selectIssues(s))

const NO_VALIDATION: ValidationIssue[] = []
const validation = memoizeOne(validateHar)
/** Live entries arrive incomplete by design, so only file captures are validated. */
export const selectValidation = (s: AppState): ValidationIssue[] =>
  s.log && s.source !== 'live' ? validation(s.log, s.entries) : NO_VALIDATION

/**
 * Whether the capture differs from the saved session. Entry lists are never mutated and undo
 * reinstates the previous list, so comparing references is exact.
 */
export const selectIsDirty = (s: AppState): boolean => s.savedEntries !== null && s.entries !== s.savedEntries

/* ─── Hooks ─── */

export const useVisibleEntries = () => useAppStore(selectVisibleEntries)
export const useFilteredEntries = () => useAppStore(selectFilteredEntries)
export const useSelectedEntry = () => useAppStore(selectSelectedEntry)
export const useCriteria = () => useAppStore(selectCriteria)
export const useHasCapture = () => useAppStore((s) => s.log !== null)

export function useEntryFlags(id: number) {
  return useAppStore(
    useShallow((s) => ({
      checked: selectCheckedSet(s).has(id),
      pinned: selectPinnedSet(s).has(id),
      note: s.notes[id]?.text,
    })),
  )
}
