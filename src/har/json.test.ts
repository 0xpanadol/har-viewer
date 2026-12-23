import { describe, expect, it } from 'vitest'
import { formatJson, formatJsonForReading, parseJson, pathToLine, sortKeys, survivesJsonParse } from './json'
import { createSampleLog } from './sample'

const format = (text: string, indent?: number) => formatJson(parseJson(text)!, indent)

describe('formatJson', () => {
  it.each(['12345678901234567890', '-0', '1.10', '1e400', '0.1000000000000000055', '1E+2'])(
    'keeps %s as written',
    (number) => {
      expect(format(`{"id":${number},"list":[${number}]}`, 0)).toBe(`{"id":${number},"list":[${number}]}`)
      expect(format(number)).toBe(number)
    },
  )

  it('keeps repeated keys and the order of integer-like keys', () => {
    expect(format('{"b":1,"2":1,"1":2,"b":3}', 0)).toBe('{"b":1,"2":1,"1":2,"b":3}')
  })

  it.each([
    '{}',
    '[]',
    'null',
    '"x"',
    ' [ true , false , null , { } , [ ] ] ',
    '{"a":{"b":[1,{"c":"d"}],"e":[]},"__proto__":1}',
    String.raw`["\"", "\\", "a\\\"b", "\\\\", "\u00e9\n\/", "{[,:]}", "", {"\"k\\":"\t"}]`,
    '\r\n{\t"a"\n:\r1\n,"b" : "x y" }\n',
  ])('matches JSON.stringify for %s', (text) => {
    const value: unknown = JSON.parse(text)
    expect(format(text)).toBe(JSON.stringify(value, null, 2))
    expect(format(text, 0)).toBe(JSON.stringify(value))
  })

  it('matches JSON.stringify for a whole capture', () => {
    const text = JSON.stringify(createSampleLog(), null, 1)
    expect(format(text)).toBe(JSON.stringify(JSON.parse(text), null, 2))
  })
})

describe('parseJson', () => {
  it.each(['', '{', '{"a":1,}', '[1 2]', 'NaN', '01', "{'a':1}", '{"a":1}{"a":1}'])('rejects %j', (text) => {
    expect(parseJson(text)).toBeUndefined()
  })
})

describe('survivesJsonParse', () => {
  it('accepts JSON that JavaScript values represent exactly, however it is laid out', () => {
    expect(survivesJsonParse('{ "a": [1, 2.5, "\\u00e9"], "b": null }')).toBe(true)
  })

  it.each(['[12345678901234567890]', '[1.10]', '{"a":1,"a":2}', '{"b":1,"1":2}', 'not json'])(
    'rejects %s',
    (text) => {
      expect(survivesJsonParse(text)).toBe(false)
    },
  )
})

describe('formatJsonForReading', () => {
  const read = (value: unknown) => formatJsonForReading(parseJson(JSON.stringify(value))!).split('\n')

  it('shows text with line breaks as lines', () => {
    expect(read({ query: '{\n  cart\r\n}', id: 1 })).toEqual([
      '{',
      '  "query": "{',
      '      cart',
      '    }",',
      '  "id": 1',
      '}',
    ])
  })

  it('leaves everything else as formatJson has it', () => {
    const value = { path: 'C:\\new\\\\name', tab: 'a\tb', list: [[], {}, 'x'] }
    expect(read(value).join('\n')).toBe(JSON.stringify(value, null, 2))
  })
})

describe('sortKeys', () => {
  it('sorts the keys of objects at any depth, but not lists', () => {
    const sorted = sortKeys(parseJson('{"b":[{"z":1,"y":2},0],"a":1.10,"b":3}')!)
    expect(formatJson(sorted, 0)).toBe('{"a":1.10,"b":[{"y":2,"z":1},0],"b":3}')
  })
})

describe('pathToLine', () => {
  const lines = JSON.stringify({ a: 1, 'b c': [{ x: 1 }, [2, 3], { y: { z: [4] } }] }, null, 2).split('\n')
  const pathTo = (text: string) =>
    pathToLine(
      lines,
      lines.findIndex((line) => line.includes(text)),
    )

  it('leads to the object or list that a line is in', () => {
    expect(pathTo('"a"')).toEqual([])
    expect(pathTo('"x"')).toEqual(['b c', 0])
    expect(pathTo('3')).toEqual(['b c', 1, 1])
    expect(pathTo('"y"')).toEqual(['b c', 2])
    expect(pathTo('4')).toEqual(['b c', 2, 'y', 'z', 0])
  })
})
