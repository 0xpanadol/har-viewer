import { useState } from 'react'
import type { Source } from '@/har/source'
import { foldAll, NOTHING_FOLDED, type Folded } from '@/lib/code/folds'

export interface Folding {
  folded: Folded
  /** Another number whenever something was folded or opened. */
  version: number
  toggle: (line: number) => void
  open: (lines: readonly number[]) => void
  openAll: () => void
  foldAll: () => void
}

/** What the user has folded in a source. Another one starts out with everything open. */
export function useFolds(source: Source | undefined): Folding {
  const [state, setState] = useState({ source, folded: NOTHING_FOLDED, version: 0 })
  const folded = state.source === source ? state.folded : NOTHING_FOLDED
  const set = (next: Folded) => setState({ source, folded: next, version: state.version + 1 })

  const open = (lines: readonly number[]) =>
    set(new Map(Array.from(folded).filter(([line]) => !lines.includes(line))))

  return {
    folded,
    version: state.version,
    open,
    toggle: (line) => {
      if (folded.has(line)) open([line])
      else if (source?.folds.ends[line]) set(new Map(folded).set(line, source.folds.ends[line]))
    },
    openAll: () => set(NOTHING_FOLDED),
    foldAll: () => source && set(foldAll(source.folds)),
  }
}
