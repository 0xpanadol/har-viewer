import { MonitorDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { installApp } from '@/services/installation'
import { useAppStore } from '@/store'

/** Only there in browsers that can install the app from a page. */
export function InstallButton() {
  const canInstall = useAppStore((s) => s.canInstall)
  if (!canInstall) return null
  return (
    <Tooltip content="Opens in its own window, and .har files open with it">
      <Button variant="ghost" size="sm" onClick={installApp}>
        <MonitorDown /> Install app
      </Button>
    </Tooltip>
  )
}
