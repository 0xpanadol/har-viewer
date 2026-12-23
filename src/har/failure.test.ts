import { describe, expect, it } from 'vitest'
import { explainFailure, failureReason, shortReason } from './failure'
import { harEntry } from './test-utils'

describe('failureReason', () => {
  const failed = (fields: object) => {
    const entry = harEntry({ status: 0 })
    return { ...entry, response: { ...entry.response, ...fields } }
  }

  it('reads what browsers and tools write', () => {
    expect(failureReason(failed({ _error: 'net::ERR_FAILED' }))).toBe('net::ERR_FAILED')
    expect(failureReason(failed({ _failureText: 'NS_BINDING_ABORTED' }))).toBe('NS_BINDING_ABORTED')
    expect(failureReason(failed({ _error: '', _failureText: undefined }))).toBe('')
    expect(failureReason(harEntry())).toBe('')
  })

  it('leaves out what every error in Chrome starts with', () => {
    expect(shortReason('net::ERR_ABORTED')).toBe('ERR_ABORTED')
    expect(shortReason('Could not connect to the server.')).toBe('Could not connect to the server.')
  })
})

describe('explainFailure', () => {
  it.each([
    ['net::ERR_ABORTED', /canceled/],
    ['net::ERR_CONNECTION_ABORTED', /connection to the server failed/],
    ['net::ERR_BLOCKED_BY_CLIENT', /extension/],
    ['net::ERR_BLOCKED_BY_ADMINISTRATOR', /policy/],
    ['net::ERR_NAME_NOT_RESOLVED', /No address/],
    ['net::ERR_DNS_TIMED_OUT', /No address/],
    ['net::ERR_CONNECTION_TIMED_OUT', /too long/],
    ['net::ERR_CERT_DATE_INVALID', /expired/],
    ['net::ERR_CERT_WEAK_KEY', /accept the certificate/],
    ['net::ERR_SSL_PROTOCOL_ERROR', /secure connection/],
    ['net::ERR_PROXY_CONNECTION_FAILED', /proxy/],
    ['net::ERR_TOO_MANY_REDIRECTS', /circles/],
    ['net::ERR_UNSAFE_REDIRECT', /isn’t allowed/],
    ['net::ERR_HTTP2_PROTOCOL_ERROR', /protocol/],
    ['net::ERR_FAILED', /CORS/],
    ['NS_ERROR_UNKNOWN_HOST', /No address/],
    ['SEC_ERROR_UNKNOWN_ISSUER', /self-signed/],
  ])('explains %s', (reason, explanation) => {
    expect(explainFailure(reason)).toMatch(explanation)
  })

  it('has nothing to add to a sentence, or to what it doesn’t know', () => {
    expect(explainFailure('The certificate for this server is invalid.')).toBeNull()
    expect(explainFailure('net::ERR_SOMETHING_NEW')).toBeNull()
    expect(explainFailure('')).toBeNull()
  })
})
