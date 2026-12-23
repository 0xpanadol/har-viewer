import { Download } from 'lucide-react'
import type { ReactNode } from 'react'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'

interface ViewerToolbarProps {
  /** Controls for what is shown. */
  children?: ReactNode
  /** Facts about the body. What isn't known is left out. */
  facts: ReadonlyArray<string | false | undefined>
  copy?: { value: string; label: string }
  onDownload: () => void
}

/** The bar above a body: how to show it on the left, what to do with it on the right. */
export function ViewerToolbar({ children, facts, copy, onDownload }: ViewerToolbarProps) {
  return (
    <div className="@container flex h-10 shrink-0 items-center gap-1 border-b px-3">
      {children}
      <span className="ml-auto min-w-0 truncate px-2 text-xs text-subtle-foreground tabular">
        {facts.filter(Boolean).join(' · ')}
      </span>
      {copy && <CopyButton {...copy} size="icon-sm" />}
      <Tooltip content="Download body">
        <Button variant="ghost" size="icon-sm" onClick={onDownload} aria-label="Download body">
          <Download />
        </Button>
      </Tooltip>
    </div>
  )
}
