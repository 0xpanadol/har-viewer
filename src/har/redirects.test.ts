import { describe, expect, it } from 'vitest'
import { isRedirect, redirectChains } from './redirects'
import { entry } from './test-utils'
import type { Entry } from './types'

const chains = (...entries: Entry[]) => redirectChains(entries).map((chain) => chain.map((e) => e.id))
const redirect = (id: number, url: string, redirectURL: string, start = id) =>
  entry(id, { url, redirectURL, start, status: 302 })

describe('redirectChains', () => {
  it('follows redirects to the final response', () => {
    expect(
      chains(
        redirect(0, 'http://x.com/', 'https://x.com/'),
        redirect(1, 'https://x.com/', 'https://x.com/home'),
        entry(2, { url: 'https://x.com/home', start: 2 }),
      ),
    ).toEqual([[0, 1, 2]])
  })

  it('takes the target from where the request went, and from the header when nothing else says it', () => {
    const headers = [{ name: 'Location', value: '../b?x=1#top' }]
    expect(
      chains(
        redirect(0, 'https://x.com/shop/a', '/shop/deep/a#part'),
        entry(1, { url: 'https://x.com/shop/deep/a', start: 1, status: 303, responseHeaders: headers }),
        entry(2, { url: 'https://x.com/shop/b?x=1', start: 2 }),
      ),
    ).toEqual([[0, 1, 2]])
  })

  it('only leads to what was requested later, and to each request once', () => {
    const page = 'https://x.com/page'
    expect(
      chains(
        entry(0, { url: page, start: 0 }),
        redirect(1, 'https://x.com/a', page),
        redirect(2, 'https://x.com/b', page),
        redirect(3, 'https://x.com/c', page),
        entry(4, { url: page, start: 4 }),
        entry(5, { url: page, start: 5 }),
      ),
    ).toEqual([
      [1, 4],
      [2, 5],
    ])
  })

  it('gets out of circles', () => {
    const [a, b] = ['https://x.com/a', 'https://x.com/b']
    expect(chains(redirect(0, a, b), redirect(1, b, a), redirect(2, a, b), redirect(3, b, a))).toEqual([
      [0, 1, 2, 3],
    ])
    expect(chains(redirect(0, a, a), entry(1, { url: a, start: 1 }))).toEqual([[0, 1]])
    expect(chains(redirect(0, a, b, 0), redirect(1, b, a, 0))).toEqual([])
  })

  it('leaves out redirects that lead nowhere', () => {
    expect(chains(redirect(0, 'https://x.com/', ''), redirect(1, 'https://x.com/', 'https://['))).toEqual([])
    expect(isRedirect(entry(0, { status: 304 }))).toBe(false)
  })

  it('stays fast when thousands of redirects lead to the same address', () => {
    const many = Array.from({ length: 20_000 }, (_, i) =>
      i % 2 ? entry(i, { url: 'https://x.com/end', start: i }) : redirect(i, 'https://x.com/', '/end'),
    )
    const start = performance.now()
    expect(redirectChains(many)).toHaveLength(10_000)
    expect(performance.now() - start).toBeLessThan(1000)
  })
})
