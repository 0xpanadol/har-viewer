import { INDENT_WIDTH } from './layout'

export const TAB_WIDTH = 4

const TAB = 9
const SPACE = 32
/** By character code: whether a line can go on in the next row after it, without white space nearby. */
const JOINTS = new Uint8Array(128)
for (const character of ',;:(){}[]>|&?/=-') JOINTS[character.charCodeAt(0)] = 1

const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff

/** Hangul, kana, ideographs and full-width forms, and the first half of an emoji. */
const isWide = (code: number) =>
  code >= 0x1100 &&
  (code <= 0x115f ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xdbff) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6))

const PART_BITS = 8

/**
 * Which parts of a text, each of 256 characters, have tabs or wide characters in them. In the others,
 * which are most of them, there is no need to add up the columns.
 */
export function unevenParts(text: string): Uint8Array<ArrayBuffer> {
  const parts = new Uint8Array((text.length >> PART_BITS) + 1)
  for (let at = 0; at < text.length; at++) {
    const code = text.charCodeAt(at)
    if (code === TAB || isWide(code)) parts[at >> PART_BITS] = 1
  }
  return parts
}

/** Cuts the lines of a text into rows of a width in columns, of which most characters take up one. */
export interface Ruler {
  /** Where the row ends that starts at a place in a line. */
  rowEnd: (start: number, lineEnd: number, columns: number) => number
  /** How many columns the row takes up that was asked for last. */
  used: () => number
  /** How far to indent the rows below the first one of a line: further than the line is. */
  indentBelow: (lineStart: number, columns: number) => number
}

interface RulerInput {
  text: string
  /** As `unevenParts` has them. */
  uneven: Uint8Array
}

/** `wide` is how many columns a wide character takes up, which depends on the font. */
export function createRuler({ text, uneven }: RulerInput, wide = 2): Ruler {
  let used = 0

  const isEven = (start: number, end: number) => {
    for (let part = start >> PART_BITS; part <= end >> PART_BITS; part++) if (uneven[part]) return false
    return true
  }

  const widthOf = (code: number, column: number) => {
    if (code === TAB) return TAB_WIDTH - (column % TAB_WIDTH)
    if (isLowSurrogate(code)) return 0
    return isWide(code) ? wide : 1
  }

  /** The first place in the line that no longer fits. */
  const edgeOf = (start: number, lineEnd: number, columns: number) => {
    const edge = Math.min(lineEnd, start + columns)
    if (isEven(start, edge)) {
      used = edge - start
      return edge
    }
    used = 0
    let at = start
    for (; at < lineEnd; at++) {
      const width = widthOf(text.charCodeAt(at), used)
      if (width > 0 && used + width > columns && at > start) break
      used += width
    }
    return at
  }

  return {
    rowEnd: (start, lineEnd, columns) => {
      const edge = edgeOf(start, lineEnd, columns)
      if (edge === lineEnd) return edge
      // It doesn't show when a space is over the edge.
      if (text.charCodeAt(edge) === SPACE) return edge + 1
      let joint = 0
      let after = text.charCodeAt(edge)
      for (let at = edge; at > start && edge - at <= columns / 2; at--) {
        const before = text.charCodeAt(at - 1)
        if (before === SPACE || before === TAB) return at
        if (!joint && JOINTS[before] && !JOINTS[after]) joint = at
        after = before
      }
      return joint || edge
    },
    used: () => used,
    indentBelow: (lineStart, columns) => {
      let indent = 0
      for (let at = lineStart; indent < columns; at++) {
        const code = text.charCodeAt(at)
        if (code !== SPACE && code !== TAB) break
        indent += widthOf(code, indent)
      }
      return indent && Math.min(indent + INDENT_WIDTH, columns >> 1)
    },
  }
}
