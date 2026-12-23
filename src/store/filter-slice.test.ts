import { beforeEach, describe, expect, it } from 'vitest'
import { create } from 'zustand'
import { createFilterSlice, type FilterSlice } from './filter-slice'

type Slice = Parameters<typeof createFilterSlice>

describe('facets', () => {
  let store: () => FilterSlice
  beforeEach(() => {
    store = create<FilterSlice>()((...a) => createFilterSlice(...(a as unknown as Slice))).getState
  })

  it('never both picks and hides a value', () => {
    store().toggleFacet('domains', 'a.com')
    store().toggleFacet('domains', 'b.com')
    store().toggleHidden('domains', 'a.com')
    expect(store()).toMatchObject({ domains: ['b.com'], hidden: { domains: ['a.com'] } })

    store().toggleFacet('domains', 'a.com')
    expect(store()).toMatchObject({ domains: ['b.com', 'a.com'], hidden: {} })
  })

  it('leaves no empty list behind when the last value is shown again', () => {
    store().toggleHidden('kinds', 'img')
    store().toggleHidden('domains', 'ads.com')
    store().toggleHidden('kinds', 'img')
    expect(store().hidden).toEqual({ domains: ['ads.com'] })
  })

  it('shows only the given values, whatever was hidden before', () => {
    store().toggleHidden('types', 'json')
    store().toggleHidden('kinds', 'img')
    store().setFacet('types', ['js'])
    expect(store()).toMatchObject({ types: ['js'], hidden: { kinds: ['img'] } })
  })

  it('saves hidden values with a view, and fills in what older views do not have', () => {
    store().toggleHidden('domains', 'ads.com')
    store().setFacet('kinds', ['fetch'])
    store().setTimeWindow([0, 10])
    store().saveView('API')
    store().resetFilters()
    expect(store().hidden).toEqual({})
    store().applyView(store().savedViews[0]!.id)
    expect(store()).toMatchObject({ kinds: ['fetch'], hidden: { domains: ['ads.com'] }, timeWindow: null })

    store().savedViews.push({ id: 'old', name: 'Old', criteria: { query: 'x', methods: ['GET'] } as never })
    store().applyView('old')
    expect(store()).toMatchObject({ query: 'x', methods: ['GET'], kinds: [], urls: [], hidden: {} })
  })

  it('leaves pages out of a view, which mean nothing in another capture', () => {
    store().setFacet('pages', ['page_1'])
    store().toggleHidden('pages', 'page_2')
    store().toggleHidden('kinds', 'img')
    store().saveView('No pictures')
    expect(store().savedViews[0]!.criteria).not.toHaveProperty('pages')
    store().applyView(store().savedViews[0]!.id)
    expect(store()).toMatchObject({ pages: [], hidden: { kinds: ['img'] } })
  })
})
