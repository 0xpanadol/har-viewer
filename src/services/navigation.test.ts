import { beforeEach, describe, expect, it, vi } from 'vitest'
import { harEntry } from '@/har/test-utils'
import { useAppStore } from '@/store'
import { moveSelection, type Step } from './navigation'

vi.hoisted(() => {
  // The app store binds to localStorage on import; Node has no usable one.
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
})

const store = useAppStore.getState
const PAGES = ['a', 'b', 'c']

function move(step: Step) {
  moveSelection(step)
  return store().selectedId
}

describe('moveSelection', () => {
  beforeEach(() => {
    store().openCapture({
      log: {
        // Two requests per page: 0 and 1, 2 and 3, 4 and 5.
        entries: PAGES.flatMap((page) => [harEntry({ page }), harEntry({ page })]),
        pages: PAGES.map((id) => ({ id, title: id, startedDateTime: '', pageTimings: {} })),
      },
      fileName: 'test.har',
    })
  })

  it('goes through the list and stops at its ends', () => {
    expect(move(1)).toBe(0)
    expect(move(-1)).toBe(0)
    expect(move('last')).toBe(5)
    expect(move(1)).toBe(5)
    expect(move('first')).toBe(0)
  })

  it('steps over collapsed pages', () => {
    store().setCollapsedPages(['b'])
    store().select(1)
    expect(move(1)).toBe(4)
    expect(move(-1)).toBe(1)
    expect(store().collapsedPages).toEqual(['b'])
  })

  it('goes on from the heading of the page that was collapsed around the selection', () => {
    store().select(2)
    store().setCollapsedPages(['b'])
    expect(move(1)).toBe(4)
    store().select(3)
    store().setCollapsedPages(['b'])
    expect(move(-1)).toBe(1)
  })

  it('starts from the nearest end when the selected request is filtered out', () => {
    store().select(2)
    store().toggleHidden('pages', 'b')
    expect(move(1)).toBe(0)
    store().select(2)
    expect(move(-1)).toBe(5)
    store().resetFilters()
  })
})
