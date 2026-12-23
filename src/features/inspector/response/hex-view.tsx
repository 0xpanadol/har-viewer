import { useRef } from 'react'
import { Highlight } from '@/components/highlight'
import { useElementWidth } from '@/hooks/use-element-size'
import { formatBytes } from '@/lib/format'
import { hexDump } from '@/lib/hex'

/** What tells formats apart is at the start, and there is no use in reading megabytes of it. */
const MOST_BYTES = 8192
/** In pixels, for sixteen bytes in a row. */
const WIDE = 600

/** The start of a body that isn't text, byte by byte. */
export function HexView({ bytes }: { bytes: Uint8Array }) {
  const areaRef = useRef<HTMLDivElement>(null)
  const columns = useElementWidth(areaRef) >= WIDE ? 16 : 8
  const { offsets, bytes: values, characters } = hexDump(bytes.subarray(0, MOST_BYTES), columns)
  return (
    <div
      ref={areaRef}
      tabIndex={0}
      role="region"
      aria-label="Bytes of the response"
      data-scroller=""
      className="h-full overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <div className="flex w-max gap-4 p-3 font-mono text-xs leading-relaxed">
        <pre aria-hidden className="text-subtle-foreground select-none">
          {offsets}
        </pre>
        <pre>
          <Highlight text={values} />
        </pre>
        <pre className="text-syntax-string">
          <Highlight text={characters} />
        </pre>
      </div>
      {bytes.length > MOST_BYTES && (
        <p className="px-3 pb-3 text-xs text-muted-foreground">
          These are the first {formatBytes(MOST_BYTES)}. Download the body to have all{' '}
          {formatBytes(bytes.length)} of it.
        </p>
      )}
    </div>
  )
}
