const SPACE = 32

/** Finds a place in a text again after it was laid out anew, which only changes white space. */
export function samePlace(before: string, offset: number, after: string): number {
  let characters = 0
  for (let i = 0; i < offset; i++) if (before.charCodeAt(i) > SPACE) characters++
  let at = 0
  while (at < after.length && (characters > 0 || after.charCodeAt(at) <= SPACE)) {
    if (after.charCodeAt(at) > SPACE) characters--
    at++
  }
  return offset > 0 ? at : 0
}
