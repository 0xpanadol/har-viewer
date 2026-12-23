import { describe, expect, it } from 'vitest'
import { base64ToText, credentialsHint, decodeHint, responseBytes, responseText } from './decode'
import { responseFileName } from './file-name'
import { entry } from './test-utils'

describe('responseBytes', () => {
  it('returns binary bodies byte for byte, including bytes that are not text', () => {
    const bytes = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0xe2, 0xe3, 0xcf, 0xd3, 0x00, 0xff])
    const text = btoa(String.fromCharCode(...bytes))
    expect(responseBytes({ text, encoding: 'base64' })).toEqual(bytes)
  })

  it('encodes text as UTF-8 and keeps a body wrongly marked as base64', () => {
    expect(responseBytes({ text: 'Zoë' })).toEqual(new TextEncoder().encode('Zoë'))
    expect(responseBytes({ text: '{"a":1}', encoding: 'base64' })).toEqual(
      new TextEncoder().encode('{"a":1}'),
    )
    expect(responseBytes({})).toHaveLength(0)
  })
})

describe('responseText', () => {
  it('decodes base64 as UTF-8', () => {
    const text = btoa(String.fromCharCode(...new TextEncoder().encode('Zoë')))
    expect(responseText({ text, encoding: 'base64' })).toBe('Zoë')
  })
})

describe('responseText in other encodings', () => {
  const read = (bytes: string, mimeType = 'text/html') =>
    responseText({ text: btoa(bytes), encoding: 'base64', mimeType })

  it('goes by the first bytes or the content type', () => {
    expect(read('Zo\xeb', 'text/html; charset=ISO-8859-1')).toBe('Zoë')
    expect(read('\x93\xfa\x96{', 'text/html; Charset="Shift_JIS"')).toBe('日本')
    expect(read('\xff\xfeH\0i\0')).toBe('Hi')
    expect(read('Zo\xc3\xab', 'text/html; charset=made-up')).toBe('Zoë')
  })
})

describe('base64ToText', () => {
  it('reads both alphabets, with and without padding', () => {
    expect(base64ToText('Wm/Dqz8+')).toBe('Zoë?>')
    expect(base64ToText('Wm_Dqz8-')).toBe('Zoë?>')
    expect(base64ToText('Wm8')).toBe('Zo')
  })

  it('has nothing for what isn’t base64, or not of a text', () => {
    for (const text of ['', 'a', 'no base64!', btoa('\xff\xfe'), btoa('a\0b')])
      expect(base64ToText(text)).toBeNull()
  })
})

describe('credentialsHint', () => {
  it('reads the name and password of basic authentication', () => {
    expect(credentialsHint('Basic YWRhOnPDqWNyZXQ=')).toEqual({ kind: 'base64', text: 'ada:sécret' })
    expect(credentialsHint('Basic realm="Staging"')).toBeNull()
    expect(credentialsHint('Bearer YWRhOnNlY3JldA==')).toBeNull()
  })
})

describe('decodeHint', () => {
  it('reads base64 with letters of any alphabet', () => {
    expect(decodeHint('eyJuYW1lIjoiWm/DqyDml6XmnKwifQ==')).toEqual({
      kind: 'base64',
      text: '{"name":"Zoë 日本"}',
    })
  })

  it('keeps long numbers in base64 JSON', () => {
    expect(decodeHint(btoa('{ "sub": 12345678901234567890 }'))).toEqual({
      kind: 'base64',
      text: '{"sub":12345678901234567890}',
    })
  })
})

describe('responseFileName', () => {
  it.each([
    ['https://x.com/files/report.pdf?v=2', 'application/pdf', 'report.pdf'],
    ['https://x.com/my%20report.pdf', 'application/pdf', 'my report.pdf'],
    ['https://x.com/export', 'application/pdf', 'response.pdf'],
    ['https://x.com/download.php?id=7', 'application/pdf', 'response.pdf'],
    ['https://x.com/v1.2/', 'application/problem+json; charset=utf-8', 'response.json'],
    ['https://x.com/logo', 'image/svg+xml', 'response.svg'],
    ['https://x.com/photo', 'image/jpeg', 'response.jpg'],
    ['https://x.com/%2e%2e%2fetc.txt', 'text/plain', 'response.txt'],
    ['https://x.com/bad%zz.js', 'text/javascript', 'bad%zz.js'],
    ['https://x.com/app.example.com:8080', 'application/vnd.acme.report', 'response.txt'],
    ['https://x.com/export', 'application/vnd.ms-excel', 'response.xls'],
    ['not a url', '', 'response.txt'],
  ])('names %s (%s) %s', (url, mime, name) => {
    expect(responseFileName(entry(0, { url, mime }))).toBe(name)
  })

  it('names a binary body of unknown type .bin', () => {
    const e = entry(0, { url: 'https://x.com/', mime: 'application/vnd.acme.report' })
    Object.assign(e.raw.response.content, { encoding: 'base64', text: btoa('\0\x01\x02') })
    expect(responseFileName(e)).toBe('response.bin')
  })

  it('goes by what a file is when the server doesn’t say', () => {
    const e = entry(0, { url: 'https://x.com/', mime: 'application/octet-stream' })
    Object.assign(e.raw.response.content, { encoding: 'base64', text: btoa('%PDF-1.7') })
    expect(responseFileName(e)).toBe('response.pdf')
  })
})
