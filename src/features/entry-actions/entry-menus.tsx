import { ContextMenuContent } from '@/components/ui/context-menu'
import { DropdownMenuContent } from '@/components/ui/dropdown-menu'
import { ContextMenuNodes, DropdownMenuNodes } from '@/components/ui/menu-nodes'
import type { Entry } from '@/har/types'
import { useAppStore } from '@/store'
import { buildEntryMenu } from './menu-model'

/** Menu content is built on open, so it always reflects the current pin/note/selection state. */
export function EntryContextMenuContent({ entry }: { entry: Entry }) {
  const state = useAppStore()
  return (
    <ContextMenuContent className="w-60">
      <ContextMenuNodes nodes={buildEntryMenu(entry, state)} />
    </ContextMenuContent>
  )
}

export function EntryDropdownMenuContent({ entry }: { entry: Entry }) {
  const state = useAppStore()
  return (
    <DropdownMenuContent align="end" className="w-60">
      <DropdownMenuNodes nodes={buildEntryMenu(entry, state)} />
    </DropdownMenuContent>
  )
}
