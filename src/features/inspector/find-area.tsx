import { useRef, useState, type ComponentProps } from 'react'
import { FindQueryContext, OwnMatchesContext } from '@/components/find-query'
import { FindBar } from './find-bar'
import { useFindNavigation } from './use-find-navigation'

interface FindAreaProps extends ComponentProps<'div'> {
  /** What is shown, such as the active tab. Finding starts over when it changes. */
  scope: string
  inputId: string
  placeholder: string
  initialQuery?: string
}

/** Content with a field above it to find text in it. */
export function FindArea({
  scope,
  inputId,
  placeholder,
  initialQuery = '',
  children,
  ...props
}: FindAreaProps) {
  const areaRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState(initialQuery)
  const { count, index, ownMatches, next, previous } = useFindNavigation(areaRef, query, scope)

  return (
    <>
      <FindBar
        inputId={inputId}
        placeholder={placeholder}
        query={query}
        onQueryChange={setQuery}
        count={count}
        index={index}
        onNext={next}
        onPrevious={previous}
      />
      <div ref={areaRef} {...props}>
        <FindQueryContext value={query}>
          <OwnMatchesContext value={ownMatches}>{children}</OwnMatchesContext>
        </FindQueryContext>
      </div>
    </>
  )
}
