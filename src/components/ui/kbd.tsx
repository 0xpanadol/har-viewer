import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

export function Kbd({ className, ...props }: ComponentProps<'kbd'>) {
  return (
    <kbd
      className={cn(
        'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border border-border-strong bg-muted px-1 font-sans text-2xs font-medium text-muted-foreground',
        className,
      )}
      {...props}
    />
  )
}

interface KbdComboProps {
  keys: readonly string[]
  /** For use on a primary button. */
  onPrimary?: boolean
  className?: string
}

/** Renders "⌘ K" style chords from a list of keys. */
export function KbdCombo({ keys, onPrimary, className }: KbdComboProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5',
        onPrimary &&
          '[&_kbd]:border-primary-foreground/25 [&_kbd]:bg-primary-foreground/10 [&_kbd]:text-primary-foreground',
        className,
      )}
    >
      {keys.map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </span>
  )
}
