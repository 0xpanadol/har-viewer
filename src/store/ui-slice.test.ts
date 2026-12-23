import { beforeEach, expect, it } from 'vitest'
import { harEntry } from '@/har/test-utils'
import { useAppStore } from './index'

const store = useAppStore.getState

const open = () =>
  store().openCapture({ log: { version: '1.2', pages: [], entries: [harEntry()] }, fileName: 'a.har' })

beforeEach(open)

it('zooms every time scale on its own, until another capture is opened', () => {
  store().setZoom('shared', { start: 1, end: 2 })
  store().setZoom('page 1', { start: 3, end: 4 })
  store().setZoom('shared', null)
  expect(store().zooms).toEqual({ 'page 1': { start: 3, end: 4 } })
  open()
  expect(store().zooms).toEqual({})
})

it('changes nothing for a scale that is shown in full already', () => {
  const { zooms } = store()
  store().setZoom('shared', null)
  expect(store().zooms).toBe(zooms)
})
