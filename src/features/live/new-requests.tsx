import { ArrowDown, ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { newestSide } from '@/har/filter'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'
import { useAppStore } from '@/store'

/** On top of a list of a live capture that has stopped following it: the way back to the newest. */
export function NewRequests({ count }: { count: number }) {
  const atStart = useAppStore((s) => newestSide(s.sort) === 'start')
  if (!count) return null
  return (
    <Button
      variant="primary"
      size="sm"
      onClick={() => useAppStore.getState().setFollowing(true)}
      className={cn(
        'absolute left-1/2 z-20 -translate-x-1/2 rounded-full shadow-overlay',
        atStart ? 'top-3' : 'bottom-3',
      )}
    >
      {atStart ? <ArrowUp /> : <ArrowDown />}
      <span className="tabular">{formatNumber(count)} new</span>
    </Button>
  )
}
