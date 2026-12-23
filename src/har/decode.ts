import { formatJson, parseJson } from './json'
import type { HarContent } from './types'

const PRINTABLE = /^[\x20-\x7E\r\n\t]+$/
const BASE64_TOKEN = /^[A-Za-z0-9+/=_-]{20,}$/

export function tryDecodeBase64(text: string): string | null {
  try {
    return atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  } catch {
    return null
  }
}

export function base64ToBytes(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  // In parts, because a call can't take millions of arguments.
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}

/**
 * Returns a human-readable decoding of an opaque value (URL-encoded or base64/JSON),
 * or null when the value is already readable.
 */
export function decodeHint(value: string): { kind: 'url' | 'base64'; text: string } | null {
  if (!value) return null
  try {
    const decoded = decodeURIComponent(value.replace(/\+/g, ' '))
    if (decoded !== value && decoded !== value.replace(/\+/g, ' ')) return { kind: 'url', text: decoded }
  } catch {
    /* malformed escape sequences — fall through to base64 */
  }
  if (BASE64_TOKEN.test(value)) {
    const decoded = tryDecodeBase64(value)
    if (decoded && PRINTABLE.test(decoded.slice(0, 120))) {
      const json = parseJson(decoded)
      return { kind: 'base64', text: json ? formatJson(json, 0) : decoded }
    }
  }
  return null
}

type Body = Pick<HarContent, 'text' | 'encoding'>

/** The response body as the bytes that were received, for saving to a file. */
export function responseBytes({ text = '', encoding }: Body): Uint8Array<ArrayBuffer> {
  if (encoding === 'base64') {
    try {
      return base64ToBytes(text)
    } catch {
      /* mislabelled — save the text as it is */
    }
  }
  return new TextEncoder().encode(text)
}

/** Decodes a response body honoring `encoding: base64`. */
export function responseText(content: Body | undefined): string {
  if (!content?.text) return ''
  if (content.encoding !== 'base64') return content.text
  const decoded = tryDecodeBase64(content.text)
  if (decoded === null) return content.text
  try {
    return new TextDecoder().decode(base64ToBytes(content.text))
  } catch {
    return decoded
  }
}

/** The response body as an address that images and media can load. */
export function dataUrl({ text = '', encoding, mimeType }: HarContent): string {
  return encoding === 'base64'
    ? `data:${mimeType};base64,${text}`
    : `data:${mimeType};charset=utf-8,${encodeURIComponent(text)}`
}
