import { ListFilter } from 'lucide-react'
import { useState } from 'react'
import { StatTile } from '@/components/charts'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { profilePerformance, summarize, topBy } from '@/har/metrics'
import type { Page } from '@/har/pages'
import {
  formatBytes,
  formatDuration,
  formatNumber,
  formatPercent,
  formatTimestamp,
  pluralize,
} from '@/lib/format'
import { useAppStore } from '@/store'
import { selectPages } from '@/store/selectors'
import { showOnly } from '../filters/filter-actions'
import { BreakdownCard } from './breakdown-card'
import { ContentTypeCard, StatusCard } from './distribution-cards'
import { PagesCard } from './pages-card'
import { CachingCard, ProtocolCard, TimingCard, TopRequestsCard } from './performance-cards'

function LoadTiles({ page }: { page: Page | undefined }) {
  return (
    <>
      <StatTile
        label="DOMContentLoaded"
        value={formatDuration(page?.domContentLoaded)}
        hint={page?.domContentLoaded ? 'From page timings' : 'Not recorded'}
      />
      <StatTile
        label="Load"
        value={formatDuration(page?.load)}
        hint={page?.load ? 'From page timings' : 'Not recorded'}
      />
    </>
  )
}

/** Load times only mean something for one page, so several are summed up by the slowest. */
function PagesTiles({ pages }: { pages: readonly Page[] }) {
  const numbered = pages.filter((page) => page.number > 0)
  const others = pages.find((page) => page.number === 0)
  const slowest = numbered.reduce<Page | undefined>(
    (slow, page) => (page.load !== null && page.load > (slow?.load ?? 0) ? page : slow),
    undefined,
  )
  return (
    <>
      <StatTile
        label="Pages"
        value={formatNumber(numbered.length)}
        hint={others && `and ${pluralize(others.requests, 'other request')}`}
      />
      <StatTile
        label="Slowest load"
        value={formatDuration(slowest?.load)}
        hint={slowest?.title ?? 'Not recorded'}
      />
    </>
  )
}

export function OverviewView() {
  const allEntries = useAppStore((s) => s.entries)
  const log = useAppStore((s) => s.log)
  const fileName = useAppStore((s) => s.fileName)
  const pages = useAppStore(selectPages)
  const [pickedId, setPickedId] = useState<string | null>(null)
  const hasSeveral = pages.length > 1
  const picked = hasSeveral ? pages.find((page) => page.id === pickedId) : undefined
  const page = picked ?? (hasSeveral ? undefined : pages[0])
  const entries = picked ? allEntries.filter((e) => e.page === picked.id) : allEntries

  const summary = summarize(entries)
  const profile = profilePerformance(entries)

  return (
    <div className="@container h-full overflow-y-auto">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 p-4 @3xl:p-6">
        <header className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Overview</h1>
            <p className="text-xs text-muted-foreground">
              {fileName} · captured {formatTimestamp((page ?? pages[0])?.startTime)}
              {log?.creator && ` · ${log.creator.name} ${log.creator.version}`}
            </p>
          </div>
          {hasSeveral && (
            <div className="flex min-w-0 items-center gap-2">
              {picked && (
                <Button size="sm" variant="ghost" onClick={() => showOnly('pages', picked.id)}>
                  <ListFilter /> Show requests
                </Button>
              )}
              <Select
                aria-label="Page"
                value={picked ? pages.indexOf(picked) : -1}
                onChange={(e) => setPickedId(pages[Number(e.target.value)]?.id ?? null)}
                className="w-72 max-w-full"
              >
                <option value={-1}>All pages</option>
                {pages.map(({ id, number, title }, i) => (
                  <option key={id} value={i}>
                    {number ? `${number}. ${title}` : title}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </header>

        <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @6xl:grid-cols-6">
          <StatTile
            label="Requests"
            value={formatNumber(summary.requests)}
            hint={`${formatNumber(summary.domains)} domains`}
          />
          <StatTile
            label="Transferred"
            value={formatBytes(summary.transferredBytes)}
            hint={`${formatBytes(summary.contentBytes)} resources`}
          />
          <StatTile
            label="Finish"
            value={formatDuration(page?.finish ?? summary.finish)}
            hint="First start to last byte"
          />
          {page ? <LoadTiles page={page} /> : <PagesTiles pages={pages} />}
          <StatTile
            label="Failed"
            value={formatNumber(summary.errors)}
            hint={
              summary.requests
                ? `${formatPercent(summary.errors / summary.requests, 1)} of requests`
                : undefined
            }
            tone={summary.errors ? 'danger' : 'default'}
          />
        </div>

        {hasSeveral && !picked && <PagesCard pages={pages} entries={entries} onPick={setPickedId} />}

        <div className="grid gap-4 @4xl:grid-cols-2">
          <StatusCard entries={entries} />
          <ContentTypeCard entries={entries} />
        </div>

        <BreakdownCard entries={entries} pageId={picked?.id} />

        <div className="grid gap-4 @4xl:grid-cols-2 @6xl:grid-cols-3">
          <TimingCard profile={profile} />
          <CachingCard profile={profile} />
          <ProtocolCard profile={profile} total={entries.length} />
        </div>

        <div className="grid gap-4 @4xl:grid-cols-2">
          <TopRequestsCard
            title="Slowest requests"
            entries={topBy(entries, (e) => e.time, 6)}
            metric={(e) => formatDuration(e.time)}
          />
          <TopRequestsCard
            title="Largest responses"
            entries={topBy(entries, (e) => e.size, 6)}
            metric={(e) => formatBytes(e.size)}
          />
        </div>
      </div>
    </div>
  )
}
