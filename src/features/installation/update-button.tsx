import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { updateApp } from '@/services/updates'
import { useAppStore } from '@/store'

/** Stays out of the way of what the user is doing, for as long as it takes. */
export function UpdateButton() {
  const updateReady = useAppStore((s) => s.updateReady)
  return (
    // Screen readers only announce what comes into a region that was there before.
    <div role="status">
      {updateReady && (
        <Tooltip content="Reload to get the new version. What you have open stays as it is.">
          <Button
            variant="outline"
            size="sm"
            className="max-md:size-7 max-md:px-0"
            onClick={() => void updateApp()}
          >
            <RefreshCw className="text-primary" />
            <span className="max-md:sr-only">Update</span>
          </Button>
        </Tooltip>
      )}
    </div>
  )
}
