import { describe, expect, it } from 'vitest'
import { bytesToBase64 } from './decode'
import { findTokens, MOST_TOKENS, timeFromSending, tokenState, validityText } from './jwt'

const SENT = Date.parse('2026-03-03T12:00:00Z')
const seconds = (minutesLater: number) => SENT / 1000 + minutesLater * 60

const part = (json: string) =>
  bytesToBase64(new TextEncoder().encode(json)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')

const jwt = (claims: unknown, header: object = { alg: 'RS256', typ: 'JWT' }, signature = 'c2ln') =>
  `${part(JSON.stringify(header))}.${typeof claims === 'string' ? claims : part(JSON.stringify(claims))}.${signature}`

const TOKEN = jwt({ sub: 'user_1' })
const find = (text: string) => findTokens(text)[0]!
const names = (text: string) => findTokens(text).map(({ name }) => name)

describe('findTokens', () => {
  it('reads the header and the claims', () => {
    expect(find(`Bearer ${jwt({ sub: 'user_1', roles: ['admin'] })}`)).toMatchObject({
      name: '',
      text: jwt({ sub: 'user_1', roles: ['admin'] }),
      header: '{\n  "alg": "RS256",\n  "typ": "JWT"\n}',
      claims: '{\n  "sub": "user_1",\n  "roles": [\n    "admin"\n  ]\n}',
      algorithm: 'RS256',
      isSigned: true,
      isEncrypted: false,
      subject: 'user_1',
    })
  })

  it('keeps long numbers and letters of any alphabet', () => {
    const token = find(jwt(part('{"sub":12345678901234567890,"name":"Zoë 日本"}')))
    expect(token.claims).toContain('12345678901234567890')
    expect(token.claims).toContain('Zoë 日本')
    expect(find(jwt(part('{"sub":12345678901234567890}'))).subject).toBe('12345678901234567890')
  })

  it('reads JSON that starts with a space or a line break', () => {
    expect(find(`${part('{ "alg": "HS256" }')}.${part('{}')}.c2ln`).algorithm).toBe('HS256')
    expect(find(`${part('{\r\n "alg": "HS256" }')}.${part('{\n}')}.c2ln`).algorithm).toBe('HS256')
  })

  it.each([
    [`session=${TOKEN}; theme=dark`, 'session'],
    [`https://x.com/cb#state=1&id_token=${TOKEN}&x=1`, 'id_token'],
    [`{"access_token":"${TOKEN}"}`, 'access_token'],
    [`{\n  "access_token": "${TOKEN}"\n}`, 'access_token'],
    [JSON.stringify(JSON.stringify({ refresh: TOKEN })), 'refresh'],
    [encodeURIComponent(JSON.stringify({ a: 1, access_token: TOKEN })), 'access_token'],
    [`Authorization: Bearer ${TOKEN}`, 'Authorization'],
    [`Bearer%20${TOKEN}`, ''],
    [`s:${TOKEN}.c2lnbmVkIGJ5IGV4cHJlc3M`, 's'],
    [`["${TOKEN}"]`, ''],
  ])('finds the token in %s', (text, name) => {
    expect(findTokens(text)).toMatchObject([{ name, text: TOKEN }])
  })

  it('finds each token once', () => {
    const other = jwt({ sub: 'user_2' })
    expect(names(`a=${TOKEN}; b=${other}; c=${TOKEN}`)).toEqual(['a', 'b'])
  })

  it('stops after a great many', () => {
    const text = Array.from({ length: MOST_TOKENS + 5 }, (_, i) => jwt({ sub: `user_${i}` })).join(' ')
    expect(findTokens(text)).toHaveLength(MOST_TOKENS)
  })

  it.each([
    'eyebrow.example.com',
    'eyJhbGciOiJ.broken.token',
    `${part('{"typ":"JWT"}')}.${part('{}')}.c2ln`,
    `${part('["alg"]')}.${part('{}')}.c2ln`,
    `x${TOKEN}`,
    'keyboard.eyJ.x',
    '',
  ])('finds none in %j', (text) => {
    expect(findTokens(text)).toEqual([])
  })

  it('says that a token is encrypted instead of showing nonsense', () => {
    for (const [algorithm, key] of [
      ['RSA-OAEP', 'a2V5'],
      ['dir', ''],
    ]) {
      const header = part(JSON.stringify({ alg: algorithm, enc: 'A256GCM' }))
      const text = `${header}.${key}.aXZpdml2.Y2lwaGVydGV4dA.dGFn`
      const token = find(text)
      expect(token).toMatchObject({ text, algorithm, isEncrypted: true, claims: null })
      expect(validityText(token, SENT)).toBe('encrypted')
    }
  })

  it('tells when a token isn’t signed or has no claims', () => {
    expect(find(jwt({}, { alg: 'none' }, '')).isSigned).toBe(false)
    expect(validityText(find(jwt('')), SENT)).toBe('has no claims')
    expect(validityText(find(jwt(part('just text'))), SENT)).toBe('has no claims')
  })

  it('names who it is for in the way that says most', () => {
    expect(find(jwt({ sub: 'auth0|1', email: 'ada@example.com' })).subject).toBe('ada@example.com')
    expect(find(jwt({ sub: '', client_id: 'cli' })).subject).toBe('cli')
    expect(find(jwt({ iss: 'x' })).subject).toBe('')
  })

  it('reads times, also when they are in milliseconds', () => {
    const times = { iat: seconds(-5), nbf: SENT, exp: seconds(10.5), auth_time: 'yesterday' }
    expect(find(jwt(times)).times).toEqual({ issued: SENT - 300_000, starts: SENT, expires: SENT + 630_000 })
    expect(find(jwt({ exp: 1e300 })).times.expires).toBeUndefined()
  })
})

describe('tokenState', () => {
  const at = (claims: object, sentAt = SENT) => {
    const token = find(jwt(claims))
    return [tokenState(token, sentAt), validityText(token, sentAt)]
  }

  it('goes by when the token was sent', () => {
    expect(at({ exp: seconds(48) })).toEqual(['valid', 'expires 48 minutes after it was sent'])
    expect(at({ exp: seconds(-12) })).toEqual(['expired', 'expired 12 minutes before it was sent'])
    expect(at({ exp: seconds(0) })).toEqual(['expired', 'expired as it was sent'])
    expect(at({ nbf: seconds(3) })).toEqual(['early', 'not valid until 3 minutes after it was sent'])
    expect(at({ nbf: seconds(-3) })).toEqual(['valid', 'never expires'])
  })

  it('only says when it expires if nobody knows when it was sent', () => {
    const [state, text] = at({ exp: seconds(-12), nbf: seconds(-20) }, 0)
    expect(state).toBe('valid')
    expect(text).toMatch(/^expires .*2026/)
  })

  it('has no more detail than people need', () => {
    expect(timeFromSending(SENT + 90 * 60_000, SENT)).toBe('90 minutes after it was sent')
    expect(timeFromSending(SENT - 30 * 86_400_000, SENT)).toBe('30 days before it was sent')
  })
})
