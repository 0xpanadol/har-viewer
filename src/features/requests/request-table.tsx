import { Radio, SearchX } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu'
import { EmptyState } from '@/components/ui/empty-state'
import { duplicateKey } from '@/har/issues'
import { isHeading } from '@/har/pages'
import { bestTabForMatch, cachedMatchLocations } from '@/har/search'
import type { Entry } from '@/har/types'
import { useAppStore } from '@/store'
import {
  selectCheckedSet,
  selectDuplicateKeys,
  selectEntryMap,
  selectIsGrouped,
  selectListedEntries,
  selectPageMap,
  selectPinnedSet,
  selectRows,
  selectTimeScale,
  useVisibleEntries,
} from '@/store/selectors'
import { idsBetween } from '@/store/selection-slice'
import { EntryContextMenuContent } from '../entry-actions/entry-menus'
import { PageContextMenuContent } from '../pages/page-menus'
import { TABLE_ID, tableStyle } from './column-sizing'
import { ROW_HEIGHT, type ColumnLayout } from './columns'
import { PageRow } from './page-row'
import { RequestRow } from './request-row'
import { TableHeader } from './table-header'
import { useVirtualRows } from './use-virtual-rows'

type MenuTarget = { entryId: number } | { pageId: string }

interface RequestTableProps {
  layout: ColumnLayout
  /** Tells how much room there is for the columns. */
  headerRef: RefObject<HTMLDivElement | null>
}

export function RequestTable({ layout, headerRef }: RequestTableProps) {
  const entries = useVisibleEntries()
  const rows = useAppStore(selectRows)
  const grouped = useAppStore(selectIsGrouped)
  const pages = useAppStore(selectPageMap)
  const timeScale = useAppStore(selectTimeScale)
  const source = useAppStore((s) => s.source)
  const totalCount = useAppStore((s) => s.entries.length)
  const selectedId = useAppStore((s) => s.selectedId)
  const checked = useAppStore(selectCheckedSet)
  const pinned = useAppStore(selectPinnedSet)
  const notes = useAppStore((s) => s.notes)
  const duplicates = useAppStore(selectDuplicateKeys)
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
    el.scrollTop = useAppStore.getState().scrollTop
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
  const { items, height, place, beforeFold } = useVirtualRows(rows, ROW_HEIGHT, scrollRef)

  const onSelect = (entry: Entry) => {
    const tab = bestTabForMatch(cachedMatchLocations(entry, query, useRegex))
    useAppStore.getState().inspect(entry.id, tab ?? undefined)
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

  const allChecked = entries.length > 0 && entries.every((e) => checked.has(e.id))
  const someChecked = !allChecked && entries.some((e) => checked.has(e.id))
  const toggleAll = () =>
    useAppStore.getState().setChecked(
      entries.map((e) => e.id),
      !allChecked,
    )

  const onContextMenu = (event: MouseEvent) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-entry-id],[data-page-id]')
    if (!row) return event.preventDefault()
    const { entryId, pageId } = row.dataset
    setMenuTarget(pageId === undefined ? { entryId: Number(entryId) } : { pageId })
  }

  return (
    <div
      id={TABLE_ID}
      role="grid"
      aria-rowcount={rows.length + 1}
      aria-label="Requests"
      className="@container flex min-h-0 flex-1 flex-col"
      style={tableStyle(layout)}
    >
      <TableHeader
        layout={layout}
        headerRef={headerRef}
        allChecked={allChecked}
        someChecked={someChecked}
        onToggleAll={toggleAll}
      />
      {entries.length === 0 ? (
        source === 'live' && totalCount === 0 ? (
          <EmptyState
            icon={<Radio />}
            title="Waiting for requests"
            description="Traffic from the live stream appears here as it happens."
            className="flex-1"
          />
        ) : (
          <EmptyState
            icon={<SearchX />}
            title="No requests match"
            description="Try a different search, or remove some filters."
            action={
              <Button size="sm" onClick={() => useAppStore.getState().resetFilters()}>
                Clear filters
              </Button>
            }
            className="flex-1"
          />
        )
      ) : (
        <ContextMenu onOpenChange={(open) => !open && setMenuTarget(null)}>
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
                      duplicate={duplicates.has(duplicateKey(entry))}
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
          {menuEntry && <EntryContextMenuContent entry={menuEntry} />}
          {menuPage && <PageContextMenuContent heading={menuPage} />}
        </ContextMenu>
      )}
    </div>
  )
}
