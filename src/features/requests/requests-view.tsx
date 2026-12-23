import { FilterToolbar } from '../filters/filter-toolbar'
import { GroupByPageButton } from '../pages/group-by-page-button'
import { ColumnsMenu } from './columns-menu'
import { RequestTable } from './request-table'
import { TimeHistogram } from './time-histogram'

export function RequestsView() {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <FilterToolbar
        actions={
          <>
            <GroupByPageButton />
            <ColumnsMenu />
          </>
        }
      />
      <TimeHistogram />
      <RequestTable />
    </div>
  )
}
