/** "h2" for what tools also write as "HTTP/2" or "http/2.0". Empty when they don't know. */
export function protocolLabel(version: string): string {
  const name = version.trim().toLowerCase()
  return name === 'unknown' ? '' : name.replace(/^http\/([23])(?:\.0)?$/, 'h$1')
}
