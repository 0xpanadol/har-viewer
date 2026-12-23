/*
 * In the source view, `data-index` is the number of a block, and `data-offset` is on the elements that
 * have the text, and says where in the source it starts.
 */

const elementOf = (node: Node | null) => (node instanceof Element ? node : node?.parentElement)

/**
 * The blocks in which the selection starts and ends, as far as they are in the view. That is also where
 * the last click was, from which Shift and another click select.
 */
export function selectedBlocks(view: Element): number[] {
  const selection = getSelection()
  if (!selection) return []
  const blocks = [selection.anchorNode, selection.focusNode].flatMap((node) => {
    const block = elementOf(node)?.closest<HTMLElement>('[data-index]')
    return block && view.contains(block) ? Number(block.dataset.index) : []
  })
  return [...new Set(blocks)]
}

/** How much of the text of an element comes before a place in it. */
function lengthBefore(element: Element, node: Node, offset: number): number {
  const range = document.createRange()
  range.setStart(element, 0)
  range.setEnd(node, offset)
  return range.toString().length
}

/**
 * Where in the source the selection starts and ends, also when most of what is in between isn't drawn.
 * Null when nothing in the view is selected.
 */
export function selectedText(view: Element): [start: number, end: number] | null {
  const selection = getSelection()
  if (!selection?.rangeCount || selection.isCollapsed) return null
  const range = selection.getRangeAt(0)
  const pieces = [...view.querySelectorAll<HTMLElement>('[data-offset]')].filter((piece) =>
    range.intersectsNode(piece),
  )
  const [first, last] = [pieces[0], pieces.at(-1)]
  if (!first || !last) return null
  const { startContainer, startOffset, endContainer, endOffset } = range
  return [
    Number(first.dataset.offset) +
      (first.contains(startContainer) ? lengthBefore(first, startContainer, startOffset) : 0),
    Number(last.dataset.offset) +
      (last.contains(endContainer) ? lengthBefore(last, endContainer, endOffset) : last.textContent.length),
  ]
}

/** Selects everything between the first and the last piece that are drawn. */
export function selectPieces(view: Element): void {
  const pieces = view.querySelectorAll('[data-offset]')
  const [first, last] = [pieces[0], pieces[pieces.length - 1]]
  if (first && last) getSelection()?.setBaseAndExtent(first, 0, last, last.childNodes.length)
}
