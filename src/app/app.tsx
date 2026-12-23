import { useEffect, useState } from 'react'
import { Toaster } from '@/components/ui/toaster'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useFileDrop } from '@/hooks/use-file-drop'
import { usePreferenceSync } from '@/hooks/use-preference-sync'
import { useThemeEffect } from '@/hooks/use-theme'
import { useUrlHashSync } from '@/hooks/use-url-sync'
import { openFiles, startSession } from '@/services/capture'
import { watchInstallation } from '@/services/installation'
import { trackSessionState } from '@/services/session'
import { connectStream, disconnectStream, streamConfig } from '@/services/stream'
import { keepOffline } from '@/services/updates'
import { useAppStore } from '@/store'
import { useHasCapture } from '@/store/selectors'
import { CapturesDialog } from '@/features/captures/captures-dialog'
import { RenameDialog } from '@/features/captures/rename-dialog'
import { AppShell } from '@/features/shell/app-shell'
import { useGlobalShortcuts } from '@/features/shortcuts/use-global-shortcuts'
import { DropOverlay, LoadingScreen } from '@/features/welcome/status-screens'
import { WelcomeScreen } from '@/features/welcome/welcome-screen'

function useDocumentTitle() {
  const fileName = useAppStore((s) => s.fileName)
  useEffect(() => {
    document.title = fileName ? `${fileName} · HAR Viewer` : 'HAR Viewer'
  }, [fileName])
}

export function App() {
  const hasCapture = useHasCapture()
  const loading = useAppStore((s) => s.loading)
  const live = useAppStore((s) => s.live)
  const isLiveEnv = streamConfig() !== null
  const [restoring, setRestoring] = useState(!isLiveEnv)
  const dragging = useFileDrop(openFiles)

  useThemeEffect()
  usePreferenceSync()
  useDocumentTitle()
  useGlobalShortcuts()
  useUrlHashSync(hasCapture && !restoring)

  useEffect(trackSessionState, [])
  useEffect(watchInstallation, [])
  useEffect(keepOffline, [])

  useEffect(() => {
    if (streamConfig()) {
      connectStream()
      return
    }
    void startSession().finally(() => setRestoring(false))
  }, [])

  const connectingLive = isLiveEnv && !hasCapture && live?.status === 'connecting'

  return (
    <TooltipProvider delayDuration={450} skipDelayDuration={150}>
      {connectingLive ? (
        <LoadingScreen label="Connecting to live stream" progress={null} onCancel={disconnectStream} />
      ) : restoring ? (
        <LoadingScreen label="Restoring your last session" progress={null} />
      ) : loading ? (
        <LoadingScreen {...loading} />
      ) : hasCapture ? (
        <AppShell />
      ) : (
        <WelcomeScreen />
      )}
      <DropOverlay visible={dragging} hasCapture={hasCapture} />
      <CapturesDialog />
      <RenameDialog />
      <Toaster />
    </TooltipProvider>
  )
}
