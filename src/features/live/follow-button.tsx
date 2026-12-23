import { ArrowDownToLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { useAppStore } from '@/store'
import { selectFollowedSide } from '@/store/selectors'

/** Only there for live captures. */
export function FollowButton() {
  const isLive = useAppStore((s) => s.source === 'live')
  const following = useAppStore(selectFollowedSide) !== null
  const setFollowing = useAppStore((s) => s.setFollowing)
  if (!isLive) return null

  return (
    <Tooltip content={following ? 'Stop following new requests' : 'Follow new requests'} shortcut={['L']}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Follow new requests"
        aria-pressed={following}
        onClick={() => setFollowing(!following)}
        className="aria-pressed:bg-primary/12 aria-pressed:text-primary"
      >
        <ArrowDownToLine />
      </Button>
    </Tooltip>
  )
}
