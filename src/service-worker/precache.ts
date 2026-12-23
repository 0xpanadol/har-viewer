import type { Build, BuildFile } from './types'

/** Other sites can be on the same origin, and all of them see each other's caches. */
const PREFIX = 'har-viewer:build:'

/** Some servers name headers in `Vary` that differ between loading a file in advance and using it. */
const ANY_VARIANT = { ignoreVary: true }

/** Keeps one build of the app in the browser, and answers with it. */
export function createPrecache({ version, assets, files }: Build, scope: string) {
  const name = PREFIX + version
  const urlOf = (file: BuildFile) => new URL(file.path, scope).href
  const urls = new Set(files.map(urlOf))
  const isAsset = (url: string) => url.startsWith(scope + assets)

  async function download(url: string, integrity: string): Promise<Response> {
    // A page or picture could still be the one from the build before. The hash makes sure that it isn't,
    // nor something else entirely, like the sign-in page of a public network.
    const response = await fetch(url, { integrity, cache: isAsset(url) ? 'default' : 'no-cache' })
    if (!response.ok) throw new Error(`${url} answered with ${response.status}`)
    return response
  }

  async function add(cache: Cache, file: BuildFile): Promise<void> {
    const url = urlOf(file)
    if (await cache.match(url, ANY_VARIANT)) return
    const kept = isAsset(url) ? await caches.match(url, ANY_VARIANT) : undefined
    await cache.put(url, kept ?? (await download(url, file.integrity)))
  }

  /** Gets all files, or none: half an app is no use without a network. */
  async function install(): Promise<void> {
    const cache = await caches.open(name)
    try {
      // The page goes first. Where a host has changed it, there is no need to get the rest.
      for (const list of [files.filter((file) => !file.path), files]) {
        await Promise.all(list.map((file) => add(cache, file)))
      }
    } catch (error) {
      await caches.delete(name)
      throw error
    }
  }

  /**
   * Removes earlier builds, except for the last one. Other tabs may still show that, and have yet to load
   * a part of it that the server no longer has.
   */
  async function cleanUp(): Promise<void> {
    const earlier = (await caches.keys()).filter((key) => key.startsWith(PREFIX) && key !== name)
    await Promise.all(earlier.slice(0, -1).map((key) => caches.delete(key)))
  }

  async function answer(url: string, request: Request): Promise<Response> {
    const cache = await caches.open(name)
    const kept = (await cache.match(url, ANY_VARIANT)) ?? (await caches.match(url, ANY_VARIANT))
    return kept ?? fetch(request)
  }

  /** The answer to a request for a part of the app. Everything else is left to the browser. */
  function respond(request: Request): Promise<Response> | undefined {
    if (request.method !== 'GET' || request.cache === 'no-store') return undefined
    const { origin, pathname } = new URL(request.url)
    const url = origin + pathname
    if (request.mode === 'navigate') {
      return url === scope || url === `${scope}index.html` ? answer(scope, request) : undefined
    }
    return urls.has(url) || isAsset(url) ? answer(url, request) : undefined
  }

  return { install, cleanUp, respond }
}
