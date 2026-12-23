import { describe, expect, it } from 'vitest'
import { formatLooseJson } from './json'

describe('formatLooseJson', () => {
  it('lays out valid JSON as JSON.stringify does', () => {
    const value = { a: [1, { b: 'c,{"' }, []], d: {}, e: null, f: -1.5e3 }
    const spread = JSON.stringify(value, null, 2)
    expect(formatLooseJson(JSON.stringify(value))).toBe(spread)
    expect(formatLooseJson(spread)).toBe(spread)
  })

  it('takes JSON that is cut off', () => {
    expect(formatLooseJson('{"a":[1,{"b":"c d')).toBe('{\n  "a": [\n    1,\n    {\n      "b": "c d')
    expect(formatLooseJson('{"a":1}}]')).toBe('{\n  "a": 1\n}\n}\n]')
  })

  it('takes several values below each other', () => {
    expect(formatLooseJson('{"a":1}\n{"a":2}\n')).toBe('{\n  "a": 1\n}\n{\n  "a": 2\n}')
  })

  it('leaves what is in front of the data as it is', () => {
    expect(formatLooseJson(')]}\',\n{"a":1}')).toBe(')]}\',\n{\n  "a": 1\n}')
    expect(formatLooseJson('for(;;);[1]')).toBe('for(;;);\n[\n  1\n]')
    expect(formatLooseJson('<i>)</i>{}', { from: 3, to: 4 })).toBe(')')
  })

  it('formats part of a text, further in', () => {
    expect(formatLooseJson('<i>[1]</i>', { from: 3, to: 6, depth: 1 })).toBe('[\n    1\n  ]')
  })
})
