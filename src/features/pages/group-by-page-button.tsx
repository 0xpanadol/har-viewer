import { Layers } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { useAppStore } from '@/store'
import { selectPages } from '@/store/selectors'

/** Only there for captures with more than one page. */
export function GroupByPageButton() {
  const hasSeveral = useAppStore((s) => selectPages(s).length > 1)
  const groupByPage = useAppStore((s) => s.groupByPage)
  const setGroupByPage = useAppStore((s) => s.setGroupByPage)
  if (!hasSeveral) return null

  return (
    <Tooltip content={groupByPage ? 'List all pages together' : 'Group by page'} shortcut={['G']}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Group by page"
        aria-pressed={groupByPage}
        onClick={() => setGroupByPage(!groupByPage)}
        className="aria-pressed:bg-primary/12 aria-pressed:text-primary"
      >
        <Layers />
      </Button>
    </Tooltip>
  )
}
