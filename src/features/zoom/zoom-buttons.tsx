import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { MOD } from '@/lib/platform'
import { cn } from '@/lib/cn'
import { isZoomed } from '@/lib/time-scale'
import { showAll, type ZoomTarget } from './zoom-target'

interface ZoomButtonsProps {
  target: ZoomTarget
  onZoom: (direction: 'in' | 'out') => void
  /** Whose time scale it is, when there are several. */
  of?: string
  className?: string
}

/** Next to the time axis that they are for. */
export function ZoomButtons({ target, onZoom, of, className }: ZoomButtonsProps) {
  const zoomed = isZoomed(target.scale)
  const suffix = of ? ` on ${of}` : ''

  return (
    <div className={cn('ml-auto flex shrink-0 items-center', className)}>
      {zoomed && (
        <>
          <Tooltip content="Show everything" shortcut={['0']}>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Show everything${suffix}`}
              onClick={() => showAll(target)}
            >
              <Maximize2 />
            </Button>
          </Tooltip>
          <Tooltip content="Zoom out" shortcut={['−']}>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Zoom out${suffix}`}
              onClick={() => onZoom('out')}
            >
              <ZoomOut />
            </Button>
          </Tooltip>
        </>
      )}
      <Tooltip content={`Zoom in. Or drag across the chart, or scroll with ${MOD}.`} shortcut={['+']}>
        <Button variant="ghost" size="icon-xs" aria-label={`Zoom in${suffix}`} onClick={() => onZoom('in')}>
          <ZoomIn />
        </Button>
      </Tooltip>
    </div>
  )
}
