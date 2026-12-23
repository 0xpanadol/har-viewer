import { describe, expect, it } from 'vitest'
import { sentBody, sentRequest } from './sent-request'
import { harEntry } from './test-utils'
import type { HarRequest } from './types'

const captured = (request: Partial<HarRequest>): HarRequest => ({ ...harEntry().request, ...request })
const type = (value: string) => [{ name: 'content-type', value }]
const text = '--x\r\nContent-Disposition: form-data; name="a"\r\n\r\n1\r\n--x--\r\n'

describe('sentBody', () => {
  it('goes by the header, and by the recorded type without one', () => {
    const postData = { mimeType: 'text/plain', text: '{}' }
    expect(sentBody(captured({ headers: type('application/json'), postData })).mimeType).toBe(
      'application/json',
    )
    expect(sentBody(captured({ postData }))).toEqual({ mimeType: 'text/plain', text: '{}' })
    expect(sentBody(undefined)).toEqual({ mimeType: '', text: '' })
  })

  it('finds what separates the parts of a form wherever the capture has it', () => {
    const complete = 'multipart/form-data; boundary=x'
    const sent = (header: string, mimeType: string) =>
      sentBody(captured({ headers: header ? type(header) : [], postData: { mimeType, text } })).mimeType
    expect(sent('', complete)).toBe(complete)
    expect(sent('multipart/form-data', complete)).toBe(complete)
    expect(sent(complete, 'multipart/form-data')).toBe(complete)
    expect(sent('', 'multipart/form-data')).toBe(complete)
    expect(sent('', '')).toBe(complete)
  })

  it('puts a form together from its fields', () => {
    const params = [
      { name: 'a', value: '1 & 2' },
      { name: 'b', value: '' },
    ]
    expect(sentBody(captured({ postData: { mimeType: '', params } }))).toEqual({
      mimeType: 'application/x-www-form-urlencoded',
      text: 'a=1%20%26%202&b=',
    })
    const parts = sentBody(captured({ postData: { mimeType: 'multipart/form-data', params } }))
    expect(parts.mimeType).toBe('multipart/form-data; boundary=----FormBoundary')
    expect(parts.text).toMatch(/^------FormBoundary\r\n[^]*\r\n------FormBoundary--\r\n$/)
  })

  it('makes nothing up when there is no body', () => {
    const postData = { mimeType: 'multipart/form-data', params: [] }
    expect(sentBody(captured({ postData }))).toEqual({ mimeType: 'multipart/form-data', text: '' })
  })
})

describe('sentRequest', () => {
  it('leaves out headers that follow from the rest', () => {
    const headers = ['Content-Length', 'transfer-encoding', 'Proxy-Connection', ':path', 'X-A'].map(
      (name) => ({
        name,
        value: '1',
      }),
    )
    expect(sentRequest(captured({ headers })).headers).toEqual([{ name: 'X-A', value: '1' }])
  })

  it('joins cookies that are split over headers, and reads them elsewhere when there is none', () => {
    const headers = ['a=1', 'b=2'].map((value) => ({ name: 'cookie', value }))
    const cookies = [{ name: 'c', value: '3' }]
    expect(sentRequest(captured({ headers, cookies })).headers).toEqual([
      { name: 'cookie', value: 'a=1; b=2' },
    ])
    expect(sentRequest(captured({ cookies })).headers).toEqual([{ name: 'Cookie', value: 'c=3' }])
  })

  it('completes a content type where it is', () => {
    const headers = [...type('multipart/form-data'), { name: 'X-A', value: '1' }]
    expect(sentRequest(captured({ headers, postData: { mimeType: '', text } })).headers).toEqual([
      { name: 'content-type', value: 'multipart/form-data; boundary=x' },
      { name: 'X-A', value: '1' },
    ])
  })
})
