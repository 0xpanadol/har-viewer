import { describe, expect, it } from 'vitest'
import { formatStyle } from './style'

function format(style: string): string {
  const formatted = formatStyle(style)
  expect(formatted.replace(/\s+/g, '')).toBe(style.replace(/\s+/g, ''))
  expect(formatStyle(formatted)).toBe(formatted)
  return formatted
}

describe('formatStyle', () => {
  it('puts each selector and declaration on its own line', () => {
    expect(format('a,b>c:hover::before{color:red;margin:0 1px}.d{}')).toBe(`a,
b > c:hover::before {
  color: red;
  margin: 0 1px
}
.d {}`)
  })

  it('knows nested rules and conditions', () => {
    expect(format('@charset "utf-8";@media (min-width:1px) and (max-width:9px){a{b:c!important}}'))
      .toBe(`@charset "utf-8";
@media (min-width: 1px) and (max-width: 9px) {
  a {
    b: c !important
  }
}`)
    expect(format('.a{&:hover{b:c}.d &{e:f}}')).toBe(`.a {
  &:hover {
    b: c
  }
  .d & {
    e: f
  }
}`)
  })

  it('splits long lists of values', () => {
    const style =
      'a{transition:opacity .15s ease-in-out,transform .3s cubic-bezier(.4,0,.2,1),box-shadow .3s ease}'
    expect(format(style)).toBe(`a {
  transition:
    opacity .15s ease-in-out,
    transform .3s cubic-bezier(.4, 0, .2, 1),
    box-shadow .3s ease
}`)
  })

  it('leaves spaces alone that mean something', () => {
    expect(format('a :hover{width:calc(1px + 2px);--b: ;--c:{x:y}}')).toBe(`a :hover {
  width: calc(1px + 2px);
  --b: ;
  --c: {x:y}
}`)
    expect(format('a{background:url(data:image/png;base64,A//==)no-repeat;content:"a;  }"}')).toBe(`a {
  background: url(data:image/png;base64,A//==) no-repeat;
  content: "a;  }"
}`)
  })

  it('keeps comments with what they are about', () => {
    expect(format('a{b:c}/* two */.d{} /* three */\n/* four */e{f:g /* five */}')).toBe(`a {
  b: c
}
/* two */
.d {} /* three */
/* four */
e {
  f: g /* five */
}`)
  })

  it('takes what is cut off or has too many brackets', () => {
    expect(format('a{b:c')).toBe('a {\n  b: c')
    for (const text of ['}}a{b:c}', 'a{b:"c', '/* a', '@media', 'a{b:url(', ''])
      expect(formatStyle(text).replace(/\s+/g, ''), text).toBe(text.replace(/\s+/g, ''))
  })
})
