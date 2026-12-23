import { prepareSource, type Source, type SourceRequest } from '@/har/source'

// Typed to exactly what this module uses, for the same reason as in har-parser.worker.
interface SourceScope {
  postMessage(source: Source, transfer: Transferable[]): void
  onmessage: ((event: MessageEvent<SourceRequest>) => void) | null
}
declare const self: SourceScope

self.onmessage = ({ data }) => {
  const source = prepareSource(data)
  const { lines, uneven, folds, colors } = source
  self.postMessage(source, [
    lines.buffer,
    uneven.buffer,
    folds.ends.buffer,
    folds.closed.buffer,
    colors.starts.buffer,
    colors.colors.buffer,
  ])
}
