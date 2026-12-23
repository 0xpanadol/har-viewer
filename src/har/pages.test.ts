import { describe, expect, it } from 'vitest'
import { isHeading, listByPage, pagesOf, placePages, rangeOfPages, type ListRow } from './pages'
import { entry } from './test-utils'
import type { HarPage } from './types'

const DAY = Date.UTC(2026, 0, 1)
const iso = (start: number) => new Date(DAY + start).toISOString()

const page = (id: string, start: number, more: Partial<HarPage> = {}): HarPage => ({
  id,
  startedDateTime: iso(start),
  title: `https://shop.example.com/${id}`,
  pageTimings: {},
  ...more,
})

describe('pagesOf', () => {
  it('describes each page by its own requests and load times', () => {
    const pages = pagesOf(
      [
        page('home', 0, { pageTimings: { onContentLoad: 300, onLoad: 700 } }),
        page('cart', 60_000, { pageTimings: { onContentLoad: 4_200, onLoad: 7_800 } }),
      ],
      [
        entry(0, { page: 'home', start: 0, time: 200 }),
        entry(1, { page: 'home', start: 500, time: 1_000 }),
        entry(2, { page: 'cart', start: 60_000, time: 400 }),
      ],
    )
    expect(pages).toEqual([
      {
        id: 'home',
        number: 1,
        title: '/home',
        url: 'https://shop.example.com/home',
        startTime: DAY,
        range: { start: DAY, end: DAY + 1_500 },
        domContentLoaded: 300,
        load: 700,
        finish: 1_500,
        requests: 2,
      },
      {
        id: 'cart',
        number: 2,
        title: '/cart',
        url: 'https://shop.example.com/cart',
        startTime: DAY + 60_000,
        // It loaded after its last request, which has to be on the scale as well.
        range: { start: DAY + 60_000, end: DAY + 67_800 },
        domContentLoaded: 4_200,
        load: 7_800,
        finish: 400,
        requests: 1,
      },
    ])
  })

  it('orders pages by when they were opened, and leaves out those without requests', () => {
    const pages = pagesOf(
      [page('b', 500), page('unused', 100), page('undated', 0, { startedDateTime: 'soon' }), page('a', 0)],
      [
        entry(0, { page: 'b', start: 500 }),
        entry(1, { page: 'undated', start: 300 }),
        entry(2, { page: 'a' }),
      ],
    )
    expect(pages.map((p) => [p.number, p.id])).toEqual([
      [1, 'a'],
      [2, 'undated'],
      [3, 'b'],
    ])
  })

  it('keeps requests that belong to no page apart, at the end', () => {
    const pages = pagesOf([page('a', 100)], [entry(0, { start: 0 }), entry(1, { page: 'a', start: 100 })])
    expect(pages.map((p) => [p.number, p.id, p.title])).toEqual([
      [1, 'a', '/a'],
      [0, '', 'No page'],
    ])
  })

  it('takes everything for the first page when no request says where it belongs', () => {
    const pages = pagesOf([page('a', 0, { pageTimings: { onLoad: 50 } })], [entry(0), entry(1)])
    expect(pages).toHaveLength(1)
    expect(pages[0]).toMatchObject({ id: '', number: 1, title: '/a', load: 50, requests: 2 })
  })

  it('has one nameless group for a capture without pages', () => {
    expect(pagesOf(undefined, [entry(0), entry(1)])).toMatchObject([{ id: '', number: 0, requests: 2 }])
    expect(pagesOf([], [])).toEqual([])
  })

  it('names a page by its title, its document or its place', () => {
    const redirect = { url: 'http://shop.example.com/', mime: 'text/html', status: 301 }
    const document = { url: 'https://shop.example.com/', mime: 'text/html' }
    const titles = (listed: HarPage[]) =>
      pagesOf(listed, [
        entry(0, { page: 'a', ...redirect }),
        entry(1, { page: 'a', ...document }),
        entry(2, { page: 'b', start: 100 }),
      ]).map((p) => [p.title, p.url])

    expect(titles([page('a', 0, { title: 'Everyday gear' }), page('b', 100, { title: ' ' })])).toEqual([
      ['Everyday gear', 'https://shop.example.com/'],
      ['Page 2', ''],
    ])
    expect(titles([{ id: 'a' }, { id: 'b' }])).toEqual([
      ['shop.example.com', 'https://shop.example.com/'],
      ['Page 2', ''],
    ])
  })

  it('says the host of a page only when it is the start page or there are several hosts', () => {
    const titles = (...urls: string[]) =>
      pagesOf(
        urls.map((title, i) => page(`p${i}`, i, { title })),
        urls.map((_, i) => entry(i, { page: `p${i}`, start: i })),
      ).map((p) => p.title)

    const shop = 'https://shop.example.com'
    expect(titles(`${shop}/`, `${shop}/search?q=shoes`)).toEqual(['shop.example.com', '/search?q=shoes'])
    expect(titles(`${shop}/cart`, 'https://pay.example.com/card?id=1')).toEqual([
      'shop.example.com/cart',
      'pay.example.com/card?id=1',
    ])
  })

  it('ignores load times that were not recorded', () => {
    const [first] = pagesOf(
      [page('a', 0, { pageTimings: { onContentLoad: -1, onLoad: 0 } })],
      [entry(0, { page: 'a' })],
    )
    expect(first).toMatchObject({ domContentLoaded: null, load: null })
  })

  it.each([
    ['the clock of the page is hours off', -7_200_000],
    ['the page is dated after all of its requests', 90_000],
  ])('keeps the scale to the requests when %s', (_, start) => {
    const [first] = pagesOf(
      [page('a', start, { pageTimings: { onLoad: 800 } })],
      [entry(0, { page: 'a', start: 0, time: 100 }), entry(1, { page: 'a', start: 200, time: 100 })],
    )
    expect(first).toMatchObject({ range: { start: DAY, end: DAY + 300 }, finish: 300, load: 800 })
  })

  it('counts from when the page was opened, even if its first requests are gone', () => {
    const [first] = pagesOf(
      [page('a', 0, { pageTimings: { onLoad: 800 } })],
      [entry(0, { page: 'a', start: 500, time: 100 })],
    )
    expect(first).toMatchObject({ startTime: DAY, range: { start: DAY, end: DAY + 800 }, finish: 600 })
  })
})

describe('rangeOfPages', () => {
  it('covers all of them, leaving out what has no date', () => {
    const undated = entry(2)
    undated.startTime = 0
    const pages = pagesOf(
      [page('a', 0), page('b', 900)],
      [entry(0, { page: 'a', start: 100 }), entry(1, { page: 'b', start: 900 }), undated],
    )
    expect(rangeOfPages(pages)).toEqual({ start: DAY + 100, end: DAY + 1_000 })
    expect(rangeOfPages([])).toEqual({ start: 0, end: 0 })
  })
})

describe('placePages', () => {
  it('says where pages were opened and how much room there is up to the next one', () => {
    const pages = pagesOf(
      [page('a', 0), page('b', 200), page('c', 900)],
      [entry(0, { page: 'a' }), entry(1, { page: 'b', start: 200 }), entry(2, { page: 'c', start: 900 })],
    )
    const place = (start: number, end: number) =>
      placePages(pages, { start: DAY + start, end: DAY + end }).map(({ page: p, at, room }) => [
        p.id,
        at,
        room,
      ])

    expect(place(0, 1_000)).toEqual([
      ['a', 0, 0.2],
      ['b', 0.2, 0.7],
      ['c', 0.9, expect.closeTo(0.1) as number],
    ])
    expect(place(100, 500)).toEqual([['b', 0.25, 0.75]])
    expect(placePages(pages, { start: 0, end: 0 })).toEqual([])
  })
})

describe('listByPage', () => {
  const entries = [
    entry(4, { page: 'b', start: 900 }),
    entry(3, { page: 'a', start: 300 }),
    entry(2, { page: 'b', start: 800 }),
    entry(1, { page: 'a', start: 100 }),
  ]
  const pages = pagesOf([page('a', 0), page('b', 800)], entries)
  const outline = (rows: ListRow[]) =>
    rows.map((row) => (isHeading(row) ? `${row.page.id}(${row.entries.length})` : row.id))

  it('lists the requests under their pages in the order they have', () => {
    expect(outline(listByPage(entries, pages, new Set(), []))).toEqual(['a(2)', 3, 1, 'b(2)', 4, 2])
  })

  it('leaves out the requests of collapsed pages and pages without any', () => {
    expect(outline(listByPage(entries, pages, new Set(), ['b']))).toEqual(['a(2)', 3, 1, 'b(2)'])
    expect(outline(listByPage([entries[0]!], pages, new Set(), []))).toEqual(['b(1)', 4])
  })

  it('keeps pinned requests on top, but still counts them with their page', () => {
    expect(outline(listByPage(entries, pages, new Set([2]), ['b']))).toEqual([2, 'a(2)', 3, 1, 'b(2)'])
    expect(outline(listByPage(entries, pages, new Set([1, 3]), []))).toEqual([3, 1, 'b(2)', 4, 2])
  })
})
