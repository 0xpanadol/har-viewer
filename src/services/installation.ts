import { useAppStore } from '@/store'

/** Only Chromium browsers have it. Others leave installing to a menu of their own. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<unknown>
}

let offered: InstallPromptEvent | null = null

function setOffered(event: InstallPromptEvent | null): void {
  offered = event
  useAppStore.getState().setCanInstall(event !== null)
}

/** An installed app is there to stay, so ask the browser not to clear its captures when space runs low. */
function keepStorage(): void {
  navigator.storage?.persist?.().catch(() => {})
}

/** Finds out whether the browser can install the app. Returns how to stop that. */
export function watchInstallation(): () => void {
  if (matchMedia('(display-mode: standalone)').matches) keepStorage()
  const controller = new AbortController()
  const { signal } = controller
  window.addEventListener(
    'beforeinstallprompt',
    (event) => {
      event.preventDefault()
      setOffered(event as InstallPromptEvent)
    },
    { signal },
  )
  window.addEventListener(
    'appinstalled',
    () => {
      setOffered(null)
      keepStorage()
    },
    { signal },
  )
  return () => controller.abort()
}

export function installApp(): void {
  // It can be asked once. When the user declines, the browser offers it again in its own time.
  void offered?.prompt()
  setOffered(null)
}
