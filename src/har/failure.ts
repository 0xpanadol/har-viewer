import type { HarEntry } from './types'

/**
 * Why a request failed, in the words of what recorded it: `_error` in Chrome, Edge, Safari and
 * mitmproxy, `_failureText` in Playwright. Empty when it didn't fail, or when the capture doesn't say.
 */
export const failureReason = ({ response }: HarEntry): string =>
  (response?._error || response?._failureText || '').trim()

/** "ERR_NAME_NOT_RESOLVED". What Chrome puts before every error adds nothing. */
export const shortReason = (reason: string): string => reason.replace(/^net::/, '')

/** The names that Chrome and Firefox have for what went wrong. The first match wins. */
const EXPLANATIONS: ReadonlyArray<[RegExp, string]> = [
  [
    /BLOCKED_BY_CLIENT/,
    'Something in the browser blocked it, most likely an extension such as an ad blocker.',
  ],
  [/BY_ADMINISTRATOR/, 'A policy of whoever manages the browser blocks it.'],
  [/BLOCKED_BY_CSP/, 'The Content-Security-Policy of the page doesn’t allow it.'],
  [/BLOCKED_BY_ORB/, 'The browser keeps this kind of response from pages of other origins.'],
  [
    /BLOCKED_BY_RESPONSE/,
    'A header of the response doesn’t let this page use it, such as Cross-Origin-Resource-Policy or X-Frame-Options.',
  ],
  [/LOCAL_NETWORK|IP_ADDRESS_SPACE/, 'The page isn’t allowed to reach the local network.'],
  [
    /ERR_ABORTED|BINDING_ABORTED/,
    'It was canceled, because the page was left, a script stopped it, or the browser didn’t need it any more.',
  ],
  [/PROXY|TUNNEL|SOCKS/, 'The proxy couldn’t be reached, or didn’t pass the request on.'],
  [
    /NAME_NOT_RESOLVED|NAME_RESOLUTION|UNKNOWN_HOST|_DNS_/,
    'No address was found for this host. Its name may be wrong, or DNS wasn’t available.',
  ],
  [/CONNECTION_REFUSED/, 'Nothing accepts connections at this address and port.'],
  [/CONNECTION_RESET|NET_RESET/, 'The server, or something on the way to it, broke off the connection.'],
  [/EMPTY_RESPONSE|CONNECTION_CLOSED/, 'The server closed the connection without an answer.'],
  [/TIMED_OUT|TIMEOUT/, 'It took too long.'],
  [/INTERNET_DISCONNECTED|ERROR_OFFLINE/, 'There was no network connection.'],
  [/NETWORK_CHANGED|NETWORK_IO_SUSPENDED/, 'The network changed, or the computer went to sleep.'],
  [/ADDRESS_(?:UNREACHABLE|INVALID)/, 'There is no way to reach this address.'],
  [/CONNECTION_(?:ABORTED|FAILED)/, 'The connection to the server failed.'],
  [
    /CERT_DATE_INVALID|EXPIRED_CERT/,
    'The certificate has expired or isn’t valid yet, or the clock is wrong.',
  ],
  [/CERT_COMMON_NAME|BAD_CERT_DOMAIN/, 'The certificate is for another host.'],
  [
    /CERT_AUTHORITY_INVALID|SELF_SIGNED|UNKNOWN_ISSUER/,
    'The browser doesn’t trust whoever issued the certificate, for example because it is self-signed.',
  ],
  [/CERT/, 'The browser doesn’t accept the certificate.'],
  [/_SSL_|_TLS|_ECH_/, 'No secure connection could be set up.'],
  [/CLEARTEXT_NOT_PERMITTED/, 'Plain HTTP isn’t allowed here.'],
  [
    /LENGTH_MISMATCH|INCOMPLETE_CHUNKED|HEADERS_TRUNCATED|PARTIAL_TRANSFER|NET_INTERRUPT/,
    'The response ended too early.',
  ],
  [/CONTENT_DECODING/, 'The body isn’t compressed the way its Content-Encoding header says.'],
  [/TOO_MANY_REDIRECTS|REDIRECT_LOOP/, 'It was redirected too many times, most likely in circles.'],
  [/REDIRECT/, 'It was redirected to an address that isn’t allowed.'],
  [/UNSAFE_PORT|PORT_ACCESS/, 'Browsers don’t connect to this port, because it belongs to another service.'],
  [/HTTP2_|QUIC_/, 'The browser and the server disagreed about the protocol.'],
  [
    /INSUFFICIENT_RESOURCES|OUT_OF_MEMORY/,
    'The browser ran out of resources, as with too many requests at once.',
  ],
  [/CACHE_MISS/, 'It was only to come from the cache, which didn’t have it.'],
  [/FILE_NOT_FOUND/, 'The file doesn’t exist.'],
  [
    /ERR_FAILED$/,
    'The browser doesn’t say more. Often it is CORS: the server has to allow the page to read the response.',
  ],
]

/** The reason and what it means, one below the other. */
export const failureDetail = (reason: string): string =>
  [shortReason(reason), explainFailure(reason)].filter(Boolean).join('\n')

/** What a reason means, or null when it speaks for itself. */
export function explainFailure(reason: string): string | null {
  if (!/^(?:net::|NS_|ERR_|\w+_ERROR_)/.test(reason)) return null
  return EXPLANATIONS.find(([name]) => name.test(reason))?.[1] ?? null
}
