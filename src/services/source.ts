import type { Source, SourceRequest } from '@/har/source'

/** Lays out and colors a text off the main thread, which can take seconds for one of many megabytes. */
export function prepareInBackground(request: SourceRequest, signal: AbortSignal): Promise<Source> {
  const worker = new Worker(new URL('../workers/source.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<Source>((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<Source>) => resolve(event.data)
    worker.onerror = (event) => reject(new Error(event.message || 'The source worker crashed'))
    signal.addEventListener('abort', () => reject(signal.reason as Error))
    worker.postMessage(request)
  }).finally(() => worker.terminate())
}
