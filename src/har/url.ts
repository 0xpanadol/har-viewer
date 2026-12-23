/** Something that isn't a URL is all path. */
export function splitUrl(url: string): { host: string; path: string } {
  try {
    const u = new URL(url)
    return { host: u.host, path: u.pathname + u.search }
  } catch {
    return { host: '', path: url }
  }
}
