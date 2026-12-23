import { describe, expect, it } from 'vitest'
import { fieldsOf, formatQuery, parseLines, parseQuery, queryOf, withQuery, type Field } from './query'

const field = (name: string, value: string, enabled = true): Field => ({ name, value, enabled })
const shown = (fields: readonly Field[]) =>
  fields.map((f) => `${f.enabled ? '' : '#'}${f.name}=${f.value}`).join(' ')

describe('query strings', () => {
  it('decodes names and values for editing', () => {
    expect(shown(parseQuery('q=caf%C3%A9+au%20lait&a%5B0%5D=x=y&flag&bad=%zz'))).toBe(
      'q=café au lait a[0]=x=y flag= bad=%zz',
    )
  })

  it('writes untouched fields exactly as they were', () => {
    const query = "q=a+b&c=d%20e&flag&lower=%c3%a9&raw=it's(~)&bad=%zz"
    expect(formatQuery(parseQuery(query))).toBe(query)
  })

  it('encodes edited fields so that both queries and forms read them back', () => {
    expect(formatQuery([field('a b', '1+1 = 2 & ü')])).toBe('a%20b=1%2B1%20%3D%202%20%26%20%C3%BC')
  })

  it('leaves out blank fields and those switched off', () => {
    expect(formatQuery([field('a', '1'), field('b', '2', false), field('', ''), field('c', '')])).toBe(
      'a=1&c=',
    )
  })

  it('splits a URL without needing it to be complete', () => {
    expect(queryOf('https://x.com/a?b=1?2#c?d')).toBe('b=1?2')
    expect(queryOf('/a#?b')).toBe('')
    expect(withQuery('https://x.com/a?b=1#c', 'd=2')).toBe('https://x.com/a?d=2#c')
    expect(withQuery('https://x.com/a#c', 'd=2')).toBe('https://x.com/a?d=2#c')
    expect(withQuery('{{host}}/a?b', '')).toBe('{{host}}/a')
  })

  it('keeps the fields switched off in place when the text around them is edited', () => {
    const known = [field('a', '1'), field('off', 'x', false), field('b', '2')]
    expect(fieldsOf('a=1&b=2', known)).toBe(known)
    expect(shown(fieldsOf('a=1&b=3&c=4', known))).toBe('a=1 #off=x b=3 c=4')
    expect(shown(fieldsOf('', known))).toBe('#off=x')
  })
})

describe('pasted lines', () => {
  it('reads headers and assignments, and skips everything else', () => {
    const text = ':method: GET\r\nAccept: text/html, */*\nCookie: a=b; c=d\n\n  page=2:3 \nflag\n'
    expect(shown(parseLines(text))).toBe('Accept=text/html, */* Cookie=a=b; c=d page=2:3 flag=')
  })
})
