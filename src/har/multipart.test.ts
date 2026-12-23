import { describe, expect, it } from 'vitest'
import { boundaryIn, formBoundary, readParts, writeParts } from './multipart'

describe('boundaries', () => {
  it('finds one in a type with and without quotes, only for forms in parts', () => {
    expect(formBoundary('multipart/form-data; boundary=----abc')).toBe('----abc')
    expect(formBoundary('Multipart/Related; type="text/xml"; boundary="a b"; start=x')).toBe('a b')
    expect(formBoundary('multipart/form-data; charset=utf-8; boundary="abc"')).toBe('abc')
    expect(formBoundary('text/plain; boundary=abc')).toBeUndefined()
    expect(formBoundary('')).toBeUndefined()
  })

  it('finds one in the text of a form, and not in other text that starts with dashes', () => {
    expect(boundaryIn('------abc\r\nContent-Disposition: form-data; name="a"')).toBe('----abc')
    expect(boundaryIn('--abc \ncontent-type: text/plain')).toBe('abc')
    expect(boundaryIn('--abc\nhello')).toBeUndefined()
    expect(boundaryIn('---\ntitle: x')).toBeUndefined()
  })
})

describe('parts', () => {
  const params = [
    { name: 'a "b"', value: ' line\r\n\r\nline \r\n' },
    { name: 'empty', value: '' },
    { name: 'photo', value: 'PNG--x', fileName: 'me.png', contentType: 'image/png' },
  ]

  it('writes them like browsers do', () => {
    expect(writeParts(params.slice(2), '--x')).toBe(
      '----x\r\nContent-Disposition: form-data; name="photo"; filename="me.png"\r\n' +
        'Content-Type: image/png\r\n\r\nPNG--x\r\n----x--\r\n',
    )
    expect(writeParts(params, 'x')).toContain('name="a %22b%22"')
  })

  it('reads what it wrote, spaces and blank lines included', () => {
    const parts = readParts(writeParts(params, '--x'), '--x')
    expect(parts).toMatchObject([{ ...params[0], name: 'a %22b%22' }, params[1]!, params[2]!])
  })

  it('reads line feeds, any order of attributes, and parts that say nothing about themselves', () => {
    const text = '--x\nContent-Disposition: form-data; filename="f"; name="n"\n\n1\n--x\r\n\r\nbare\r\n--x--'
    expect(readParts(text, 'x')).toMatchObject([
      { name: 'n', fileName: 'f', value: '1' },
      { name: '', value: 'bare' },
    ])
  })
})
