import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatPath, pathTo, valueAt } from '@/har/json-lines'
import type { Source } from '@/har/source'
import { copyText } from '@/lib/clipboard'

interface JsonPlaceProps {
  /** Formatted JSON. */
  source: Source
  /** The line that the user clicked, which stays when there is another to point at. */
  picked: number | undefined
  hovered: number | undefined
}

/** Where a value is in the JSON, with what there is to copy of it once it is clicked. */
export function JsonPlace({ source, picked, hovered }: JsonPlaceProps) {
  const line = picked ?? hovered
  const path = line === undefined ? '' : formatPath(pathTo(source, line))
  return (
    <div className="flex h-8 shrink-0 items-center gap-1 border-b bg-muted/40 pr-2 pl-3 text-xs text-muted-foreground">
      {path ? (
        <span className="min-w-0 flex-1 truncate font-mono" title={path}>
          {path}
        </span>
      ) : (
        <span className="truncate">Point at a value to see its path. Click it to copy it.</span>
      )}
      {picked !== undefined && (
        <>
          <Button variant="ghost" size="xs" onClick={() => copyText(path, 'Path copied')}>
            <Copy /> Path
          </Button>
          <Button variant="ghost" size="xs" onClick={() => copyText(valueAt(source, picked), 'Value copied')}>
            <Copy /> Value
          </Button>
        </>
      )}
    </div>
  )
}
