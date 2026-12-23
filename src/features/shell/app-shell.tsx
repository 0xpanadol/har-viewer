import { Tabs } from '@/components/ui/tabs'
import { useAppStore } from '@/store'
import type { ViewId } from '@/store/ui-slice'
import { CommandPalette } from '../command/command-palette'
import { DiffDialog } from '../diff/diff-dialog'
import { DiscardDialog } from '../dialogs/discard-dialog'
import { NoteDialog } from '../dialogs/note-dialog'
import { ShortcutsDialog } from '../dialogs/shortcuts-dialog'
import { ReplayDialog } from '../replay/replay-dialog'
import { AppHeader } from './app-header'
import { SelectionBar } from './selection-bar'
import { StatusBar } from './status-bar'
import { ViewTabs } from './view-tabs'
import { Workspace } from './workspace'

export function AppShell() {
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)
  return (
    <div className="flex h-full flex-col">
      <AppHeader />
      <Tabs value={view} onValueChange={(v) => setView(v as ViewId)} className="flex min-h-0 flex-1 flex-col">
        <ViewTabs />
        <Workspace />
      </Tabs>
      <StatusBar />
      <SelectionBar />
      <CommandPalette />
      <ShortcutsDialog />
      <NoteDialog />
      <DiffDialog />
      <ReplayDialog />
      <DiscardDialog />
    </div>
  )
}
