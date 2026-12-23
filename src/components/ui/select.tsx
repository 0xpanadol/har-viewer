import { ChevronDown } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'
import { inputBase } from './input'

/** The browser's own select, which every keyboard, screen reader and phone knows how to use. */
export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <span className={cn('relative inline-flex h-8 min-w-0 shrink-0', className)}>
      <select
        className={cn(inputBase, 'h-full cursor-default appearance-none truncate pr-7 text-[length:inherit]')}
        {...props}
      />
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-subtle-foreground" />
    </span>
  )
}
