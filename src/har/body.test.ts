import { describe, expect, it } from 'vitest'
import { bodyLines, detectLanguage, isBinary, isPicture, requestBodyText, responseBodyText } from './body'
import { entry } from './test-utils'
import type { HarPostData } from './types'

describe('detectLanguage', () => {
  it.each([
    ['application/ld+json', '', 'json'],
    ['text/html', '<p>', 'html'],
    ['text/html; charset=utf-8', ' {"ok":true}', 'json'],
    ['image/svg+xml', '<svg>', 'xml'],
    ['text/css', '[hidden]{}', 'css'],
    ['text/javascript', '[1]', 'js'],
    ['', '[1]', 'json'],
    ['', '<p>', 'html'],
    ['text/plain', 'hi', 'text'],
  ])('takes %s with %j for %s', (mimeType, text, language) => {
    expect(detectLanguage(mimeType, text)).toBe(language)
  })
})

describe('responseBodyText', () => {
  it('tells an empty body from one that the capture leaves out', () => {
    expect(responseBodyText(entry(0, { responseBody: 'hi' }))).toBe('hi')
    expect(responseBodyText(entry(0, { size: 500 }))).toBeUndefined()
    expect(responseBodyText(entry(0, { size: -1 }))).toBeUndefined()
    expect(responseBodyText(entry(0, { size: 0 }))).toBe('')
    expect(responseBodyText(entry(0, { size: 0, bodySize: 500 }))).toBeUndefined()
    expect(responseBodyText(entry(0, { size: 500, status: 304 }))).toBe('')
    expect(responseBodyText(entry(0, { size: 500, method: 'HEAD' }))).toBe('')
  })
})

describe('requestBodyText', () => {
  const sent = (postData: HarPostData | undefined, bodySize = 0) => {
    const e = entry(0)
    e.raw.request = { ...e.raw.request, postData, bodySize }
    return requestBodyText(e)
  }

  it('tells no body from one that the capture leaves out', () => {
    expect(sent(undefined)).toBe('')
    expect(sent(undefined, 20)).toBeUndefined()
    expect(sent({ mimeType: 'text/plain', text: 'hi' }, 2)).toBe('hi')
  })

  it('lists the fields of a form that was captured without its text', () => {
    const params = [
      { name: 'a', value: '1' },
      { name: 'photo', value: '', fileName: 'me.png' },
    ]
    expect(sent({ mimeType: 'multipart/form-data', params })).toBe('a=1\nphoto=me.png')
  })

  it('takes out the random boundary between the parts of a form', () => {
    const upload = (boundary: string) =>
      sent({
        mimeType: `multipart/form-data; boundary=${boundary}`,
        text: `--${boundary}\r\nx\r\n--${boundary}--`,
      })
    expect(upload('----WebKitFormBoundaryA1')).toBe(upload('----WebKitFormBoundaryZ9'))
  })
})

describe('bodyLines', () => {
  const json = { mimeType: 'application/json' }

  it('spreads JSON out, with keys in order if asked to', () => {
    expect(bodyLines('{"b":1,"a":2}', json)).toEqual(['{', '  "b": 1,', '  "a": 2', '}'])
    expect(bodyLines('{"b":1,"a":2}', { ...json, sorted: true })).toEqual(['{', '  "a": 2,', '  "b": 1', '}'])
    expect(bodyLines('{"cut off', json)).toEqual(['{"cut off'])
  })

  it('decodes form fields and puts each on a line', () => {
    const form = { mimeType: 'application/x-www-form-urlencoded' }
    expect(bodyLines('q=caf%C3%A9+noir&page=2', form)).toEqual(['q=café noir', 'page=2'])
  })

  it('splits text at any kind of line break, and nothing into no lines', () => {
    expect(bodyLines('a\r\nb\nc\rd', { mimeType: 'text/plain' })).toEqual(['a', 'b', 'c', 'd'])
    expect(bodyLines('', json)).toEqual([])
  })
})

describe('isBinary', () => {
  it('recognizes what was decoded as text but is not', () => {
    expect(isBinary('wOF2\0\x01\0')).toBe(true)
    expect(isBinary('\uFFFD\uFFFDab\uFFFD')).toBe(true)
    expect(isBinary(`Price: 5 \uFFFD, ${'or best offer '.repeat(9)}`)).toBe(false)
    expect(isBinary('')).toBe(false)
  })
})

describe('isPicture', () => {
  it('leaves out SVG, which reads better as text', () => {
    expect(['image/png', 'image/svg+xml', 'text/html'].map(isPicture)).toEqual([true, false, false])
  })
})
