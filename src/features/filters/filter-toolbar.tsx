import { PanelLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { countActiveFilters } from '@/har/filter'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'
import { useAppStore } from '@/store'
import { useCriteria, useVisibleEntries } from '@/store/selectors'
import { FollowButton } from '../live/follow-button'
import { ActiveFilters } from './active-filters'
import { toggleFilters, useFiltersShown } from './filter-panel'
import { KindBar } from './kind-bar'
import { SearchField } from './search-field'

/** Shared header for the filtered views (requests, waterfall, timeline). */
export function FilterToolbar({ actions }: { actions?: ReactNode }) {
  const filtersShown = useFiltersShown()
  const total = useAppStore((s) => s.entries.length)
  const shown = useVisibleEntries().length
  const active = countActiveFilters(useCriteria())

  return (
    <div className="@container flex shrink-0 flex-col gap-1.5 border-b px-3 py-2">
      <div className="flex items-center gap-2">
        <Tooltip content={filtersShown ? 'Hide filters' : 'Show filters'} shortcut={['F']}>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleFilters}
            aria-pressed={filtersShown}
            aria-label="Toggle filters"
            className={cn('relative', filtersShown && 'text-foreground')}
          >
            <PanelLeft />
            {active > 0 && !filtersShown && (
              <span className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" />
            )}
          </Button>
        </Tooltip>
        <SearchField className="max-w-xl flex-1" />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <span className="px-1 text-xs whitespace-nowrap text-muted-foreground tabular" aria-live="polite">
            {shown === total ? (
              <>{formatNumber(total)} requests</>
            ) : (
              <>
                <span className="font-medium text-foreground">{formatNumber(shown)}</span> of{' '}
                {formatNumber(total)}
              </>
            )}
          </span>
          <FollowButton />
          {actions}
        </div>
      </div>
      <KindBar />
      <ActiveFilters />
    </div>
  )
}
