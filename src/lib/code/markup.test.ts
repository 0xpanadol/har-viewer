import { describe, expect, it } from 'vitest'
import { formatMarkup } from './markup'
import type { Dialect } from './markup-reader'

function format(markup: string, dialect: Dialect): string {
  const formatted = formatMarkup(markup, dialect)
  expect(formatted.replace(/\s+/g, '')).toBe(markup.replace(/\s+/g, ''))
  expect(formatMarkup(formatted, dialect)).toBe(formatted)
  return formatted
}
const formatHtml = (html: string) => format(html, 'html')
const formatXml = (xml: string) => format(xml, 'xml')

describe('formatMarkup for HTML', () => {
  it('puts blocks on their own lines and leaves text as it is', () => {
    expect(
      formatHtml(
        '<!doctype html><html lang=en><head><meta charset=utf-8><title>T</title></head><body><div class="a b"><p>Some <b>bold</b> text.</p><ul><li>One<li>Two</ul></div></body></html>',
      ),
    ).toBe(`<!doctype html>
<html lang=en>
  <head>
    <meta charset=utf-8>
    <title>T</title>
  </head>
  <body>
    <div class="a b">
      <p>Some <b>bold</b> text.</p>
      <ul>
        <li>One
        <li>Two
      </ul>
    </div>
  </body>
</html>`)
  })

  it('adds no space between words and tags that had none', () => {
    const html = `<p>${'word<i>part</i>'.repeat(12)}</p>`
    expect(formatHtml(html)).not.toMatch(/word\s|<i>\s|part\s/)
  })

  it('formats scripts, styles and data in it', () => {
    expect(
      formatHtml(
        '<head><style>a{b:c}</style><script>if(a){b()}</script><script type="application/ld+json">{"a":1}</script><script type="text/x-template"><b>  x</b></script></head>',
      ),
    ).toBe(`<head>
  <style>
    a {
      b: c
    }
  </style>
  <script>
    if (a) {
      b()
    }
  </script>
  <script type="application/ld+json">
    {
      "a": 1
    }
  </script>
  <script type="text/x-template"><b>  x</b></script>
</head>`)
  })

  it('keeps the spaces of preformatted text', () => {
    expect(formatHtml('<div><pre>  a\n b</pre><textarea>\n  c </textarea></div>')).toContain(
      '<pre>  a\n b</pre>',
    )
    expect(formatHtml('<div><textarea>\n  c </textarea></div>')).toContain('<textarea>\n  c </textarea>')
  })

  it('takes what is cut off or closed wrongly', () => {
    for (const text of [
      '<div',
      '<a href="',
      '<div></p></div></div>',
      '<script>if(',
      '<!-- a',
      'a < b',
      '<',
      '',
    ])
      expect(formatMarkup(text, 'html').replace(/\s+/g, ''), text).toBe(text.replace(/\s+/g, ''))
  })
})

describe('formatMarkup for XML', () => {
  it('spreads elements out, except for those with text in them', () => {
    expect(
      formatXml(
        '<?xml version="1.0"?><a><b c="d"/><e>text</e><f>mixed <g/> text</f><h><![CDATA[ <x> ]]></h><!-- n --></a>',
      ),
    ).toBe(`<?xml version="1.0"?>
<a>
  <b c="d" />
  <e>text</e>
  <f>mixed <g/> text</f>
  <h><![CDATA[ <x> ]]></h>
  <!-- n -->
</a>`)
  })

  it('puts the attributes of a long tag on lines of their own', () => {
    const [a, b] = ['x'.repeat(40), 'y'.repeat(40)]
    expect(formatXml(`<a one="${a}" two="${b}"><b/></a>`)).toBe(`<a
  one="${a}"
  two="${b}"
>
  <b />
</a>`)
  })
})
