import { Radio, SearchX } from 'lucide-react'
import type { RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { useAppStore } from '@/store'
import { selectCheckedSet, selectRows, useVisibleEntries } from '@/store/selectors'
import { TABLE_ID, tableStyle } from './column-sizing'
import type { ColumnLayout } from './columns'
import { RequestList } from './request-list'
import { TableHeader } from './table-header'

interface RequestTableProps {
  layout: ColumnLayout
  /** Tells how much room there is for the columns. */
  headerRef: RefObject<HTMLDivElement | null>
}

function NoRequests() {
  const isWaiting = useAppStore((s) => s.source === 'live' && s.entries.length === 0)
  return isWaiting ? (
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
}

export function RequestTable({ layout, headerRef }: RequestTableProps) {
  const entries = useVisibleEntries()
  const rows = useAppStore(selectRows)
  const checked = useAppStore(selectCheckedSet)

  const allChecked = entries.length > 0 && entries.every((e) => checked.has(e.id))
  const someChecked = !allChecked && entries.some((e) => checked.has(e.id))
  const toggleAll = () =>
    useAppStore.getState().setChecked(
      entries.map((e) => e.id),
      !allChecked,
    )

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
      {entries.length ? <RequestList rows={rows} layout={layout} /> : <NoRequests />}
    </div>
  )
}
