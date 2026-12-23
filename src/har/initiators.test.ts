import { describe, expect, it } from 'vitest'
import { buildInitiatorTree, initiatorRows } from './initiators'
import { entry } from './test-utils'

const url = (name: string) => `https://a.com/${name}`
const requests = [
  entry(0, { start: 0, url: url('page') }),
  entry(1, { start: 1, url: url('app.js'), initiator: url('page') }),
  entry(2, { start: 2, url: url('data'), initiator: url('app.js') }),
  entry(3, { start: 3, url: url('style.css'), initiator: url('page') }),
  entry(4, { start: 4, url: url('other') }),
]
const tree = buildInitiatorTree(requests)
const shown = (...collapsed: number[]) => initiatorRows(tree, new Set(collapsed))

describe('buildInitiatorTree', () => {
  it('puts requests below what made them and counts them', () => {
    expect(tree.map(({ entry, size }) => [entry.id, size])).toEqual([
      [0, 3],
      [4, 0],
    ])
  })

  it('takes a request that something later made as one that nothing made', () => {
    const loop = [
      entry(0, { start: 0, url: url('a'), initiator: url('b') }),
      entry(1, { start: 1, url: url('b'), initiator: url('a') }),
    ]
    expect(buildInitiatorTree(loop)).toMatchObject([{ entry: { id: 0 }, size: 1 }])
  })
})

describe('initiatorRows', () => {
  it('lists each branch below its parent', () => {
    expect(shown().map((r) => [r.node.entry.id, r.depth, r.parent])).toEqual([
      [0, 0, -1],
      [1, 1, 0],
      [2, 2, 1],
      [3, 1, 0],
      [4, 0, -1],
    ])
    expect(shown()[3]).toMatchObject({ position: 2, siblings: 2 })
  })

  it('leaves out what is in collapsed branches', () => {
    expect(shown(1).map((r) => r.node.entry.id)).toEqual([0, 1, 3, 4])
    expect(shown(0, 1).map((r) => r.node.entry.id)).toEqual([0, 4])
  })
})
