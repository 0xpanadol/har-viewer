/*
 * A tab holds a lock on the session it shows, for as long as it does or until its page is gone. That
 * tells other tabs which ones are in use.
 */

/** A reload can ask for its session just before the page it replaces has let go of it. */
const GRACE_MS = 1000

/** Missing on insecure origins, such as a plain http:// address on the local network. */
const locks = () => (navigator as Partial<Navigator>).locks
const lockName = (id: string) => `har-viewer:session:${id}`

interface Claim {
  /** Whether the lock could be had, as soon as that is known. */
  granted: Promise<boolean>
  letGo: () => void
}

/** The locks that this tab holds or waits for. */
const claims = new Map<string, Claim>()

export const hasLocks = () => locks() !== undefined

function request(id: string, options: LockOptions): Promise<boolean> {
  let letGo = () => {}
  const released = new Promise<void>((resolve) => (letGo = resolve))
  const granted = new Promise<boolean>((resolve) => {
    locks()!
      .request(lockName(id), options, (lock) => {
        resolve(lock !== null)
        return lock && released
      })
      .catch(() => resolve(false))
  })
  claims.set(id, { granted, letGo })
  void granted.then((isMine) => {
    if (!isMine) claims.delete(id)
  })
  return granted
}

/** Takes a session for this tab; false when another tab has it, or when there is no telling. */
export const claim = async (id: string): Promise<boolean> =>
  hasLocks() && (claims.get(id)?.granted ?? request(id, { ifAvailable: true }))

/** Also waits a moment for another tab to let go of it. True when there is no telling. */
export const claimSoon = async (id: string): Promise<boolean> =>
  !hasLocks() || (claims.get(id)?.granted ?? request(id, { signal: AbortSignal.timeout(GRACE_MS) }))

export function release(id: string): void {
  claims.get(id)?.letGo()
  claims.delete(id)
}

/** Tells which sessions other tabs have open. */
export async function openElsewhere(): Promise<(id: string) => boolean> {
  const names = new Set((await locks()?.query())?.held?.map((lock) => lock.name))
  return (id) => names.has(lockName(id)) && !claims.has(id)
}
