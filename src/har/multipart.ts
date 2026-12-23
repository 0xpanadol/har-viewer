import type { HarParam } from './types'

/** The kind of body that forms with files are sent as: parts with a line between them that is in none. */
export const isMultipart = (mimeType: string) => /^\s*multipart\//i.test(mimeType)

/** What the parts of a form are separated by, or undefined when it doesn't have any. */
export function formBoundary(mimeType: string): string | undefined {
  const match = /^\s*multipart\/.*?;\s*boundary=(?:"([^"]+)"|([^\s;]+))/i.exec(mimeType)
  return match?.[1] ?? match?.[2]
}

/** The same, going by the text itself. */
export const boundaryIn = (text: string): string | undefined =>
  /^--([^\r\n]+?)[ \t]*\r?\ncontent-/i.exec(text)?.[1]

const BLANK_LINE = /\r?\n\r?\n/

const parameterIn = (head: string, name: string): string | undefined =>
  new RegExp(`\\b${name}="([^"]*)"`, 'i').exec(head)?.[1]

/** The parts of a body, with files as text. */
export function readParts(text: string, boundary: string): HarParam[] {
  return text
    .split(`--${boundary}`)
    .slice(1)
    .filter((part) => !part.startsWith('--'))
    .map((part) => {
      const gap = BLANK_LINE.exec(part)
      const head = part.slice(0, gap?.index)
      return {
        name: parameterIn(head, 'name') ?? '',
        value: gap ? part.slice(gap.index + gap[0].length).replace(/\r?\n$/, '') : '',
        fileName: parameterIn(head, 'filename'),
        contentType: /^content-type:\s*(.+?)\s*$/im.exec(head)?.[1],
      }
    })
}

/** How browsers write a name between quotes. */
const quoted = (name: string) =>
  `"${name.replace(/["\r\n]/g, (c) => (c === '"' ? '%22' : c === '\r' ? '%0D' : '%0A'))}"`

/** The body that a browser sends for the fields of a form. */
export function writeParts(params: readonly HarParam[], boundary: string): string {
  const parts = params.map(({ name, value, fileName, contentType }) => {
    const file = fileName === undefined ? '' : `; filename=${quoted(fileName)}`
    const type = contentType ? `\r\nContent-Type: ${contentType}` : ''
    return `--${boundary}\r\nContent-Disposition: form-data; name=${quoted(name)}${file}${type}\r\n\r\n${value}\r\n`
  })
  return `${parts.join('')}--${boundary}--\r\n`
}
