import { useEffect, useEffectEvent } from 'react'
import { isEditableTarget } from '@/lib/platform'

/**
 * Single-key shortcuts of a dialog. The global ones are off while it is open, and only reach the
 * window from there, because focus can be on the dialog itself.
 */
export function useKeyPress(actions: Record<string, () => void>): void {
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target)) return
    const action = actions[e.key]
    if (!action) return
    e.preventDefault()
    action()
  })

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
