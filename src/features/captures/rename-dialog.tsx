import { useState } from 'react'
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
import { Input } from '@/components/ui/input'
import { useDialog } from '@/hooks/use-dialog'
import { baseName } from '@/lib/download'
import { renameCapture } from '@/services/library'
import { useAppStore } from '@/store'
import type { DialogState } from '@/store/ui-slice'

type RenameState = Extract<DialogState, { type: 'rename' }>

function RenameForm({ capture, onDone }: Pick<RenameState, 'capture'> & { onDone: () => void }) {
  const [name, setName] = useState(capture.fileName)
  const trimmed = name.trim()

  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault()
        if (!trimmed) return
        renameCapture(capture, trimmed)
        onDone()
      }}
    >
      <DialogHeader>
        <DialogTitle>Rename capture</DialogTitle>
        <DialogDescription>
          Exports are named after it as well. The file itself keeps its name.
        </DialogDescription>
      </DialogHeader>
      <DialogBody>
        <Input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          // Without the extension, which hardly ever has to change.
          onFocus={(e) => e.target.setSelectionRange(0, baseName(e.target.value).length)}
          aria-label="Name"
          autoComplete="off"
          spellCheck={false}
        />
      </DialogBody>
      <DialogFooter>
        <Button size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" size="sm" disabled={!trimmed}>
          Rename
        </Button>
      </DialogFooter>
    </form>
  )
}

export function RenameDialog() {
  const { open, shown } = useDialog('rename')
  const openDialog = useAppStore((s) => s.openDialog)
  const closeDialog = useAppStore((s) => s.closeDialog)
  const done = () => (shown?.back ? openDialog(shown.back) : closeDialog())

  return (
    <Dialog open={open} onOpenChange={(o) => !o && done()}>
      <DialogContent className="max-w-md">
        {shown && <RenameForm capture={shown.capture} onDone={done} />}
      </DialogContent>
    </Dialog>
  )
}
