import { useVirtualizer } from '@tanstack/react-virtual'
import { Radio, SearchX } from 'lucide-react'
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Button } from '@/components/ui/button'
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu'
import { EmptyState } from '@/components/ui/empty-state'
import { bestTabForMatch, cachedMatchLocations } from '@/har/search'
import type { Entry } from '@/har/types'
import { useElementWidth } from '@/hooks/use-element-size'
import { useAppStore } from '@/store'
import {
  selectCheckedSet,
  selectDuplicateKeys,
  selectEntryMap,
  selectPinnedSet,
  useCriteria,
  useVisibleEntries,
} from '@/store/selectors'
import { idsBetween } from '@/store/selection-slice'
import { EntryContextMenuContent } from '../entry-actions/entry-menus'
import { fitColumns, gridTemplate, ROW_HEIGHT } from './columns'
import { RequestRow } from './request-row'
import { TableHeader } from './table-header'

export function RequestTable() {
  const entries = useVisibleEntries()
  const source = useAppStore((s) => s.source)
  const totalCount = useAppStore((s) => s.entries.length)
  const preferredColumns = useAppStore((s) => s.columns)
  const selectedId = useAppStore((s) => s.selectedId)
  const checked = useAppStore(selectCheckedSet)
  const pinned = useAppStore(selectPinnedSet)
  const notes = useAppStore((s) => s.notes)
  const duplicates = useAppStore(selectDuplicateKeys)
  const urlPreviews = useAppStore((s) => s.urlPreviews)
  const criteria = useCriteria()
  const { query, useRegex } = criteria
  const sort = useAppStore((s) => s.sort)
  const range = useAppStore((s) => s.range)

  const rootRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const width = useElementWidth(rootRef)
  const columns = useMemo(() => fitColumns(preferredColumns, width), [preferredColumns, width])
  /** The row a Shift-click extends from. By id, because sorting and filtering move rows around. */
  const anchorId = useRef<number | null>(null)
  const [menuEntryId, setMenuEntryId] = useState<number | null>(null)
  const menuEntry = useAppStore((s) =>
    menuEntryId === null ? undefined : selectEntryMap(s).get(menuEntryId),
  )

  // TanStack Virtual is opaque to the React Compiler, which therefore skips this component;
  // row callbacks below are memoized by hand so RequestRow's memo() still holds.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
    getItemKey: (index) => entries[index]?.id ?? index,
  })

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

  // Keep the selection visible when it moves, or when a filter, sort or pin rearranges the rows.
  // Not whenever the rows change: a live capture adds some all the time while the user scrolls.
  const revealSelection = useEffectEvent(() => {
    if (selectedId === null) return
    const index = entries.findIndex((e) => e.id === selectedId)
    if (index >= 0) virtualizer.scrollToIndex(index, { align: 'auto' })
  })
  useEffect(() => revealSelection(), [selectedId, criteria, sort, pinned])

  const onSelect = useCallback(
    (entry: Entry) => {
      const tab = bestTabForMatch(cachedMatchLocations(entry, query, useRegex))
      useAppStore.getState().inspect(entry.id, tab ?? undefined)
    },
    [query, useRegex],
  )

  const onCheck = useCallback(
    (entry: Entry, shiftKey: boolean) => {
      const state = useAppStore.getState()
      const range =
        shiftKey && anchorId.current !== null ? idsBetween(entries, anchorId.current, entry.id) : []
      if (range.length) state.setChecked(range, true)
      else state.toggleChecked(entry.id)
      anchorId.current = entry.id
    },
    [entries],
  )

  const allChecked = entries.length > 0 && entries.every((e) => checked.has(e.id))
  const someChecked = !allChecked && entries.some((e) => checked.has(e.id))
  const toggleAll = () =>
    useAppStore.getState().setChecked(
      entries.map((e) => e.id),
      !allChecked,
    )

  const onContextMenu = (event: MouseEvent) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-entry-id]')
    if (!row) return event.preventDefault()
    setMenuEntryId(Number(row.dataset.entryId))
  }

  const template = useMemo(() => gridTemplate(columns), [columns])
  const duration = range.end - range.start

  return (
    <div
      ref={rootRef}
      role="grid"
      aria-rowcount={entries.length + 1}
      aria-label="Requests"
      className="flex min-h-0 flex-1 flex-col"
    >
      <TableHeader
        columns={columns}
        template={template}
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
        <ContextMenu onOpenChange={(open) => !open && setMenuEntryId(null)}>
          <ContextMenuTrigger asChild>
            <div
              ref={scrollRef}
              onContextMenu={onContextMenu}
              className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
            >
              <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
                {virtualizer.getVirtualItems().map((item) => {
                  const entry = entries[item.index]!
                  return (
                    <RequestRow
                      key={item.key}
                      entry={entry}
                      index={item.index}
                      offset={item.start}
                      template={template}
                      columns={columns}
                      selected={entry.id === selectedId}
                      checked={checked.has(entry.id)}
                      pinned={pinned.has(entry.id)}
                      duplicate={duplicates.has(`${entry.method} ${entry.url}`)}
                      note={notes[entry.id]?.text}
                      preview={urlPreviews}
                      locations={cachedMatchLocations(entry, query, useRegex)}
                      captureStart={range.start}
                      captureDuration={duration}
                      onSelect={onSelect}
                      onCheck={onCheck}
                    />
                  )
                })}
              </div>
            </div>
          </ContextMenuTrigger>
          {menuEntry && <EntryContextMenuContent entry={menuEntry} />}
        </ContextMenu>
      )}
    </div>
  )
}
