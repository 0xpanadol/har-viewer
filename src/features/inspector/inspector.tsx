import { MousePointerClick } from 'lucide-react'
import { useState, type ComponentType } from 'react'
import { ErrorBoundary } from '@/components/error-boundary'
import { MIN_QUERY } from '@/components/find-query'
import { EmptyState } from '@/components/ui/empty-state'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { InspectorTab } from '@/har/search'
import type { Entry } from '@/har/types'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/store'
import { useSelectedEntry } from '@/store/selectors'
import { FindArea } from './find-area'
import { FIND_INPUT_ID } from './find-bar'
import { InspectorHeader } from './inspector-header'
import { inspectorTabs } from './inspector-tabs'
import { CookiesTab } from './tabs/cookies-tab'
import { HeadersTab } from './tabs/headers-tab'
import { PayloadTab } from './tabs/payload-tab'
import { RawTab } from './tabs/raw-tab'
import { ResponseTab } from './tabs/response-tab'
import { TimingTab } from './tabs/timing-tab'
import { WebSocketTab } from './tabs/websocket-tab'

const TAB_CONTENT: Record<InspectorTab, ComponentType<{ entry: Entry }>> = {
  headers: HeadersTab,
  payload: PayloadTab,
  response: ResponseTab,
  cookies: CookiesTab,
  timing: TimingTab,
  websocket: WebSocketTab,
  raw: RawTab,
}

/** Tabs whose content manages its own scrolling (toolbars stay pinned). */
const SELF_SCROLLING = new Set<InspectorTab>(['response'])

/**
 * What to find in a request: the same as in the list, until the user looks for something else. It stays
 * from one request to the next.
 */
function useFindText() {
  // Matches are marked by text, which a regex isn't.
  const searched = useAppStore((s) => (s.useRegex || s.query.length < MIN_QUERY ? '' : s.query))
  const [find, setFind] = useState({ searched, text: searched })
  if (find.searched !== searched) setFind({ searched, text: searched })
  return [find.text, (text: string) => setFind({ searched, text })] as const
}

interface InspectorPanelProps {
  entry: Entry
  find: string
  onFindChange: (text: string) => void
}

function InspectorPanel({ entry, find, onFindChange }: InspectorPanelProps) {
  const tab = useAppStore((s) => s.inspectorTab)
  const setTab = useAppStore((s) => s.setInspectorTab)
  const tabs = inspectorTabs(entry)
  const active = tabs.some((t) => t.id === tab) ? tab : 'headers'
  const Content = TAB_CONTENT[active]

  return (
    <div className="flex h-full min-h-0 flex-col bg-panel">
      <InspectorHeader entry={entry} />
      <Tabs value={active} onValueChange={(v) => setTab(v as InspectorTab)}>
        <TabsList className="border-b px-4" aria-label="Request details">
          {tabs.map((t) => (
            <TabsTrigger key={t.id} value={t.id}>
              {t.label}
              {t.count !== undefined && (
                <span className="text-xs font-normal text-subtle-foreground tabular">{t.count}</span>
              )}
              {t.dot && <span className="size-1.5 rounded-full bg-primary/70" aria-label="has content" />}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <FindArea
        scope={active}
        inputId={FIND_INPUT_ID}
        placeholder="Find in headers, payload, response…"
        query={find}
        onQueryChange={onFindChange}
        role="tabpanel"
        aria-label={active}
        className={cn('min-h-0 flex-1', SELF_SCROLLING.has(active) ? 'overflow-hidden' : 'overflow-y-auto')}
      >
        <ErrorBoundary key={active} label="This tab">
          <Content entry={entry} />
        </ErrorBoundary>
      </FindArea>
    </div>
  )
}

export function Inspector() {
  const entry = useSelectedEntry()
  const [find, setFind] = useFindText()
  if (!entry) {
    return (
      <div className="flex h-full items-center bg-panel">
        <EmptyState
          icon={<MousePointerClick />}
          title="No request selected"
          description="Choose a request to inspect its headers, payload, response and timing."
        />
      </div>
    )
  }
  return <InspectorPanel key={entry.id} entry={entry} find={find} onFindChange={setFind} />
}
