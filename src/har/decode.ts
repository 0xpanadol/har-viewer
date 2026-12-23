import { formatJson, parseJson } from './json'
import type { HarContent } from './types'

const PRINTABLE = /^[\P{Cc}\r\n\t]+$/u
const BASE64_TOKEN = /^[A-Za-z0-9+/=_-]{20,}$/
const BASIC = /^Basic\s+([A-Za-z0-9+/=]+)$/i

/** Takes both alphabets, the usual one and the one for addresses. Throws when it isn't base64. */
export function base64ToBytes(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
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

/** The text that base64 stands for, or null when it isn't base64, or not of a text. */
export function base64ToText(text: string): string | null {
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(base64ToBytes(text))
    return PRINTABLE.test(decoded) ? decoded : null
  } catch {
    return null
  }
}

/** An opaque value in a form that people can read. */
export interface Hint {
  kind: 'url' | 'base64'
  text: string
}

/** Decodes a value that is URL-encoded or base64. Null when it is already readable, or can't be. */
export function decodeHint(value: string): Hint | null {
  if (!value) return null
  try {
    const decoded = decodeURIComponent(value.replace(/\+/g, ' '))
    if (decoded !== value && decoded !== value.replace(/\+/g, ' ')) return { kind: 'url', text: decoded }
  } catch {
    /* malformed escape sequences — fall through to base64 */
  }
  if (BASE64_TOKEN.test(value)) {
    const decoded = base64ToText(value)
    if (decoded) {
      const json = parseJson(decoded)
      return { kind: 'base64', text: json ? formatJson(json, 0) : decoded }
    }
  }
  return null
}

/** The name and password in an Authorization header that has them. */
export function credentialsHint(value: string): Hint | null {
  const text = base64ToText(BASIC.exec(value)?.[1] ?? '')
  return text ? { kind: 'base64', text } : null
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
  try {
    return new TextDecoder().decode(base64ToBytes(content.text))
  } catch {
    return content.text
  }
}

/** The response body as an address that images and media can load. */
export function dataUrl({ text = '', encoding, mimeType }: HarContent): string {
  return encoding === 'base64'
    ? `data:${mimeType};base64,${text}`
    : `data:${mimeType};charset=utf-8,${encodeURIComponent(text)}`
}
