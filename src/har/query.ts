/** A header, query parameter or form field while a request is being edited. */
export interface Field {
  name: string
  value: string
  /** Fields can be left out without losing what they say. */
  enabled: boolean
  /** How a query or form wrote it, so that what nobody changed is sent exactly as it was. */
  source?: string
}

function decode(text: string): string {
  const spaced = text.replaceAll('+', ' ')
  try {
    return decodeURIComponent(spaced)
  } catch {
    return spaced
  }
}

/** An address or a URL-encoded form as people would write it. For reading only: it can't be sent. */
export const decodeParts = (text: string) => (/[%+]/.test(text) ? text.replace(/[^/?#&=]+/g, decode) : text)

/** The fields of a query string or a URL-encoded form. */
export function parseQuery(text: string): Field[] {
  return text
    .split('&')
    .filter(Boolean)
    .map((source) => {
      const [name = '', ...value] = source.split('=')
      return { name: decode(name), value: decode(value.join('=')), enabled: true, source }
    })
}

/** A space becomes %20, which means the same in a query and in a form. A plus sign doesn't always. */
const encode = ({ name, value }: Field) =>
  new URLSearchParams([[name, value]]).toString().replaceAll('+', '%20')

export const isBlank = (field: Field) => !field.name && !field.value

export function formatQuery(fields: readonly Field[]): string {
  return fields
    .filter((field) => field.enabled && !isBlank(field))
    .map((field) => field.source ?? encode(field))
    .join('&')
}

/**
 * The fields of a text that may have been edited since they were last known. The ones left out
 * aren't in the text, so they come from `known` and stay where they were among the others.
 */
export function fieldsOf(text: string, known: readonly Field[]): readonly Field[] {
  if (formatQuery(known) === text) return known
  const sent = parseQuery(text)
  let next = 0
  const fields = known.flatMap((field) => (field.enabled ? sent.slice(next, ++next) : [field]))
  return [...fields, ...sent.slice(next)]
}

const URL_PARTS = /^([^?#]*)(?:\?([^#]*))?(.*)$/s

export const queryOf = (url: string) => URL_PARTS.exec(url)?.[2] ?? ''

/** Works on text that isn't a complete address, too: it may still be being typed. */
export function withQuery(url: string, query: string): string {
  const [, address = '', , fragment = ''] = URL_PARTS.exec(url) ?? []
  return address + (query && `?${query}`) + fragment
}

/** Reads pasted lines such as "Accept: text/html" or "page=2", as copied from dev tools or a script. */
export function parseLines(text: string): Field[] {
  return text.split(/\r\n|\r|\n/).flatMap((line) => {
    const [, name, value = ''] = /^\s*([^\s:=][^:=]*?)\s*(?:[:=]\s*(.*?)\s*)?$/.exec(line) ?? []
    return name ? [{ name, value, enabled: true }] : []
  })
}
