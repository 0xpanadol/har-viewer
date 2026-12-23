/** Browsers that block site data throw on any use of localStorage and sessionStorage. */
export function tryStorage<T>(access: () => T): T | null {
  try {
    return access()
  } catch {
    return null
  }
}
