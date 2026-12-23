import { ChevronRight } from 'lucide-react'
import type { PageHeading } from '@/har/pages'
import { cn } from '@/lib/cn'
import { useAppStore } from '@/store'

interface PageToggleProps {
  heading: PageHeading
  /** Runs before the page is folded or unfolded. */
  onToggle?: () => void
  className?: string
}

/** The name of a page. Folds its requests away and back. */
export function PageToggle({ heading: { page, collapsed }, onToggle, className }: PageToggleProps) {
  const togglePage = useAppStore((s) => s.togglePage)
  return (
    <button
      type="button"
      aria-expanded={!collapsed}
      onClick={() => {
        onToggle?.()
        togglePage(page.id)
      }}
      title={page.url || page.title}
      className={cn(
        'flex h-full min-w-0 cursor-default items-center gap-1.5 text-left font-medium outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset',
        className,
      )}
    >
      <ChevronRight
        className={cn(
          'size-3.5 shrink-0 text-muted-foreground transition-transform',
          !collapsed && 'rotate-90',
        )}
      />
      {page.number > 0 && (
        <span className="shrink-0 rounded-[3px] border bg-background px-1 font-mono text-2xs text-muted-foreground tabular">
          {page.number}
        </span>
      )}
      <span className="truncate">{page.title}</span>
    </button>
  )
}
