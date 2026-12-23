import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { launchedFiles } from './launch'

const handle = (name: string) => ({ getFile: async () => new File(['{}'], name) }) as FileSystemFileHandle
const replaceState = vi.fn()

/** Opens the app at an address. The browser hands over files when it is asked for them. */
function openAt(address: string, files?: readonly FileSystemFileHandle[]) {
  const location = new URL(address)
  const setConsumer = vi.fn((consumer: (params: { files?: readonly FileSystemFileHandle[] }) => void) => {
    if (files) queueMicrotask(() => consumer({ files }))
  })
  vi.stubGlobal('window', { location, history: { state: null, replaceState }, launchQueue: { setConsumer } })
  return setConsumer
}

beforeEach(() => {
  vi.useFakeTimers()
  replaceState.mockReset()
})
afterEach(() => vi.useRealTimers())

describe('launchedFiles', () => {
  it('reads the files that the system opened the app with', async () => {
    openAt('https://x.com/har-viewer/?open-file', [handle('a.har'), handle('b.har')])
    expect((await launchedFiles()).map((file) => file.name)).toEqual(['a.har', 'b.har'])
  })

  it('leaves an address behind that doesn’t open them again', async () => {
    openAt('https://x.com/har-viewer/?open-file#q=api', [handle('a.har')])
    await launchedFiles()
    expect(String(replaceState.mock.lastCall?.[2])).toBe('https://x.com/har-viewer/#q=api')
  })

  it('doesn’t wait for files when the app is opened as usual', async () => {
    const setConsumer = openAt('https://x.com/har-viewer/')
    expect(await launchedFiles()).toEqual([])
    expect(setConsumer).not.toHaveBeenCalled()
  })

  it('goes on without them when the user keeps them to themselves', async () => {
    openAt('https://x.com/har-viewer/?open-file')
    const files = launchedFiles()
    await vi.runAllTimersAsync()
    expect(await files).toEqual([])
    expect(replaceState).toHaveBeenCalled()
  })
})
