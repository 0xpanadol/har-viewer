import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu'
import { isHeading, type ListRow } from '@/har/pages'
import { cachedMatchLocations, tabForMatch } from '@/har/search'
import type { Entry } from '@/har/types'
import { useAppStore } from '@/store'
import {
  selectCheckedSet,
  selectDuplicates,
  selectEntryMap,
  selectFollowedSide,
  selectIsGrouped,
  selectListedEntries,
  selectPageMap,
  selectPinnedSet,
  selectTimeScale,
} from '@/store/selectors'
import { idsBetween } from '@/store/selection-slice'
import { EntryContextMenuContent } from '../entry-actions/entry-menus'
import { NewRequests } from '../live/new-requests'
import { PageContextMenuContent } from '../pages/page-menus'
import { ROW_HEIGHT, type ColumnLayout } from './columns'
import { PageRow } from './page-row'
import { RequestRow } from './request-row'
import { useVirtualRows } from './use-virtual-rows'

type MenuTarget = { entryId: number } | { pageId: string }

/** The rows of the table. They are there as long as there are any, and then remember their place. */
export function RequestList({ rows, layout }: { rows: ListRow[]; layout: ColumnLayout }) {
  const grouped = useAppStore(selectIsGrouped)
  const pages = useAppStore(selectPageMap)
  const timeScale = useAppStore(selectTimeScale)
  const selectedId = useAppStore((s) => s.selectedId)
  const checked = useAppStore(selectCheckedSet)
  const pinned = useAppStore(selectPinnedSet)
  const notes = useAppStore((s) => s.notes)
  const duplicates = useAppStore(selectDuplicates)
  const urlPreviews = useAppStore((s) => s.urlPreviews)
  const query = useAppStore((s) => s.query)
  const useRegex = useAppStore((s) => s.useRegex)

  const scrollRef = useRef<HTMLDivElement>(null)
  /** The row a Shift-click extends from. By id, because sorting and filtering move rows around. */
  const anchorId = useRef<number | null>(null)
  const [menuTarget, setMenuTarget] = useState<MenuTarget | null>(null)
  const menuEntry = useAppStore((s) =>
    menuTarget && 'entryId' in menuTarget ? selectEntryMap(s).get(menuTarget.entryId) : undefined,
  )
  const menuPage =
    menuTarget && 'pageId' in menuTarget
      ? rows.filter(isHeading).find((heading) => heading.page.id === menuTarget.pageId)
      : undefined

  // Restore the persisted scroll offset once, then keep it updated.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const state = useAppStore.getState()
    if (selectFollowedSide(state) === null) el.scrollTop = state.scrollTop
    let timer: ReturnType<typeof setTimeout>
    const onScroll = () => {
      clearTimeout(timer)
      timer = setTimeout(() => useAppStore.getState().setScrollTop(el.scrollTop), 200)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      clearTimeout(timer)
      el.removeEventListener('scroll', onScroll)
    }
  }, [])

  // After the offset is restored, so that the selection has the last word on it.
  const { items, height, newRequests, place, beforeFold } = useVirtualRows(rows, ROW_HEIGHT, scrollRef)

  const onSelect = (entry: Entry) => {
    const { scope, inspectorTab, inspect } = useAppStore.getState()
    const tab = tabForMatch(cachedMatchLocations(entry, query, useRegex), scope, inspectorTab)
    inspect(entry.id, tab ?? undefined)
  }

  const onCheck = (entry: Entry, shiftKey: boolean) => {
    const state = useAppStore.getState()
    const range =
      shiftKey && anchorId.current !== null
        ? idsBetween(selectListedEntries(state), anchorId.current, entry.id)
        : []
    if (range.length) state.setChecked(range, true)
    else state.toggleChecked(entry.id)
    anchorId.current = entry.id
  }

  const onContextMenu = (event: MouseEvent) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-entry-id],[data-page-id]')
    if (!row) return event.preventDefault()
    const { entryId, pageId } = row.dataset
    setMenuTarget(pageId === undefined ? { entryId: Number(entryId) } : { pageId })
  }

  return (
    <ContextMenu onOpenChange={(open) => !open && setMenuTarget(null)}>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <ContextMenuTrigger asChild>
          <div
            ref={scrollRef}
            onContextMenu={onContextMenu}
            // The heading leaves the same room for a scrollbar, so that the columns line up.
            className="relative min-h-0 flex-1 [scrollbar-gutter:stable] overflow-x-hidden overflow-y-auto"
          >
            <div className="relative w-full" style={{ height }}>
              {items.map((item) => {
                const entry = rows[item.index]
                if (!entry) return null
                if (isHeading(entry)) {
                  return (
                    <PageRow
                      key={item.key}
                      heading={entry}
                      index={item.index}
                      checked={checked}
                      onToggle={() => beforeFold(item)}
                      {...place(item)}
                    />
                  )
                }
                const page = pages.get(entry.page)
                return (
                  <RequestRow
                    key={item.key}
                    entry={entry}
                    index={item.index}
                    offset={item.start}
                    columns={layout.columns}
                    selected={entry.id === selectedId}
                    checked={checked.has(entry.id)}
                    pinned={pinned.has(entry.id)}
                    duplicate={duplicates.has(entry.id)}
                    note={notes[entry.id]?.text}
                    preview={urlPreviews}
                    locations={cachedMatchLocations(entry, query, useRegex)}
                    page={page}
                    timeScale={(grouped && page?.range) || timeScale}
                    onSelect={onSelect}
                    onCheck={onCheck}
                  />
                )
              })}
            </div>
          </div>
        </ContextMenuTrigger>
        {newRequests > 0 && (
          // Everything in a grid is in a row.
          <div role="row">
            <div role="gridcell">
              <NewRequests count={newRequests} />
            </div>
          </div>
        )}
      </div>
      {menuEntry && <EntryContextMenuContent entry={menuEntry} />}
      {menuPage && <PageContextMenuContent heading={menuPage} />}
    </ContextMenu>
  )
}
