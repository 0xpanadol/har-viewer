import { beforeEach, describe, expect, it } from 'vitest'
import { entry } from '@/har/test-utils'
import { useAppStore } from '@/store'
import { diffPartner, openDiff, tickedPair } from './diff-partner'

const store = useAppStore.getState
const call = (id: number, url: string) => entry(id, { url, start: id * 100 })

const entries = [
  call(0, 'https://x.com/poll?t=1'),
  call(1, 'https://x.com/other'),
  call(2, 'https://x.com/poll?t=2'),
  call(3, 'https://x.com/poll?t=3'),
]

beforeEach(() => useAppStore.setState({ entries, checkedIds: [], selectedId: null }))

const partnerOf = (id: number) => diffPartner(store(), entries[id]!)?.label

describe('diffPartner', () => {
  it('prefers the inspected request, then the only other ticked one', () => {
    useAppStore.setState({ checkedIds: [2, 3] })
    expect(partnerOf(3)).toBe('#3')
    useAppStore.setState({ selectedId: 1 })
    expect(partnerOf(3)).toBe('#2')
  })

  it('falls back to the call to the same endpoint before or after it', () => {
    expect(partnerOf(3)).toBe('previous call, #3')
    expect(partnerOf(0)).toBe('next call, #3')
    useAppStore.setState({ selectedId: 3 })
    expect(partnerOf(3)).toBe('previous call, #3')
  })

  it('finds none for the only call to an endpoint', () => {
    expect(partnerOf(1)).toBeUndefined()
  })
})

describe('openDiff', () => {
  it('puts the earlier request first, whatever the order they were ticked in', () => {
    useAppStore.setState({ checkedIds: [3, 0] })
    openDiff(...tickedPair(store())!)
    expect(store().dialog).toMatchObject({ type: 'diff', pairs: [[entries[0], entries[3]]], index: 0 })
  })

  it('needs exactly two ticked requests', () => {
    useAppStore.setState({ checkedIds: [3, 0, 1] })
    expect(tickedPair(store())).toBeNull()
  })
})
