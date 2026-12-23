import { useEffect, useState } from 'react'
import { prepareSource, type Source, type SourceRequest } from '@/har/source'
import { prepareInBackground } from '@/services/source'

/** Shorter texts are ready within a frame, so there is no point in showing that they are on their way. */
const BACKGROUND_LENGTH = 100_000

const isSame = (a: SourceRequest, b: SourceRequest) =>
  a.text === b.text && a.language === b.language && a.layout === b.layout

/**
 * Makes a text ready to be drawn. Until a long one is, `source` is what was asked for before that, if
 * anything.
 */
export function useSource(request: SourceRequest | null): { source: Source | undefined; pending: boolean } {
  const isLong = request !== null && request.text.length > BACKGROUND_LENGTH
  const direct = request && !isLong ? prepareSource(request) : undefined
  const [last, setLast] = useState<{ request: SourceRequest; source: Source }>()

  useEffect(() => {
    if (!isLong) return
    const controller = new AbortController()
    const { signal } = controller
    const prepare = async () => {
      try {
        return await prepareInBackground(request, signal)
      } catch (error) {
        if (signal.aborted) throw error
        // Without a worker, plain text is still better than nothing.
        return prepareSource({ text: request.text, language: 'text', layout: 'original' })
      }
    }
    prepare().then(
      (source) => setLast({ request, source }),
      () => {},
    )
    return () => controller.abort()
  }, [request, isLong])

  if (!isLong) return { source: direct, pending: false }
  return { source: last?.source, pending: !last || !isSame(last.request, request) }
}
