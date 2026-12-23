import { TAKE_OVER } from './messages'
import { createPrecache } from './precache'
import type { Build } from './types'

declare const self: ServiceWorkerGlobalScope

/** Filled in by vite/offline.ts. */
declare const __BUILD__: Build

const precache = createPrecache(__BUILD__, self.registration.scope)

self.addEventListener('install', (event) => event.waitUntil(precache.install()))

self.addEventListener('activate', (event) =>
  event.waitUntil(precache.cleanUp().then(() => self.clients.claim())),
)

self.addEventListener('fetch', (event) => {
  const response = precache.respond(event.request)
  if (response) event.respondWith(response)
})

// Without being told so, a new version waits until no tab shows the one before.
self.addEventListener('message', (event) => {
  if (event.data === TAKE_OVER) event.waitUntil(self.skipWaiting())
})
