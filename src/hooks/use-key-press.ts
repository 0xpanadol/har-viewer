import { useEffect, useEffectEvent } from 'react'
import { isEditableTarget, isModKey } from '@/lib/platform'

/**
 * Shortcuts of a dialog: a single key such as "j", which text fields keep for themselves, or
 * "Mod+Enter". The global ones are off while it is open, and only reach the window from there,
 * because focus can be on the dialog itself.
 */
export function useKeyPress(actions: Record<string, (e: KeyboardEvent) => void>): void {
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.isComposing || e.altKey) return
    const withMod = isModKey(e)
    // Radix checkboxes, for one, prevent what Enter does, whatever is held down with it.
    if (!withMod && (e.defaultPrevented || e.ctrlKey || e.metaKey || isEditableTarget(e.target))) return
    const action = actions[withMod ? `Mod+${e.key}` : e.key]
    if (!action) return
    e.preventDefault()
    action(e)
  })

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
