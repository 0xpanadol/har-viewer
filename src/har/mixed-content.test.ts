import { describe, expect, it } from 'vitest'
import { mixedContent } from './mixed-content'
import { entry } from './test-utils'

type Request = Parameters<typeof entry>[1]
const document = (url: string, more: Request = {}): Request => ({ url, mime: 'text/html', ...more })
const script = (url: string, more: Request = {}): Request => ({ url, mime: 'text/javascript', ...more })

/** The addresses of what is found, for requests in this order. */
const found = (...requests: Request[]) =>
  mixedContent(requests.map((request, i) => entry(i, { start: i, ...request }))).map((e) => e.url)

const PAGE = 'https://x.com/'
const INSECURE = 'http://cdn.com/a.js'

describe('mixedContent', () => {
  it('finds plain HTTP requests of a page that was opened over HTTPS', () => {
    expect(found(document(PAGE), script(INSECURE), script('https://cdn.com/b.js'))).toEqual([INSECURE])
    expect(found(document(PAGE), { url: 'ws://x.com/live' })).toEqual(['ws://x.com/live'])
  })

  it('leaves out the redirect to HTTPS that a page starts with', () => {
    const redirect = document('http://x.com/', { status: 301, redirectURL: PAGE })
    expect(found(redirect, document(PAGE), script(INSECURE))).toEqual([INSECURE])
  })

  it.each(['localhost:3000', 'app.localhost', '127.0.0.1', '127.1.2.3:80', '[::1]:8080'])(
    'takes %s for secure, as browsers do',
    (host) => expect(found(document(PAGE), script(`http://${host}/a.js`))).toEqual([]),
  )

  it('doesn’t take similar names for the same computer', () => {
    const url = 'http://localhost.evil.com/a.js'
    expect(found(document(PAGE), script(url))).toEqual([url])
  })

  it('leaves out what the browser upgraded by itself', () => {
    const responseHeaders = [{ name: 'Non-Authoritative-Reason', value: 'HSTS' }]
    expect(found(document(PAGE), script(INSECURE, { status: 307, responseHeaders }))).toEqual([])
  })

  it('finds nothing on pages that weren’t secure to begin with', () => {
    expect(found(document('http://x.com/'), script(INSECURE), script('https://cdn.com/b.js'))).toEqual([])
  })

  it('looks at every page by itself', () => {
    expect(
      found(
        document(PAGE, { page: 'a' }),
        document('http://frame.com/', { page: 'a' }),
        document('http://y.com/', { page: 'b' }),
        script(INSECURE, { page: 'b' }),
        script('http://x.com/late.js', { page: 'a' }),
      ),
    ).toEqual(['http://frame.com/', 'http://x.com/late.js'])
  })

  it('stops at the next page when requests don’t say which one they belong to', () => {
    expect(
      found(document(PAGE), script(INSECURE), document('http://y.com/'), script('http://y.com/y.js')),
    ).toEqual([INSECURE])
  })

  it('goes by what requested something when the capture lacks the document', () => {
    expect(found(script(INSECURE, { initiator: PAGE }))).toEqual([INSECURE])
    expect(found(script(INSECURE, { initiator: 'http://x.com/' }))).toEqual([])
    expect(found(script(INSECURE), script('https://cdn.com/b.js'))).toEqual([])
  })
})
