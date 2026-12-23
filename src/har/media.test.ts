import { describe, expect, it } from 'vitest'
import { detectMedia, isDamaged, whyUnplayable } from './media'
import { entry } from './test-utils'

const REST = '\0\x01\x02 and so on'
const binary = (bytes: string, mimeType = '') => ({
  mimeType,
  size: bytes.length,
  text: btoa(bytes),
  encoding: 'base64',
})
const plain = (text: string, mimeType: string) => ({ mimeType, size: text.length, text })
const typeOf = (bytes: string, mimeType?: string) => {
  const media = detectMedia(binary(bytes, mimeType))
  return media && `${media.kind}: ${media.mimeType}`
}

describe('detectMedia', () => {
  it.each([
    ['%PDF-1.7\n', 'pdf: application/pdf'],
    ['\x89PNG\r\n\x1a\n', 'image: image/png'],
    ['RIFF\x10\0\0\0WEBPVP8 ', 'image: image/webp'],
    ['RIFF\x10\0\0\0WAVEfmt ', 'audio: audio/wav'],
    ['\0\0\0\x20ftypavif', 'image: image/avif'],
    ['\0\0\0\x20ftypisom', 'video: video/mp4'],
    ['\0\0\0\x20ftypM4A ', 'audio: audio/mp4'],
    ['\0\0\0\x20ftypM4V ', 'video: video/mp4'],
    ['ID3\x04\0', 'audio: audio/mpeg'],
    ['wOF2\0\x01\0\0', 'font: font/woff2'],
    ['PK\x03\x04', 'other: application/zip'],
  ])('knows %j when the server doesn’t say what it is', (start, expected) => {
    for (const declared of [
      '',
      'application/octet-stream',
      'binary/octet-stream',
      'text/plain; charset=utf-8',
    ])
      expect(typeOf(start + REST, declared)).toBe(expected)
  })

  it('goes by the content when the server is wrong', () => {
    expect(typeOf('RIFF\x10\0\0\0WEBPVP8 ', 'image/jpeg')).toBe('image: image/webp')
    expect(typeOf('%PDF-1.7\n', 'image/png')).toBe('pdf: application/pdf')
  })

  it('lets the server say what a container has', () => {
    expect(typeOf('OggS\0' + REST, 'video/ogg')).toBe('video: video/ogg')
    expect(typeOf('\0\0\0\x20ftypisom', 'Audio/MP4; codecs="mp4a"')).toBe('audio: audio/mp4')
    const sheet = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    expect(typeOf('PK\x03\x04' + REST, sheet)).toBe(`other: ${sheet}`)
  })

  it('takes the content type for formats that it doesn’t know by their start', () => {
    expect(typeOf(REST, 'image/x-unusual')).toBe('image: image/x-unusual')
    expect(typeOf(REST, 'application/x-protobuf')).toBe('other: application/x-protobuf')
    expect(typeOf(REST)).toBe('other: ')
  })

  it('leaves text alone, whatever it is sent as', () => {
    expect(typeOf('#EXTM3U\n#EXT-X-VERSION:3\n', 'application/vnd.apple.mpegurl')).toBeNull()
    expect(typeOf('<h1>404 Not Found</h1>', 'image/png')).toBeNull()
    expect(typeOf('<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml')).toBeNull()
    expect(typeOf('id,name\n1,Zo\xeb\n', 'application/octet-stream')).toBeNull()
    expect(typeOf('\x1b[32mpassed\x1b[0m')).toBeNull()
    expect(typeOf('\xff\xfeH\0i\0', 'text/csv')).toBeNull()
    expect(typeOf('{"a":"\x01"}', 'application/json')).toBeNull()
    expect(typeOf('')).toBeNull()
    expect(detectMedia(plain('GIF or JPEG?', 'text/plain'))).toBeNull()
    expect(
      detectMedia({ mimeType: 'text/plain', size: 9, text: 'not {base64}', encoding: 'base64' }),
    ).toBeNull()
  })

  it('reads base64 with line breaks', () => {
    const { text, ...content } = binary('%PDF-1.7\n' + REST.repeat(20))
    expect(detectMedia({ ...content, text: text.replace(/.{76}/g, '$&\r\n') })?.kind).toBe('pdf')
  })

  it('knows a file that was taken for text', () => {
    const content = plain('\uFFFDPNG\r\n\x1a\n\0\0\0\rIHDR\uFFFD\uFFFD', 'image/png')
    expect(detectMedia(content)).toEqual({ kind: 'image', mimeType: 'image/png' })
    expect(isDamaged(content)).toBe(true)
    expect(isDamaged(binary('\x89PNG'))).toBe(false)
  })
})

describe('whyUnplayable', () => {
  const reason = (content: object, headers: Record<string, string> = {}) => {
    const e = entry(0)
    Object.assign(e.raw.response.content, content)
    e.raw.response.headers = Object.entries(headers).map(([name, value]) => ({ name, value }))
    return whyUnplayable(e)
  }

  it('tells what is the matter', () => {
    expect(reason(plain('\uFFFDPNG', 'image/png'))).toMatch(/as if it were text/)
    expect(reason(binary(REST), { 'Content-Range': 'bytes 2048-4095/1048576' })).toBe(
      'These are bytes 2,048 to 4,095 of a file of 1.0 MB. Without what comes before, it can’t be opened.',
    )
    expect(reason(binary(REST), { 'content-range': 'bytes 5-9/*' })).toMatch(/9 of a file\./)
    expect(reason(binary(`\0\0\0\x18moof${REST}`))).toMatch(/one piece of a stream/)
    expect(reason({ ...binary('\xff\xd8\xff'), size: 2048 })).toBe(
      'The capture only has the first 3 B of 2.0 KB.',
    )
    expect(reason(binary(REST), { 'content-range': 'bytes 0-9/10' })).toMatch(/browser can’t open it/)
  })
})
