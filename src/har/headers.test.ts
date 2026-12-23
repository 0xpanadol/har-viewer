import { describe, expect, it } from 'vitest'
import { headerError, isDerivedHeader, isSetByBrowser } from './headers'

describe('headers', () => {
  it.each([
    [':authority', 'x.com', true],
    ['Content-Length', '3', true],
    ['host', 'X.com:8080', true],
    ['host', 'x.com', false],
    ['accept', '*/*', false],
  ])('knows whether %s: %s follows from the request', (name, value, derived) => {
    expect(isDerivedHeader({ name, value }, 'https://x.com:8080/a')).toBe(derived)
  })

  it('knows which ones a page can’t set', () => {
    const names = ['Cookie', 'sec-ch-ua', 'Proxy-Authorization', 'User-Agent', 'Authorization', 'X-Sec']
    expect(names.filter(isSetByBrowser)).toEqual(names.slice(0, 4))
  })

  it('says what is wrong with a header that can’t be sent', () => {
    expect(headerError({ name: 'X-Ok_1', value: 'é\tü' })).toBeNull()
    expect(headerError({ name: 'X Bad', value: '' })).toMatch(/letters, digits/)
    expect(headerError({ name: '', value: '1' })).toMatch(/needs a name/)
    expect(headerError({ name: 'a', value: '1\n2' })).toMatch(/line breaks/)
    expect(headerError({ name: 'a', value: '✓' })).toMatch(/Latin-1/)
  })
})
