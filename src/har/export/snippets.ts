import { findHeader, isNamed } from '../headers'
import { survivesJsonParse } from '../json'
import { sentRequest, type SentRequest } from '../sent-request'
import type { HarEntry, HarNameValue } from '../types'

/** Control characters that a terminal or an editor would change. Line feeds aren't among them. */
const CONTROL = /[^\P{Cc}\n\u0080-\u009f]/u
const ESCAPES: Record<string, string> = { '\n': 'n', '\r': 'r', '\t': 't' }

/** One argument for bash and zsh, and for any other shell if it has no control characters. */
export function shellQuote(text: string): string {
  if (!CONTROL.test(text)) return `'${text.replaceAll("'", `'\\''`)}'`
  const escaped = text.replace(/[\\'!\p{Cc}]/gu, (c) => {
    if (c === '\\' || c === "'") return `\\${c}`
    if (c >= '\u0080') return c
    // Bash would look for "!" in the commands from before.
    return `\\${ESCAPES[c] ?? c.charCodeAt(0).toString(8).padStart(3, '0')}`
  })
  return `$'${escaped}'`
}

/** Typographic quotes end a text in PowerShell just like straight ones. */
export function powerShellQuote(text: string): string {
  if (!CONTROL.test(text)) return `'${text.replace(/['‘’‚‛]/g, '$&$&')}'`
  const escaped = text.replace(/[`$"“”„\p{Cc}]/gu, (c) => {
    if (!/\p{Cc}/u.test(c)) return `\`${c}`
    return ESCAPES[c] ? `\`${ESCAPES[c]}` : `$([char]${c.charCodeAt(0)})`
  })
  return `"${escaped}"`
}

interface RequestParts extends SentRequest {
  /** Whether the server was told that it can compress the response. */
  compressed: boolean
}

function partsOf({ request }: HarEntry): RequestParts {
  const sent = sentRequest(request)
  const isEncoding = isNamed('accept-encoding')
  return {
    ...sent,
    // Whatever sends the request asks for what it can read, and most can't read all that browsers can.
    headers: sent.headers.filter((h) => !isEncoding(h)),
    compressed: sent.headers.some(isEncoding),
  }
}

/** Each name once, whatever its case, for what can't have two. */
function headerObject(headers: readonly HarNameValue[]): Record<string, string> {
  const names = new Map<string, string>()
  const values: Record<string, string> = {}
  for (const { name, value } of headers) {
    const known = names.get(name.toLowerCase())
    if (known === undefined) {
      names.set(name.toLowerCase(), name)
      values[name] = value
    } else values[known] += `, ${value}`
  }
  return values
}

/**
 * The body as a value to write out as code, or undefined when it has to be sent as text: it isn't
 * JSON, or it holds something a JavaScript or Python value would change, like a 20-digit id.
 */
const jsonBody = (body: string): unknown => (survivesJsonParse(body) ? JSON.parse(body) : undefined)

const indentJson = (value: unknown, pad: string) => JSON.stringify(value, null, 2).replace(/\n/g, `\n${pad}`)

/** These commands send this type with a body that has none, unless it is taken out. */
const hasNoType = ({ headers, body }: RequestParts) =>
  Boolean(body) && findHeader(headers, 'content-type') === undefined

export function toCurl(raw: HarEntry): string {
  const p = partsOf(raw)
  const lines = [`curl ${shellQuote(p.url)}`]
  // With -X HEAD it would wait for a body that never comes.
  if (p.method === 'HEAD' && !p.body) lines.push('--head')
  else if (p.method !== 'GET' || p.body) lines.push(`-X ${p.method}`)
  // These stand for several addresses otherwise.
  if (/[[\]{}]/.test(p.url)) lines.push('--globoff')
  // Cookies, too: curl leaves out the ones given with -b when they are longer than 4 KB.
  for (const { name, value } of p.headers) {
    lines.push(`-H ${shellQuote(value ? `${name}: ${value}` : `${name};`)}`)
  }
  if (hasNoType(p)) lines.push(`-H 'Content-Type:'`)
  if (p.body) lines.push(`--data-raw ${shellQuote(p.body)}`)
  if (p.compressed) lines.push('--compressed')
  return lines.join(' \\\n  ')
}

export function toFetch(raw: HarEntry): string {
  const p = partsOf(raw)
  const options: string[] = []
  if (p.method !== 'GET') options.push(`  method: ${JSON.stringify(p.method)}`)
  const headers = headerObject(p.headers)
  if (Object.keys(headers).length) options.push(`  headers: ${indentJson(headers, '  ')}`)
  if (p.body) options.push(`  body: ${JSON.stringify(p.body)}`)
  const init = options.length ? `, {\n${options.join(',\n')}\n}` : ''
  return `await fetch(${JSON.stringify(p.url)}${init})`
}

export function toAxios(raw: HarEntry): string {
  const p = partsOf(raw)
  const config = [`  url: ${JSON.stringify(p.url)}`, `  method: ${JSON.stringify(p.method.toLowerCase())}`]
  const headers = headerObject(p.headers)
  if (Object.keys(headers).length) config.push(`  headers: ${indentJson(headers, '  ')}`)
  if (p.body) {
    const json = jsonBody(p.body)
    config.push(`  data: ${json === undefined ? JSON.stringify(p.body) : indentJson(json, '  ')}`)
  }
  return `await axios({\n${config.join(',\n')}\n})`
}

/** Serializes JSON-compatible data as a Python literal (True/False/None, repr-style strings). */
export function toPythonLiteral(value: unknown, pad = ''): string {
  if (value === null || value === undefined) return 'None'
  if (value === true) return 'True'
  if (value === false) return 'False'
  if (typeof value === 'number') return String(value)
  if (typeof value === 'string') return JSON.stringify(value)
  const inner = `${pad}    `
  if (Array.isArray(value)) {
    if (!value.length) return '[]'
    return `[\n${value.map((v) => inner + toPythonLiteral(v, inner)).join(',\n')},\n${pad}]`
  }
  const entries = Object.entries(value as Record<string, unknown>)
  if (!entries.length) return '{}'
  return `{\n${entries.map(([k, v]) => `${inner}${JSON.stringify(k)}: ${toPythonLiteral(v, inner)}`).join(',\n')},\n${pad}}`
}

export function toPython(raw: HarEntry): string {
  const p = partsOf(raw)
  const args = [`    ${JSON.stringify(p.method)}`, `    ${JSON.stringify(p.url)}`]
  const headers = headerObject(p.headers)
  if (Object.keys(headers).length) args.push(`    headers=${toPythonLiteral(headers, '    ')}`)
  if (p.body) {
    const json = jsonBody(p.body)
    // Encoded explicitly: older urllib3 versions send text as Latin-1 and fail on other characters.
    const encode = /\P{ASCII}/u.test(p.body) ? '.encode()' : ''
    args.push(
      json === undefined
        ? `    data=${JSON.stringify(p.body)}${encode}`
        : `    json=${toPythonLiteral(json, '    ')}`,
    )
  }
  return `import requests\n\nresponse = requests.request(\n${args.join(',\n')},\n)\nprint(response.status_code)\nprint(response.text)`
}

export function toWget(raw: HarEntry): string {
  const p = partsOf(raw)
  const lines = [`wget ${shellQuote(p.url)}`]
  if (p.method !== 'GET' || p.body) lines.push(`--method=${p.method}`)
  for (const [name, value] of Object.entries(headerObject(p.headers))) {
    lines.push(`--header=${shellQuote(`${name}: ${value}`)}`)
  }
  if (p.body) lines.push(`--body-data=${shellQuote(p.body)}`)
  lines.push('-O -')
  return lines.join(' \\\n  ')
}

/** What PowerShell's cookie container takes. It refuses a comma, which JSON in a cookie has. */
const CONTAINED_COOKIE = /^([^\s=;,$][^\s=;,]*)=([^;,]*)$/

/**
 * Windows PowerShell leaves out a Cookie header without a word, so cookies go in a session. When they
 * can't, the header still works in PowerShell 7.
 */
function cookieSession(header: string): string[] {
  const cookies = header.split(/;\s*/).filter(Boolean)
  const pairs = cookies.map((cookie) => CONTAINED_COOKIE.exec(cookie))
  if (!pairs.length || pairs.includes(null)) return []
  const longest = Math.max(...cookies.map((cookie) => cookie.length))
  return [
    '$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession',
    // It would forget the first ones otherwise, and refuse longer ones.
    ...(pairs.length > 20 ? [`$session.Cookies.PerDomainCapacity = ${pairs.length}`] : []),
    ...(longest > 4096 ? [`$session.Cookies.MaxCookieSize = ${longest}`] : []),
    ...pairs.map((pair) => {
      const cookie = `${powerShellQuote(pair![1]!)}, ${powerShellQuote(pair![2]!)}`
      return `$session.Cookies.Add($uri, (New-Object System.Net.Cookie ${cookie}))`
    }),
    '',
  ]
}

const POWERSHELL_METHOD = /^(?:GET|HEAD|POST|PUT|DELETE|TRACE|OPTIONS|MERGE|PATCH)$/i

export function toPowerShell(raw: HarEntry): string {
  const { method, url, headers, body } = partsOf(raw)
  const isCookie = isNamed('cookie')
  const session = cookieSession(headers.find(isCookie)?.value ?? '')
  const rest = Object.entries(headerObject(headers.filter((h) => !session.length || !isCookie(h))))
  const text = powerShellQuote(body)
  const args = [
    // Windows PowerShell would start Internet Explorer to read the response.
    '-UseBasicParsing',
    '-Uri $uri',
    // Only PowerShell 7 can send others.
    `${POWERSHELL_METHOD.test(method) ? '-Method' : '-CustomMethod'} ${method}`,
    ...(session.length ? ['-WebSession $session'] : []),
    ...(rest.length ? ['-Headers $headers'] : []),
    // Text is sent as Latin-1.
    ...(body
      ? [`-Body ${/\P{ASCII}/u.test(body) ? `([System.Text.Encoding]::UTF8.GetBytes(${text}))` : text}`]
      : []),
  ]
  return [
    `$uri = ${powerShellQuote(url)}`,
    '',
    ...session,
    ...(rest.length
      ? [
          '$headers = @{',
          ...rest.map(([name, value]) => `    ${powerShellQuote(name)} = ${powerShellQuote(value)}`),
          '}',
          '',
        ]
      : []),
    ['$response = Invoke-WebRequest', ...args].join(' `\n  '),
    '',
    '$response.StatusCode',
    '$response.Content',
  ].join('\n')
}

export function toHttpie(raw: HarEntry): string {
  const p = partsOf(raw)
  const lines = [`http ${p.method} ${shellQuote(p.url)}`]
  for (const { name, value } of p.headers) lines.push(shellQuote(value ? `${name}:${value}` : `${name};`))
  if (hasNoType(p)) lines.push(`'Content-Type:'`)
  if (p.body) lines.push(`--raw=${shellQuote(p.body)}`)
  return lines.join(' \\\n  ')
}

export const SNIPPET_FORMATS = [
  { id: 'curl', label: 'cURL', build: toCurl },
  { id: 'fetch', label: 'fetch', build: toFetch },
  { id: 'axios', label: 'axios', build: toAxios },
  { id: 'python', label: 'Python requests', build: toPython },
  { id: 'httpie', label: 'HTTPie', build: toHttpie },
  { id: 'wget', label: 'wget', build: toWget },
  { id: 'powershell', label: 'PowerShell', build: toPowerShell },
] as const

export type SnippetFormat = (typeof SNIPPET_FORMATS)[number]
