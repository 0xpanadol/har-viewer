import { useState } from 'react'
import { useAppStore } from '@/store'
import type { DialogState } from '@/store/ui-slice'

/** Whether a dialog is open, and what it shows: still there after closing, for while it fades out. */
export function useDialog<T extends DialogState['type']>(type: T) {
  const dialog = useAppStore((s) =>
    s.dialog.type === type ? (s.dialog as Extract<DialogState, { type: T }>) : null,
  )
  const [shown, setShown] = useState(dialog)
  if (dialog && dialog !== shown) setShown(dialog)
  return { open: dialog !== null, shown }
}
