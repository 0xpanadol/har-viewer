import { TAKE_OVER } from '@/service-worker/messages'
import { useAppStore } from '@/store'
import { saveChanges } from './capture'
import { hostHooks, streamConfig } from './stream'

/* The service worker keeps the app in the browser, so that it opens at once and without a network. It
   gets new versions in the background, but only the user decides when to go on with one. */

const CHECK_EVERY = 60 * 60 * 1000

let next: ServiceWorker | null = null

function watchForUpdates(registration: ServiceWorkerRegistration): void {
  const watch = (worker: ServiceWorker | null) => {
    if (!worker) return
    const check = () => {
      // The very first version doesn't take the place of any other.
      if (worker.state !== 'installed' || !registration.active) return
      next = worker
      useAppStore.getState().setUpdateReady(true)
    }
    check()
    worker.addEventListener('statechange', check)
  }
  watch(registration.waiting)
  watch(registration.installing)
  registration.addEventListener('updatefound', () => watch(registration.installing))

  // Browsers look for a new version when a page loads, which can be days ago for a tab or a window.
  let checkedAt = Date.now()
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || Date.now() - checkedAt < CHECK_EVERY) return
    checkedAt = Date.now()
    registration.update().catch(() => {}) // There may be no network now.
  })
}

/** Goes on with the new version, and with everything that is open. */
export async function updateApp(): Promise<void> {
  // When it can't be saved, the user is told why and can still export it.
  if (!(await saveChanges())) return
  // Another tab may have changed to it already.
  if (next?.state !== 'installed') return location.reload()
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
  next.postMessage(TAKE_OVER)
}

/** Starts keeping the app for use without a network, once the page has loaded. */
export function keepOffline(): void {
  // A host brings a page of its own, and is there whenever that page is.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || streamConfig() || hostHooks()) return
  const base = import.meta.env.BASE_URL
  const register = () =>
    navigator.serviceWorker
      .register(`${base}service-worker.js`, { scope: base })
      .then(watchForUpdates, (error: unknown) => console.warn('The app won’t work without a network', error))
  if (document.readyState === 'complete') void register()
  else window.addEventListener('load', register, { once: true })
}
