import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { pluralize } from '@/lib/format'
import { useAppStore } from '@/store'
import { selectAnnotations } from '@/store/selectors'

/** Asks before something replaces a capture that has notes or pins. */
export function DiscardDialog() {
  const dialog = useAppStore((s) => (s.dialog.type === 'discard' ? s.dialog : null))
  const closeDialog = useAppStore((s) => s.closeDialog)
  const fileName = useAppStore((s) => s.fileName)
  const { notes, pins } = useAppStore(selectAnnotations)
  const lost = [notes && pluralize(notes, 'note'), pins && pluralize(pins, 'pin')].filter(Boolean)

  return (
    <Dialog open={dialog !== null} onOpenChange={(open) => !open && closeDialog()}>
      <DialogContent className="max-w-md">
        {dialog && (
          <>
            <DialogHeader>
              <DialogTitle>{dialog.title}</DialogTitle>
              <DialogDescription className="truncate">{fileName}</DialogDescription>
            </DialogHeader>
            <DialogBody>
              <p className="text-[13px]">
                This deletes your {lost.join(' and ')} on this capture. It can’t be undone.
              </p>
              {dialog.alternative && (
                <p className="mt-2 text-xs text-muted-foreground">{dialog.alternative}</p>
              )}
            </DialogBody>
            <DialogFooter>
              <Button size="sm" onClick={closeDialog}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  closeDialog()
                  dialog.onConfirm()
                }}
              >
                {dialog.confirmLabel}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
