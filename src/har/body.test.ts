import { describe, expect, it } from 'vitest'
import {
  comparableSources,
  detectLanguage,
  formBoundary,
  isBinary,
  isSvg,
  requestBodyText,
  responseBodyText,
  type Body,
} from './body'
import { entry } from './test-utils'
import type { HarPostData } from './types'

describe('detectLanguage', () => {
  it.each([
    ['application/ld+json', '', 'json'],
    ['text/html', '<p>', 'html'],
    ['application/xhtml+xml', '<html>', 'html'],
    ['image/svg+xml', '<svg>', 'xml'],
    ['text/css', '[hidden]{}', 'css'],
    ['text/javascript', '[1]', 'js'],
    ['application/typescript', 'type A = 1', 'js'],
    ['application/graphql; charset=utf-8', '{ a }', 'graphql'],
    ['application/graphql-response+json', '{}', 'json'],
    ['', '[1]', 'json'],
    ['', '<p>', 'html'],
    ['', '<?xml version="1.0"?><feed>', 'xml'],
    ['text/plain', 'hi', 'text'],
    ['text/plain', '<- hi', 'text'],
  ])('takes %s with %j for %s', (mimeType, text, language) => {
    expect(detectLanguage(mimeType, text)).toBe(language)
  })

  it.each([
    ['text/html; charset=utf-8', ' {"ok":true}', 'json'],
    ['text/html', '<?xml version="1.0"?>\n<rss>', 'xml'],
    ['text/html', '<?xml version="1.0"?>\n<!DOCTYPE html>', 'html'],
    ['application/json', '<!doctype html>', 'html'],
    ['application/json', 'Not found: [id]', 'text'],
  ])('sees that %s is wrong about %j', (mimeType, text, language) => {
    expect(detectLanguage(mimeType, text)).toBe(language)
  })

  it('knows JSON that is a single value, cut off or guarded against being loaded as a script', () => {
    for (const text of ['true', '-1.5e3', '"hi"', '{"a":', ")]}',\n{}", 'for(;;);{}', '/*-secure-\n{}*/'])
      expect(detectLanguage('application/json', text), text).toBe('json')
  })

  it('goes by the address when the content type says nothing', () => {
    expect(detectLanguage('text/plain', 'a()', 'https://a.com/x.min.js?v=1.css#a')).toBe('js')
    expect(detectLanguage('application/octet-stream', '', 'https://a.com/A.CSS')).toBe('css')
    expect(detectLanguage('text/html', '<p>', 'https://a.com/a.js')).toBe('html')
    expect(detectLanguage('', 'a()', 'https://a.com/js')).toBe('text')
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

describe('formBoundary', () => {
  it('finds it with and without quotes, only for forms in parts', () => {
    expect(formBoundary('multipart/form-data; boundary=----abc')).toBe('----abc')
    expect(formBoundary('Multipart/Related; type="text/xml"; boundary="a b"; start=x')).toBe('a b')
    expect(formBoundary('multipart/form-data; charset=utf-8; boundary="abc"')).toBe('abc')
    expect(formBoundary('text/plain; boundary=abc')).toBeUndefined()
    expect(formBoundary('')).toBeUndefined()
  })
})

describe('comparableSources', () => {
  const layouts = (a: Body, b: Body, sorted = false) =>
    comparableSources([a, b], { sorted }).map(({ layout }) => layout)
  const json = { text: '{}', mimeType: 'application/json' }
  const code = { text: 'a()\nb()\n', mimeType: 'text/javascript' }
  const minified = { text: 'a();'.repeat(99), mimeType: 'text/javascript' }

  it('spreads JSON out, with keys in order if asked to', () => {
    expect(layouts(json, json)).toEqual(['comparable', 'comparable'])
    expect(layouts(json, json, true)).toEqual(['sorted', 'sorted'])
  })

  it('spreads code out only when one of the two is minified, so that changed spaces show', () => {
    expect(layouts(code, code)).toEqual(['original', 'original'])
    expect(layouts(code, minified)).toEqual(['comparable', 'comparable'])
    expect(layouts(json, code)).toEqual(['comparable', 'original'])
  })

  it('decodes form fields and puts each on a line', () => {
    const form = { text: 'q=caf%C3%A9+noir&page=2', mimeType: 'application/x-www-form-urlencoded' }
    expect(comparableSources([form, form])[0].text).toBe('q=café noir\npage=2')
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

describe('isSvg', () => {
  it('knows SVG by its type or its content', () => {
    expect(isSvg('image/svg+xml', '')).toBe(true)
    expect(isSvg('text/plain', '<?xml version="1.0"?>\n<!-- made by hand -->\n<svg viewBox="0 0 1 1">')).toBe(
      true,
    )
    expect(isSvg('text/html', '<p>An <svg></svg></p>')).toBe(false)
    expect(isSvg('image/png', '<h1>404</h1>')).toBe(false)
  })
})
