import type { Entry } from './types'

/** Subtypes whose usual extension isn't the subtype itself. */
const EXTENSIONS: Record<string, string> = {
  'application/gzip': 'gz',
  'application/javascript': 'js',
  'application/octet-stream': 'bin',
  'application/x-javascript': 'js',
  'application/x-www-form-urlencoded': 'txt',
  'application/xhtml+xml': 'html',
  'audio/mpeg': 'mp3',
  'image/jpeg': 'jpg',
  'image/vnd.microsoft.icon': 'ico',
  'image/x-icon': 'ico',
  'text/javascript': 'js',
  'text/plain': 'txt',
}

function extensionOf(mimeType: string): string | undefined {
  const mime = mimeType.split(';')[0]!.trim().toLowerCase()
  const known = EXTENSIONS[mime]
  if (known) return known
  // "problem+json" → "json", but "svg+xml" is an .svg file.
  const [name = '', suffix] = (mime.split('/')[1] ?? '').split('+')
  const extension = suffix && !mime.startsWith('image/') ? suffix : name
  return /^[a-z0-9]{1,5}$/.test(extension) ? extension : undefined
}

const FILE_NAME = /^[^\\/:*?"<>|]+\.[a-z0-9]{1,5}$/i
/** Extensions of the program that answered, not of the file it sent. */
const SERVER_SCRIPT = /\.(?:php\d?|aspx?|ashx|jspx?|cgi|do|pl)$/i

/** The last part of the URL when it names a file, otherwise "response" with an extension for the type. */
export function responseFileName(entry: Entry): string {
  const segment = entry.path.split(/[?#]/)[0]!.split('/').at(-1)!
  let name = segment
  try {
    name = decodeURIComponent(segment)
  } catch {
    /* malformed escape — use it as written */
  }
  if (FILE_NAME.test(name) && !SERVER_SCRIPT.test(name)) return name
  const { mimeType = '', encoding } = entry.raw.response?.content ?? {}
  return `response.${extensionOf(mimeType) ?? (encoding === 'base64' ? 'bin' : 'txt')}`
}
