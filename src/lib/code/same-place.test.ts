import { describe, expect, it } from 'vitest'
import { samePlace } from './same-place'

describe('samePlace', () => {
  const minified = 'a(){b;c}'
  const spread = 'a() {\n  b;\n  c\n}'

  it('finds the same character in a text with other white space, both ways', () => {
    for (const [i, char] of [...minified].entries()) {
      if (i > 0) expect(spread[samePlace(minified, i, spread)]).toBe(char)
      expect(samePlace(spread, samePlace(minified, i, spread), minified)).toBe(i)
    }
  })

  it('stays at the start and the end', () => {
    expect(samePlace(minified, 0, ` ${spread}`)).toBe(0)
    expect(samePlace(minified, minified.length, spread)).toBe(spread.length)
  })
})
