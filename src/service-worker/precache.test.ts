import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPrecache } from './precache'
import type { Build } from './types'

const SCOPE = 'https://x.com/har-viewer/'

/** The part of the browser's cache storage that is used here. */
class FakeCache {
  readonly items = new Map<string, Response>()
  match = async (url: string) => this.items.get(url)?.clone()
  put = async (url: string, response: Response) => void this.items.set(url, response)
}

let stored: Map<string, FakeCache>
let server: Record<string, string>
const download = vi.fn<(url: string | Request, init?: RequestInit) => Promise<Response>>()

const build = (version: string, ...paths: string[]): Build => ({
  version,
  assets: 'assets/',
  files: ['', ...paths].map((path) => ({ path, integrity: `sha256-${version}` })),
})

const pathOf = (url: string | Request) => (typeof url === 'string' ? url : url.url).replace(SCOPE, '')

/** What was asked of the server, and how. The page is the only file with a fixed place among them. */
const downloads = () => new Map(download.mock.calls.map(([url, init]) => [pathOf(url), init]))
const downloaded = () => [...downloads().keys()].sort()

const request = (path: string, { navigate = false, ...init }: RequestInit & { navigate?: boolean } = {}) => {
  const made = new Request(new URL(path, SCOPE), init)
  // Only the browser itself can make one that navigates.
  if (navigate) Object.defineProperty(made, 'mode', { value: 'navigate' })
  return made
}

const open = (path = '') => request(path, { navigate: true })

async function installed(version: string, ...paths: string[]) {
  const precache = createPrecache(build(version, ...paths), SCOPE)
  await precache.install()
  await precache.cleanUp()
  return precache
}

beforeEach(() => {
  stored = new Map()
  server = { '': 'page 1', 'assets/a-1.js': 'a 1', 'assets/b-1.js': 'b 1', 'favicon.svg': 'icon' }
  download.mockReset().mockImplementation(async (from) => {
    const body = server[pathOf(from)]
    return new Response(body ?? 'not found', { status: body === undefined ? 404 : 200 })
  })
  vi.stubGlobal('fetch', download)
  vi.stubGlobal('caches', {
    open: async (name: string) => {
      if (!stored.has(name)) stored.set(name, new FakeCache())
      return stored.get(name)
    },
    delete: async (name: string) => stored.delete(name),
    keys: async () => [...stored.keys()],
    match: async (url: string) => {
      for (const cache of stored.values()) if (cache.items.has(url)) return cache.match(url)
    },
  })
})

describe('install', () => {
  it('gets every file and has the browser check it', async () => {
    await installed('v1', 'assets/a-1.js', 'favicon.svg')
    expect(downloaded()).toEqual(['', 'assets/a-1.js', 'favicon.svg'])
    for (const init of downloads().values()) expect(init?.integrity).toBe('sha256-v1')
  })

  it('asks the server about files whose name says nothing about their content', async () => {
    await installed('v1', 'assets/a-1.js', 'favicon.svg')
    const cacheFor = (path: string) => downloads().get(path)?.cache
    expect(['', 'favicon.svg', 'assets/a-1.js'].map(cacheFor)).toEqual(['no-cache', 'no-cache', 'default'])
  })

  it('only gets what is new in the next build', async () => {
    await installed('v1', 'assets/a-1.js', 'assets/b-1.js', 'favicon.svg')
    download.mockClear()
    server['assets/b-2.js'] = 'b 2'
    await installed('v2', 'assets/a-1.js', 'assets/b-2.js', 'favicon.svg')
    expect(downloaded()).toEqual(['', 'assets/b-2.js', 'favicon.svg'])
  })

  it('has nothing to get for a build that it still has', async () => {
    await installed('v1', 'assets/a-1.js')
    download.mockClear()
    await installed('v1', 'assets/a-1.js')
    expect(download).not.toHaveBeenCalled()
  })

  it('leaves nothing behind when a file is missing', async () => {
    const precache = createPrecache(build('v1', 'assets/gone.js'), SCOPE)
    await expect(precache.install()).rejects.toThrow(
      'https://x.com/har-viewer/assets/gone.js answered with 404',
    )
    expect(stored.size).toBe(0)
  })

  it('gets no more than the page when that isn’t the one of the build', async () => {
    download.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(createPrecache(build('v1', 'assets/a-1.js'), SCOPE).install()).rejects.toThrow()
    expect(downloaded()).toEqual([''])
  })
})

describe('cleanUp', () => {
  it('keeps the build before for tabs that still show it, and what isn’t its own', async () => {
    stored.set('another-app', new FakeCache())
    for (const version of ['v1', 'v2', 'v3']) await installed(version)
    expect([...stored.keys()]).toEqual(['another-app', 'har-viewer:build:v2', 'har-viewer:build:v3'])
  })
})

describe('respond', () => {
  const textOf = async (response: Promise<Response> | undefined) => (await response)?.text()

  it('opens the page without a network, whatever comes after its address', async () => {
    const { respond } = await installed('v1')
    download.mockRejectedValue(new TypeError('Failed to fetch'))
    for (const path of ['', 'index.html', '?open-file', '#q=api']) {
      expect(await textOf(respond(open(path)))).toBe('page 1')
    }
  })

  it('stays with its own build while the next one is there already', async () => {
    const { respond } = await installed('v1')
    server[''] = 'page 2'
    await createPrecache(build('v2'), SCOPE).install()
    expect(await textOf(respond(open()))).toBe('page 1')
  })

  it('has the parts that a tab with the build before may still ask for', async () => {
    await installed('v1', 'assets/a-1.js')
    const { respond } = await installed('v2')
    delete server['assets/a-1.js']
    expect(await textOf(respond(request('assets/a-1.js')))).toBe('a 1')
  })

  it('goes to the server for what the browser no longer has', async () => {
    const { respond } = await installed('v1', 'assets/a-1.js')
    stored.clear()
    expect(await textOf(respond(request('assets/a-1.js')))).toBe('a 1')
  })

  it.each([
    ['other pages', request('docs/', { navigate: true })],
    ['files that are not part of the app', request('captures/shop.har')],
    ['other places on the same site', request('/other/index.html')],
    ['other sites', request('https://y.com/har-viewer/favicon.svg')],
    ['requests that change something', request('favicon.svg', { method: 'POST' })],
    ['requests that are sent again on purpose', request('favicon.svg', { cache: 'no-store' })],
  ])('leaves %s to the browser', async (_what, asked) => {
    const { respond } = await installed('v1', 'favicon.svg')
    expect(respond(asked)).toBeUndefined()
  })
})
