import { placePages, type Page } from '@/har/pages'
import type { CaptureRange } from '@/har/types'

/** Too little room for even the number of a page. */
const MIN_LABEL_PX = 16

interface PageStartsProps {
  pages: readonly Page[]
  range: CaptureRange
  /** In pixels. With it the lines are labelled, as far as there is room up to the next one. */
  width?: number
}

/** A dashed line where each page was opened, on a time scale that covers `range`. */
export function PageStarts({ pages, range, width = 0 }: PageStartsProps) {
  const numbered = pages.filter((page) => page.number > 0)
  return placePages(numbered, range).map(({ page, at, room }) => (
    <div
      key={page.id}
      className="pointer-events-none absolute inset-y-0 border-l border-dashed border-foreground/30"
      style={{ left: `${at * 100}%`, width: `${room * 100}%` }}
    >
      {room * width >= MIN_LABEL_PX && (
        <p className="truncate px-1 text-2xs leading-3 text-muted-foreground">
          <span className="font-mono text-foreground tabular">{page.number}</span> {page.title}
        </p>
      )}
    </div>
  ))
}
