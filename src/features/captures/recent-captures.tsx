import { Button } from '@/components/ui/button'
import { useSavedCaptures } from '@/hooks/use-saved-captures'
import { cn } from '@/lib/cn'
import { openSaved } from '@/services/capture'
import { useAppStore } from '@/store'
import { CaptureList } from './capture-list'

const SHOWN = 5

/** The captures used last, for going on with one of them. Takes no room when there are none. */
export function RecentCaptures({ className }: { className?: string }) {
  const captures = useSavedCaptures()
  const openDialog = useAppStore((s) => s.openDialog)
  if (!captures?.length) return null

  return (
    <section className={cn('w-full', className)} aria-labelledby="recent-captures">
      <div className="flex h-7 items-center justify-between px-3">
        <h2 id="recent-captures" className="text-xs font-medium text-muted-foreground">
          Recent captures
        </h2>
        <Button variant="ghost" size="xs" onClick={() => openDialog({ type: 'captures' })}>
          {captures.length > SHOWN ? `Show all ${captures.length}` : 'Manage'}
        </Button>
      </div>
      <div className="mt-1 rounded-xl border bg-panel p-1">
        <CaptureList captures={captures.slice(0, SHOWN)} onPick={openSaved} />
      </div>
    </section>
  )
}
