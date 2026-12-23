import { STATUS_DOT } from '@/components/status-colors'
import { Button } from '@/components/ui/button'
import { FACET_LABELS, STATUS_LABELS, type FacetKind } from '@/har/facets'
import { countActiveFilters, parseByteSize } from '@/har/filter'
import type { StatusGroup } from '@/har/types'
import { cn } from '@/lib/cn'
import { formatBytes, shortenStart } from '@/lib/format'
import { useAppStore } from '@/store'
import { selectFacets, selectPages, selectUrlOptions, useCriteria } from '@/store/selectors'
import { FacetList, FacetSection } from './facet-section'
import { MarkSection } from './mark-section'
import { RangeFacet } from './range-facet'
import { SavedViews } from './saved-views'

const DURATION_PRESETS = [
  { label: '> 100 ms', min: 100 },
  { label: '> 500 ms', min: 500 },
  { label: '> 1 s', min: 1000 },
  { label: '> 3 s', min: 3000 },
]

const SIZE_PRESETS = [
  { label: '> 10 KB', min: 10 * 1024 },
  { label: '> 100 KB', min: 100 * 1024 },
  { label: '> 1 MB', min: 1024 * 1024 },
]

const parseMs = (input: string) => {
  const n = Number(input.replace(/ms$/i, '').trim())
  return Number.isFinite(n) && n >= 0 ? n : null
}

export function FilterSidebar({ className }: { className?: string }) {
  const facets = useAppStore(selectFacets)
  const criteria = useCriteria()
  const urls = useAppStore(selectUrlOptions)
  const pages = useAppStore(selectPages)
  const toggleFacet = useAppStore((s) => s.toggleFacet)
  const toggleHidden = useAppStore((s) => s.toggleHidden)
  const setFacet = useAppStore((s) => s.setFacet)
  const setTimeRange = useAppStore((s) => s.setTimeRange)
  const setSizeRange = useAppStore((s) => s.setSizeRange)
  const resetFilters = useAppStore((s) => s.resetFilters)
  const active = countActiveFilters(criteria)

  const listProps = (kind: FacetKind) => ({
    selected: criteria[kind],
    hidden: criteria.hidden[kind],
    onToggle: (value: string) => toggleFacet(kind, value),
    onOnly: (value: string) => setFacet(kind, [value]),
    onHide: (value: string) => toggleHidden(kind, value),
  })
  const sectionProps = (kind: FacetKind) => ({
    title: FACET_LABELS[kind],
    activeCount: criteria[kind].length + (criteria.hidden[kind]?.length ?? 0),
    onClear: () => setFacet(kind, []),
  })

  return (
    <aside aria-label="Filters" className={cn('flex w-60 shrink-0 flex-col border-r bg-panel', className)}>
      <div className="flex h-10 shrink-0 items-center justify-between border-b px-3.5">
        <span className="text-[13px] font-semibold">Filters</span>
        <Button variant="ghost" size="xs" onClick={resetFilters} disabled={active === 0}>
          Reset
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {pages.length > 1 && (
          <FacetSection {...sectionProps('pages')}>
            <FacetList
              options={pages.map((page) => ({ value: page.id, count: page.requests, page }))}
              {...listProps('pages')}
              limit={8}
              nameOf={({ page }) => page.title}
              renderLabel={({ page }) => (
                <span title={page.url || page.title}>
                  {page.number > 0 && (
                    <span className="mr-1.5 font-mono text-subtle-foreground tabular">{page.number}</span>
                  )}
                  {page.title}
                </span>
              )}
            />
          </FacetSection>
        )}

        <MarkSection />

        <FacetSection {...sectionProps('statuses')}>
          <FacetList
            options={facets.statuses}
            {...listProps('statuses')}
            renderLabel={(o) => (
              <span className="inline-flex items-center gap-2">
                <span className={cn('size-1.5 rounded-full', STATUS_DOT[o.value as StatusGroup])} />
                <span className="font-mono">{o.value}</span>
                <span className="text-subtle-foreground">{STATUS_LABELS[o.value as StatusGroup]}</span>
              </span>
            )}
          />
        </FacetSection>

        <FacetSection {...sectionProps('methods')}>
          <FacetList
            options={facets.methods}
            {...listProps('methods')}
            renderLabel={(o) => <span className="font-mono">{o.value}</span>}
          />
        </FacetSection>

        <FacetSection {...sectionProps('types')}>
          <FacetList options={facets.types} {...listProps('types')} limit={8} />
        </FacetSection>

        {facets.operations.length > 0 && (
          <FacetSection {...sectionProps('operations')}>
            <FacetList
              options={facets.operations}
              {...listProps('operations')}
              limit={8}
              renderLabel={(o) => (
                <span className="font-mono" title={o.value}>
                  {o.value}
                </span>
              )}
            />
          </FacetSection>
        )}

        <FacetSection {...sectionProps('domains')}>
          <FacetList
            options={facets.domains}
            {...listProps('domains')}
            limit={8}
            renderLabel={(o) => <span className="font-mono">{o.value || '(none)'}</span>}
          />
        </FacetSection>

        {urls.length > 0 && (
          <FacetSection {...sectionProps('urls')}>
            <FacetList
              options={urls}
              {...listProps('urls')}
              renderLabel={(o) => (
                <span className="font-mono" title={o.value}>
                  {shortenStart(o.value, 26)}
                </span>
              )}
            />
          </FacetSection>
        )}

        <FacetSection
          title="Duration"
          activeCount={criteria.minTime !== null || criteria.maxTime !== null ? 1 : 0}
          onClear={() => setTimeRange(null, null)}
          defaultOpen={false}
        >
          <RangeFacet
            min={criteria.minTime}
            max={criteria.maxTime}
            onChange={setTimeRange}
            parse={parseMs}
            format={(v) => String(v)}
            presets={DURATION_PRESETS}
            placeholder={['Min ms', 'Max ms']}
          />
        </FacetSection>

        <FacetSection
          title="Size"
          activeCount={criteria.minSize !== null || criteria.maxSize !== null ? 1 : 0}
          onClear={() => setSizeRange(null, null)}
          defaultOpen={false}
        >
          <RangeFacet
            min={criteria.minSize}
            max={criteria.maxSize}
            onChange={setSizeRange}
            parse={parseByteSize}
            format={(v) => formatBytes(v).replace(' ', '').toLowerCase()}
            presets={SIZE_PRESETS}
            placeholder={['Min (10kb)', 'Max']}
          />
        </FacetSection>

        <SavedViews />
      </div>
    </aside>
  )
}
