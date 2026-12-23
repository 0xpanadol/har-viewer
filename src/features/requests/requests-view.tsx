import { useRef } from 'react'
import { useElementWidth } from '@/hooks/use-element-size'
import { useAppStore } from '@/store'
import { FilterToolbar } from '../filters/filter-toolbar'
import { GroupByPageButton } from '../pages/group-by-page-button'
import { layoutColumns } from './columns'
import { ColumnsMenu } from './columns-menu'
import { RequestTable } from './request-table'
import { TimeHistogram } from './time-histogram'

export function RequestsView() {
  const columns = useAppStore((s) => s.columns)
  const columnWidths = useAppStore((s) => s.columnWidths)
  const headerRef = useRef<HTMLDivElement>(null)
  const layout = layoutColumns(columns, columnWidths, useElementWidth(headerRef))

  return (
    <div className="flex h-full min-h-0 flex-col">
      <FilterToolbar
        actions={
          <>
            <GroupByPageButton />
            <ColumnsMenu layout={layout} />
          </>
        }
      />
      <TimeHistogram />
      <RequestTable layout={layout} headerRef={headerRef} />
    </div>
  )
}
