import { beforeEach, describe, expect, it, vi } from 'vitest'
import { harEntry } from '@/har/test-utils'
import { useAppStore } from '@/store'
import { selectVisibleCheckedIds } from '@/store/selectors'
import { deleteSelection } from './entry-actions'

vi.hoisted(() => {
  // The app store binds to localStorage on import; Node has no usable one.
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
})
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const store = useAppStore.getState
const ids = () => store().entries.map((e) => e.id)

describe('deleteSelection', () => {
  beforeEach(() => {
    const entries = ['a', 'b', 'a', 'b'].map((path) => harEntry({ url: `https://x.com/${path}` }))
    store().openCapture({ log: { entries }, fileName: 'test.har' })
  })

  it('deletes ticked rows without needing a selected one', () => {
    store().setChecked([1, 2], true)
    expect(deleteSelection()).toBe(true)
    expect(ids()).toEqual([0, 3])
    expect(store().checkedIds).toEqual([])
  })

  it('leaves ticked rows that a filter hides alone, and keeps them ticked', () => {
    store().setChecked([0, 1, 2], true)
    store().setQuery('/a')
    expect(selectVisibleCheckedIds(store())).toEqual([0, 2])
    deleteSelection()
    expect(ids()).toEqual([1, 3])
    expect(store().checkedIds).toEqual([1])
  })

  it('falls back to the selected row, and does nothing without one', () => {
    store().setChecked([1], true)
    store().setQuery('/a')
    expect(deleteSelection()).toBe(false)
    store().select(2)
    expect(deleteSelection()).toBe(true)
    expect(ids()).toEqual([0, 1, 3])
  })

  it('moves on to a request that is listed, not to one of a collapsed page', () => {
    const pages = ['a', 'b', 'c'].map((id) => ({ id, title: id, startedDateTime: '', pageTimings: {} }))
    const entries = pages.map((page) => harEntry({ page: page.id }))
    store().openCapture({ log: { entries, pages }, fileName: 'test.har' })
    store().select(0)
    store().setCollapsedPages(['b'])
    deleteSelection()
    expect(store()).toMatchObject({ selectedId: 2, collapsedPages: ['b'] })
  })
})
