import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isHeading } from '@/har/pages'
import { harEntry } from '@/har/test-utils'
import { useAppStore } from './index'
import { selectListedEntries, selectRows, selectTimeScale, selectVisiblePages } from './selectors'

vi.hoisted(() => {
  // The app store binds to localStorage on import; Node has no usable one.
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
})

const store = useAppStore.getState
const rows = () => selectRows(store()).map((row) => (isHeading(row) ? row.page.title : row.id))
const listed = () => selectListedEntries(store()).map((e) => e.id)

const page = (id: string, start: number) => ({
  id,
  title: id,
  startedDateTime: harEntry({ start }).startedDateTime,
  pageTimings: {},
})

describe('requests grouped by page', () => {
  beforeEach(() => {
    const entries = [
      harEntry({ page: 'home', start: 0, time: 300 }),
      harEntry({ page: 'home', start: 100, time: 50, method: 'POST' }),
      harEntry({ page: 'cart', start: 5000, time: 200 }),
      harEntry({ page: 'cart', start: 5100, time: 400 }),
    ]
    store().openCapture({
      log: { entries, pages: [page('home', 0), page('cart', 5000)] },
      fileName: 'test.har',
    })
    store().resetFilters()
    store().setGroupByPage(true)
  })

  it('lists them below the heading of their page, or as a plain list', () => {
    expect(rows()).toEqual(['home', 0, 1, 'cart', 2, 3])
    store().setGroupByPage(false)
    expect(rows()).toEqual([0, 1, 2, 3])
    expect(selectRows(store())).toBe(selectListedEntries(store()))
  })

  it('leaves out the requests of a collapsed page until one of them is opened', () => {
    store().setCollapsedPages(['home', 'cart'])
    expect(rows()).toEqual(['home', 'cart'])
    expect(listed()).toEqual([])
    store().select(3)
    expect(rows()).toEqual(['home', 'cart', 2, 3])
    store().inspect(0)
    expect(rows()).toEqual(['home', 0, 1, 'cart', 2, 3])
  })

  it('does not touch what is collapsed when the opened request is in sight already', () => {
    store().setCollapsedPages(['cart'])
    const { collapsedPages } = store()
    store().select(1)
    expect(store().collapsedPages).toBe(collapsedPages)
  })

  it('scales time to the pages that have something to show', () => {
    expect(selectTimeScale(store())).toEqual({
      start: Date.UTC(2026, 0, 1),
      end: Date.UTC(2026, 0, 1) + 5500,
    })
    store().setFacet('methods', ['POST'])
    expect(selectVisiblePages(store()).map((p) => p.title)).toEqual(['home'])
    expect(selectTimeScale(store())).toEqual({ start: Date.UTC(2026, 0, 1), end: Date.UTC(2026, 0, 1) + 300 })
  })

  it('has no headings when there is only one page', () => {
    store().removeEntries([2, 3], null)
    expect(rows()).toEqual([0, 1])
  })
})
