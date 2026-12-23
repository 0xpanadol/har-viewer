import { formatBytes, formatNumber } from '@/lib/format'
import { isBinary } from './body'
import { base64ToBytes, responseBytes } from './decode'
import { findHeader } from './headers'
import type { Entry, HarContent } from './types'

/** What to do with a body that isn't text: look at it, play it, or for `other` show its bytes. */
export type MediaKind = 'image' | 'audio' | 'video' | 'pdf' | 'font' | 'other'

export interface Media {
  kind: MediaKind
  /** What it really is, such as `video/mp4`. Servers don't always say, and some are wrong. */
  mimeType: string
}

/** How the pieces of streams start. They only play after the pieces before them. */
const PIECES: ReadonlyArray<[start: string, mimeType: string]> = [
  ['....styp', 'video/mp4'],
  ['....sidx', 'video/mp4'],
  ['....moof', 'video/mp4'],
  ['\x1fC\xb6u', 'video/webm'],
  [`${'G'.padEnd(188, '.').repeat(2)}G`, 'video/mp2t'],
]

/** How files of a type start. A dot stands for any byte. The first that fits counts. */
const SIGNATURES: ReadonlyArray<[start: string, mimeType: string]> = [
  ['\x89PNG\r\n\x1a\n', 'image/png'],
  ['\xff\xd8\xff', 'image/jpeg'],
  ['GIF87a', 'image/gif'],
  ['GIF89a', 'image/gif'],
  ['RIFF....WEBP', 'image/webp'],
  ['....ftypavi', 'image/avif'],
  ['....ftyphei', 'image/heic'],
  ['....ftypmif1', 'image/heif'],
  ['\0\0\x01\0', 'image/x-icon'],
  ['BM....\0\0\0\0', 'image/bmp'],
  ['II*\0', 'image/tiff'],
  ['MM\0*', 'image/tiff'],
  ['\0\0\0\x0cJXL ', 'image/jxl'],
  ['\xff\x0a', 'image/jxl'],
  ['%PDF-', 'application/pdf'],
  ['....ftypM4V', 'video/mp4'],
  ['....ftypM4', 'audio/mp4'],
  ['....ftypqt', 'video/quicktime'],
  ['....ftyp', 'video/mp4'],
  ...PIECES,
  ['\x1aE\xdf\xa3', 'video/webm'],
  ['RIFF....AVI ', 'video/x-msvideo'],
  ['OggS\0', 'audio/ogg'],
  ['ID3\x02', 'audio/mpeg'],
  ['ID3\x03', 'audio/mpeg'],
  ['ID3\x04', 'audio/mpeg'],
  ['\xff\xfb', 'audio/mpeg'],
  ['\xff\xf3', 'audio/mpeg'],
  ['\xff\xf2', 'audio/mpeg'],
  ['\xff\xf1', 'audio/aac'],
  ['\xff\xf9', 'audio/aac'],
  ['fLaC\0', 'audio/flac'],
  ['RIFF....WAVE', 'audio/wav'],
  ['wOF2', 'font/woff2'],
  ['wOFF', 'font/woff'],
  ['OTTO\0', 'font/otf'],
  ['\0\x01\0\0\0', 'font/ttf'],
  ['true\0', 'font/ttf'],
  ['ttcf\0', 'font/collection'],
  ['PK\x03\x04', 'application/zip'],
  ['\x1f\x8b', 'application/gzip'],
  ['\0asm', 'application/wasm'],
]

const KINDS: ReadonlyArray<[type: RegExp, kind: MediaKind]> = [
  [/^image\//, 'image'],
  [/^audio\/|^application\/ogg$/, 'audio'],
  [/^video\/|^application\/mp4$/, 'video'],
  [/^application\/(?:x-)?pdf$/, 'pdf'],
  [/font|opentype|truetype/, 'font'],
]
const kindOf = (mimeType: string): MediaKind => KINDS.find(([type]) => type.test(mimeType))?.[1] ?? 'other'
const isPlayed = (kind: MediaKind) => kind === 'audio' || kind === 'video'

/** Types that servers fall back to when they don't know. */
const VAGUE = /^$|octet-stream|download|^(?:unknown|text)\/|^x-unknown$/
const TEXT = /^text\/|json|xml|html|javascript|ecmascript|graphql|urlencoded/

/** What is needed to tell the type, a multiple of what base64 has at a time. */
const HEAD_LENGTH = 1200
const UTF_16 = ['\xff\xfe', '\xfe\xff']
const isControl = (char: string) => char < ' ' && !'\t\n\f\r\x1b'.includes(char)

/** How a body starts, with a character for each byte. */
function headOf({ text = '', encoding }: HarContent): string {
  if (encoding !== 'base64') return text.slice(0, HEAD_LENGTH)
  const head = text.slice(0, 2 * HEAD_LENGTH).replace(/\s/g, '')
  try {
    return String.fromCharCode(...base64ToBytes(head.slice(0, HEAD_LENGTH)))
  } catch {
    return text.slice(0, HEAD_LENGTH)
  }
}

const startsLike = (head: string, start: string) =>
  head.length >= start.length && [...start].every((char, i) => char === '.' || char === head[i])

function isText(head: string, declared: string): boolean {
  if (UTF_16.some((mark) => head.startsWith(mark))) return true
  // One odd character doesn't turn what should be text into something else.
  return !isBinary(head) && (TEXT.test(declared) || ![...head].some(isControl))
}

/**
 * What a body has that isn't text, or null for text. How it starts says more than its content type,
 * also when an error page or a playlist is sent in place of a picture or a video.
 */
export function detectMedia(content: HarContent): Media | null {
  const head = headOf(content)
  const declared = (content.mimeType ?? '').split(';')[0]!.trim().toLowerCase()
  const found = SIGNATURES.find(([start]) => startsLike(head, start))?.[1]
  if (!found) return isText(head, declared) ? null : { kind: kindOf(declared), mimeType: declared }

  // The same container is used for audio and video, and for archives and documents.
  const [kind, declaredKind] = [kindOf(found), kindOf(declared)]
  const isSpecific = kind === 'other' ? declaredKind === kind && !VAGUE.test(declared) : isPlayed(kind)
  const agrees = kind === declaredKind || (isPlayed(kind) && isPlayed(declaredKind))
  return isSpecific && agrees ? { kind: declaredKind, mimeType: declared } : { kind, mimeType: found }
}

/** Whether something was decoded as if it were text on the way to the capture, which can't be undone. */
export const isDamaged = ({ text = '', encoding }: HarContent) =>
  encoding !== 'base64' && text.includes('\uFFFD')

/** Why something can't be shown or played, as far as that can be told. */
export function whyUnplayable({ raw: { response } }: Entry): string {
  const { content, headers } = response
  if (isDamaged(content)) {
    return 'The capture has this file as if it were text, which damaged it. What is missing can’t be brought back.'
  }
  const [, first, last, all] =
    /bytes\s+(\d+)-(\d+)\/(\d+|\*)/i.exec(findHeader(headers, 'content-range') ?? '') ?? []
  if (Number(first) > 0) {
    const file = all === '*' ? 'a file' : `a file of ${formatBytes(Number(all))}`
    return `These are bytes ${formatNumber(Number(first))} to ${formatNumber(Number(last))} of ${file}. Without what comes before, it can’t be opened.`
  }
  const head = headOf(content)
  if (PIECES.some(([start]) => startsLike(head, start))) {
    return 'This is one piece of a stream. It takes the pieces before it to play.'
  }
  const { length } = responseBytes(content)
  if (length < content.size) {
    return `The capture only has the first ${formatBytes(length)} of ${formatBytes(content.size)}.`
  }
  return 'This browser can’t open it. It may not know the format, or the file may be damaged.'
}
