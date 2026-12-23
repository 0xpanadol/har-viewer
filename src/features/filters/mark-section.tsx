import { NotebookPen, Pin } from 'lucide-react'
import type { ReactNode } from 'react'
import { MARK_LABELS, MARKS, type Mark } from '@/har/annotations'
import { toggled } from '@/lib/toggled'
import { useAppStore } from '@/store'
import { selectAnnotations } from '@/store/selectors'
import { FacetList, FacetSection } from './facet-section'

const MARK_ICONS: Record<Mark, ReactNode> = {
  note: <NotebookPen className="size-3.5 text-warning" />,
  pin: <Pin className="size-3.5 fill-current text-primary" />,
}

/** Requests that somebody left a note on or pinned. Not there until there are some. */
export function MarkSection() {
  const marks = useAppStore((s) => s.marks)
  const setMarks = useAppStore((s) => s.setMarks)
  const { notes, pins } = useAppStore(selectAnnotations)
  const counts: Record<Mark, number> = { note: notes, pin: pins }
  if (notes + pins + marks.length === 0) return null

  return (
    <FacetSection title="Marked" activeCount={marks.length} onClear={() => setMarks([])}>
      <FacetList
        options={MARKS.map((value) => ({ value, count: counts[value] }))}
        selected={marks}
        onToggle={(mark) => setMarks(toggled(marks, mark))}
        onOnly={(mark) => setMarks([mark])}
        nameOf={({ value }) => MARK_LABELS[value]}
        renderLabel={({ value }) => (
          <span className="inline-flex items-center gap-2">
            {MARK_ICONS[value]}
            {MARK_LABELS[value]}
          </span>
        )}
      />
    </FacetSection>
  )
}
