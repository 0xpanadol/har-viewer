import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TAKE_OVER } from '@/service-worker/messages'
import { useAppStore } from '@/store'
import { saveChanges } from './capture'
import { hostHooks, streamConfig } from './stream'
import { settle } from './test-utils'
import { keepOffline, updateApp } from './updates'

vi.hoisted(() => {
  // The app store binds to localStorage on import; Node has no usable one.
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
})
vi.mock('./capture', () => ({ saveChanges: vi.fn() }))
vi.mock('./stream', () => ({ hostHooks: vi.fn(), streamConfig: vi.fn() }))

class FakeWorker extends EventTarget {
  postMessage = vi.fn()
  state: ServiceWorkerState
  constructor(state: ServiceWorkerState) {
    super()
    this.state = state
  }
  become(state: ServiceWorkerState) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
}

class FakeRegistration extends EventTarget {
  active: FakeWorker | null = null
  waiting: FakeWorker | null = null
  installing: FakeWorker | null = null
  update = vi.fn(async () => {})
  find(worker: FakeWorker) {
    this.installing = worker
    this.dispatchEvent(new Event('updatefound'))
  }
}

let registration: FakeRegistration
let container: EventTarget & { register: ReturnType<typeof vi.fn> }
let page: EventTarget & { readyState: string; hidden: boolean }
const reload = vi.fn()

const isReady = () => useAppStore.getState().updateReady

async function start() {
  keepOffline()
  await settle()
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
  vi.stubEnv('PROD', true)
  vi.mocked(saveChanges).mockResolvedValue(true)
  vi.mocked(streamConfig).mockReturnValue(null)
  vi.mocked(hostHooks).mockReturnValue(undefined)
  registration = new FakeRegistration()
  container = Object.assign(new EventTarget(), { register: vi.fn(async () => registration) })
  page = Object.assign(new EventTarget(), { readyState: 'complete', hidden: false })
  vi.stubGlobal('navigator', { serviceWorker: container })
  vi.stubGlobal('document', page)
  vi.stubGlobal('location', { reload })
  useAppStore.setState({ updateReady: false })
})

describe('keepOffline', () => {
  it('says nothing about the first version, which replaces no other', async () => {
    await start()
    const first = new FakeWorker('installing')
    registration.find(first)
    first.become('installed')
    expect(isReady()).toBe(false)
  })

  it('tells when a new version is there in full', async () => {
    registration.active = new FakeWorker('activated')
    await start()
    const next = new FakeWorker('installing')
    registration.find(next)
    expect(isReady()).toBe(false)
    next.become('installed')
    expect(isReady()).toBe(true)
  })

  it('tells about one that was there before the page was', async () => {
    registration.active = new FakeWorker('activated')
    registration.waiting = new FakeWorker('installed')
    await start()
    expect(isReady()).toBe(true)
  })

  it('looks for a new version when the user comes back after a while', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    await start()
    page.dispatchEvent(new Event('visibilitychange'))
    expect(registration.update).not.toHaveBeenCalled()
    vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000)
    page.dispatchEvent(new Event('visibilitychange'))
    page.dispatchEvent(new Event('visibilitychange'))
    expect(registration.update).toHaveBeenCalledTimes(1)
  })

  it('leaves pages of a host alone', async () => {
    vi.mocked(hostHooks).mockReturnValue({})
    await start()
    vi.mocked(hostHooks).mockReturnValue(undefined)
    vi.mocked(streamConfig).mockReturnValue({ url: 'ws://localhost' })
    await start()
    expect(container.register).not.toHaveBeenCalled()
  })
})

describe('updateApp', () => {
  let next: FakeWorker

  beforeEach(async () => {
    next = new FakeWorker('installed')
    registration.active = new FakeWorker('activated')
    registration.waiting = next
    await start()
  })

  it('reloads once the new version has taken over', async () => {
    await updateApp()
    expect(next.postMessage).toHaveBeenCalledWith(TAKE_OVER)
    expect(reload).not.toHaveBeenCalled()
    container.dispatchEvent(new Event('controllerchange'))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('only has to reload when another tab was first', async () => {
    next.become('activated')
    await updateApp()
    expect(next.postMessage).not.toHaveBeenCalled()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('stays when a reload would lose something', async () => {
    vi.mocked(saveChanges).mockResolvedValue(false)
    await updateApp()
    expect(next.postMessage).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
  })
})
