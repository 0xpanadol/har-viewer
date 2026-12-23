import { formatSpan, formatTimestamp } from '@/lib/format'
import { base64ToText } from './decode'
import { formatJson, parseJson, type JsonObject } from './json'

/** Reads JSON Web Tokens: https://www.rfc-editor.org/rfc/rfc7519 */

/** In milliseconds. What a token doesn't say is left out. */
export interface TokenTimes {
  signedIn?: number
  issued?: number
  starts?: number
  expires?: number
}

export interface Token {
  /** What it is called where it was found, such as the name of its cookie. Empty if nothing says. */
  name: string
  text: string
  /** Both as formatted JSON. The claims are null when they can't be read. */
  header: string
  claims: string | null
  algorithm: string
  isEncrypted: boolean
  isSigned: boolean
  /** Who it is for, in the way that tells people most. */
  subject: string
  times: TokenTimes
}

/** Texts can have any number of tokens, such as one in the address of every picture. */
export const MOST_TOKENS = 200

/**
 * Three parts, or five when it is encrypted. The first is the base64 of a JSON object, so it starts
 * like `{"`, `{ ` or a line break after `{` do. What comes before may be URL-encoded.
 */
const TOKEN = /(?:(?<![\w-])|(?<=%[\dA-Fa-f]{2}))e[wy][\w-]{8,}\.[\w-]*\.[\w-]*(?:\.[\w-]+\.[\w-]+)?/g
const NAME_LENGTH = 80
const NAME = /([\w.-]+)(?:\\?["'])?\s*[:=]\s*(?:\\?["'])?(?:(?:bearer|jwt|token)\s+)?$/i

const SUBJECTS = ['email', 'preferred_username', 'username', 'cognito:username', 'name', 'sub', 'client_id']

/** Later than this in seconds is in the far future, so it has to be milliseconds. */
const MOST_SECONDS = 1e11
const LAST_DATE = 8.64e15

function readObject(part: string): JsonObject | null {
  const node = parseJson(base64ToText(part) ?? '')
  return node?.type === 'object' ? node : null
}

/** Text without its quotes, and numbers as they are written, because some are too long for JavaScript. */
function read(object: JsonObject | null, name: string): string {
  const value = object?.members.findLast((member) => member.key === name)?.value
  if (value?.type === 'string') return JSON.parse(value.source) as string
  return value?.type === 'number' ? value.source : ''
}

function readTime(claims: JsonObject | null, name: string): number | undefined {
  const text = read(claims, name)
  const time = Number(text) * (Number(text) > MOST_SECONDS ? 1 : 1000)
  return text && Math.abs(time) <= LAST_DATE ? time : undefined
}

/** What a token is called according to the text in front of it. */
function nameBefore(text: string, at: number): string {
  const before = text
    .slice(Math.max(0, at - NAME_LENGTH), at)
    .replace(/%([2-7][\da-f])/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
  return NAME.exec(before)?.[1] ?? ''
}

function readToken(found: string, name: string): Token | null {
  const parts = found.split('.')
  const header = readObject(parts[0]!)
  const algorithm = read(header, 'alg')
  if (!header || !algorithm) return null

  const isEncrypted = read(header, 'enc') !== ''
  const claims = isEncrypted ? null : readObject(parts[1]!)
  return {
    name,
    text: isEncrypted ? found : parts.slice(0, 3).join('.'),
    header: formatJson(header),
    claims: claims && formatJson(claims),
    algorithm,
    isEncrypted,
    isSigned: algorithm.toLowerCase() !== 'none' && parts[2] !== '',
    subject: SUBJECTS.map((subject) => read(claims, subject)).find(Boolean) ?? '',
    times: {
      signedIn: readTime(claims, 'auth_time'),
      issued: readTime(claims, 'iat'),
      starts: readTime(claims, 'nbf'),
      expires: readTime(claims, 'exp'),
    },
  }
}

/** The different tokens in a text, such as a header, a cookie or a body. */
export function findTokens(text: string): Token[] {
  const tokens = new Map<string, Token>()
  for (const { 0: found, index } of text.matchAll(TOKEN)) {
    if (tokens.has(found)) continue
    const token = readToken(found, nameBefore(text, index))
    if (token) tokens.set(found, token)
    if (tokens.size === MOST_TOKENS) break
  }
  return [...tokens.values()]
}

/** Whether a token had expired or was sent too early, going by what it says. Zero is an unknown time. */
export function tokenState({ times }: Token, sentAt: number): 'expired' | 'early' | 'valid' {
  const { starts = -Infinity, expires = Infinity } = times
  if (sentAt && sentAt >= expires) return 'expired'
  return sentAt && sentAt < starts ? 'early' : 'valid'
}

/** "12 minutes before it was sent" */
export function timeFromSending(time: number, sentAt: number): string {
  const span = Math.abs(time - sentAt)
  if (span < 1000) return 'as it was sent'
  return `${formatSpan(span)} ${time < sentAt ? 'before' : 'after'} it was sent`
}

/** Until when a token is valid, in a few words. */
export function validityText(token: Token, sentAt: number): string {
  const { isEncrypted, claims, times } = token
  if (isEncrypted) return 'encrypted'
  if (!claims) return 'has no claims'
  const state = tokenState(token, sentAt)
  if (state === 'early') return `not valid until ${timeFromSending(times.starts!, sentAt)}`
  if (times.expires === undefined) return 'never expires'
  if (!sentAt) return `expires ${formatTimestamp(times.expires)}`
  return `${state === 'expired' ? 'expired' : 'expires'} ${timeFromSending(times.expires, sentAt)}`
}
