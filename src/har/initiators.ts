import { findHeader } from './headers'
import type { Entry, HarEntry } from './types'
import { splitUrl } from './url'

interface Source {
  /** Empty when it isn't known. */
  url: string
  /** Counted from 0, like browsers do. */
  line?: number
}

/** What made a request: what the browser recorded, the topmost code that ran, or else the Referer. */
function sourceOf({ _initiator, request }: HarEntry): Source {
  if (_initiator?.url) return { url: _initiator.url, line: _initiator.lineNumber }
  for (let stack = _initiator?.stack; stack; stack = stack.parent) {
    const frame = stack.callFrames?.find((f) => f?.url)
    if (frame?.url) return { url: frame.url, line: frame.lineNumber }
  }
  return { url: findHeader(request?.headers, 'referer') ?? '' }
}

export const initiatorUrl = (e: HarEntry): string => sourceOf(e).url

/** "app.js:120", the host for a page without a name of its own, or how it came about: "preflight". */
export function initiatorLabel({ raw }: Entry): string {
  const { url, line } = sourceOf(raw)
  const type = raw._initiator?.type ?? ''
  if (!url) return type === 'other' ? '' : type
  const { host, path } = splitUrl(url)
  const name = path.split('?')[0]!.split('/').pop() || host || url
  return line === undefined ? name : `${name}:${line + 1}`
}

/** The whole address with the line, for where there is room for it. */
export function initiatorDetail({ raw }: Entry): string {
  const { url, line } = sourceOf(raw)
  return url && line !== undefined ? `${url}:${line + 1}` : url
}

export interface InitiatorNode {
  entry: Entry
  children: InitiatorNode[]
  /** Total descendants, for the collapsed-state badge. */
  size: number
}

/**
 * Builds the "who requested what" forest from what the browser recorded, or else the Referer header.
 * The first request for a URL owns its children; cycles are broken by only linking to earlier nodes.
 */
export function buildInitiatorTree(entries: readonly Entry[]): InitiatorNode[] {
  const ordered = entries.toSorted((a, b) => a.startTime - b.startTime || a.id - b.id)
  const nodes = ordered.map((entry): InitiatorNode => ({ entry, children: [], size: 0 }))
  const firstIndexByUrl = new Map<string, number>()
  nodes.forEach((node, i) => {
    if (!firstIndexByUrl.has(node.entry.url)) firstIndexByUrl.set(node.entry.url, i)
  })

  const roots: InitiatorNode[] = []
  nodes.forEach((node, i) => {
    const parentIndex = node.entry.initiator ? firstIndexByUrl.get(node.entry.initiator) : undefined
    // Only link to strictly earlier nodes, which makes cycles impossible.
    if (parentIndex !== undefined && parentIndex < i) nodes[parentIndex]!.children.push(node)
    else roots.push(node)
  })

  const measure = (node: InitiatorNode): number => {
    node.size = node.children.reduce((sum, child) => sum + 1 + measure(child), 0)
    return node.size
  }
  roots.forEach(measure)
  return roots
}

/** A row of the tree as it is shown. */
export interface InitiatorRow {
  node: InitiatorNode
  /** How many requests are above it in its branch. */
  depth: number
  /** Which one it is of those with the same parent, counted from 1. */
  position: number
  siblings: number
  /** The index of the row above that it belongs to, or -1. */
  parent: number
}

/** The rows of a tree from top to bottom, without what is in the branches that are collapsed. */
export function initiatorRows(
  tree: readonly InitiatorNode[],
  collapsed: ReadonlySet<number>,
): InitiatorRow[] {
  const rows: InitiatorRow[] = []
  const add = (nodes: readonly InitiatorNode[], depth: number, parent: number) => {
    nodes.forEach((node, i) => {
      rows.push({ node, depth, position: i + 1, siblings: nodes.length, parent })
      if (!collapsed.has(node.entry.id)) add(node.children, depth + 1, rows.length - 1)
    })
  }
  add(tree, 0, -1)
  return rows
}
