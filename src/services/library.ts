import { toast } from 'sonner'
import type { CaptureInfo } from '@/har/capture-info'
import { pluralize } from '@/lib/format'
import { useAppStore } from '@/store'
import type { SavedCapture } from '@/store/library-slice'
import * as session from './session'

/* The captures that are kept in this browser, apart from the one that is open. */

const store = () => useAppStore.getState()

/** "2 notes and 1 pin" */
export const annotationsText = ({ notes, pins }: Pick<CaptureInfo, 'notes' | 'pins'>): string =>
  [notes && pluralize(notes, 'note'), pins && pluralize(pins, 'pin')].filter(Boolean).join(' and ')

/** Looks up what is saved. Other tabs add to it and take from it as well. */
export async function refreshCaptures(): Promise<void> {
  try {
    store().setSavedCaptures(await session.savedCaptures())
  } catch (error) {
    console.warn('Could not list the saved captures', error)
    store().setSavedCaptures([])
  }
}

export async function removeCaptures(ids: readonly string[]): Promise<void> {
  if (!ids.length) return
  session.markDeleted(ids)
  await session.removeDeleted(ids)
  await refreshCaptures()
}

/** Deletes captures that no tab shows. They are only removed once that can't be undone any more. */
export function deleteCaptures(
  captures: ReadonlyArray<Pick<SavedCapture, 'id' | 'fileName'>>,
  onUndo?: () => void,
): void {
  const ids = captures.map((c) => c.id)
  session.markDeleted(ids)
  void refreshCaptures()
  const remove = () => void session.removeDeleted(ids).catch(() => {})
  toast(
    captures.length === 1
      ? `Deleted ${captures[0]!.fileName}`
      : `Deleted ${pluralize(ids.length, 'capture')}`,
    {
      action: {
        label: 'Undo',
        onClick: () => {
          session.undelete(ids)
          void refreshCaptures().then(onUndo)
        },
      },
      duration: 8000,
      onAutoClose: remove,
      onDismiss: remove,
    },
  )
}

export function renameCapture({ id, isOpen }: Pick<SavedCapture, 'id' | 'isOpen'>, fileName: string): void {
  // What the open capture has in the store is kept with its session.
  if (isOpen) store().renameCapture(fileName)
  else session.renameSession(id, fileName)
  void refreshCaptures()
}
