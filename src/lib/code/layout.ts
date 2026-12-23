/** How far lines go before they are split up, where possible. */
export const LINE_WIDTH = 80
export const INDENT_WIDTH = 2

/** Nothing worth reading is nested this deep, and the indentation alone would fill the memory. */
const MAX_DEPTH = 1000

const indents: string[] = []

/** Throws a `RangeError`, just as code does that calls itself too many times. */
export function assertDepth(depth: number): void {
  if (depth > MAX_DEPTH) throw new RangeError('Nested too deeply')
}

/** The start of a line, that many levels deep. */
export function indentation(depth: number): string {
  assertDepth(depth)
  return (indents[depth] ??= ' '.repeat(depth * INDENT_WIDTH))
}
