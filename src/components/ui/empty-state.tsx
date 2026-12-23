import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

interface EmptyStateProps {
  icon?: ReactNode
  title: string
  /** A heading when this is all there is in a view. */
  titleAs?: 'p' | 'h1'
  description?: ReactNode
  action?: ReactNode
  className?: string
}

export function EmptyState({
  icon,
  title,
  titleAs: Title = 'p',
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 px-6 py-12 text-center', className)}>
      {icon && (
        <div className="grid size-10 place-items-center rounded-lg border bg-panel text-muted-foreground shadow-xs [&_svg]:size-5">
          {icon}
        </div>
      )}
      <div className="flex max-w-sm flex-col gap-1">
        <Title className="text-[13px] font-medium">{title}</Title>
        {description && <p className="text-xs text-pretty text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
}
