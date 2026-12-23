import { describe, expect, it } from 'vitest'
import { mainHost, sameFiles } from './capture-info'
import { entry } from './test-utils'

describe('mainHost', () => {
  it('is the host of the first document', () => {
    const entries = [
      entry(0, { url: 'https://cdn.com/a.js', mime: 'text/javascript' }),
      entry(1, { url: 'https://cdn.com/b.js', mime: 'text/javascript' }),
      entry(2, { url: 'https://shop.com/', mime: 'text/html' }),
    ]
    expect(mainHost(entries)).toBe('shop.com')
  })

  it('is the host with most requests when there is no document', () => {
    const urls = ['https://a.com/1', 'https://b.com/1', 'data:text/plain,', 'https://b.com/2']
    expect(mainHost(urls.map((url, i) => entry(i, { url })))).toBe('b.com')
    expect(mainHost([entry(0, { url: 'nonsense' })])).toBe('')
  })
})

describe('sameFiles', () => {
  const file = (name: string, size = 1) => ({ name, size, lastModified: 5 })

  it('compares names, sizes and dates in any order', () => {
    expect(sameFiles([file('a'), file('b')], [file('b'), file('a')])).toBe(true)
    expect(sameFiles([file('a')], [file('a', 2)])).toBe(false)
    expect(sameFiles([file('a')], [file('a'), file('b')])).toBe(false)
  })

  it('knows nothing about captures without files', () => {
    expect(sameFiles([], [])).toBe(false)
  })
})
