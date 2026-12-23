import { describe, expect, it } from 'vitest'
import { formatJson, parseJson, survivesJsonParse } from './json'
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
