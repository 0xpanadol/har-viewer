import { expect, it } from 'vitest'
import { hexDump } from './hex'

it('puts bytes in rows', () => {
  const bytes = new TextEncoder().encode('%PDF-1.7\né!')
  expect(hexDump(bytes, 8)).toEqual({
    offsets: '000000\n000008',
    bytes: '25 50 44 46 2d 31 2e 37\n0a c3 a9 21',
    characters: '%PDF-1.7\n···!',
  })
  expect(hexDump(new Uint8Array(), 8)).toEqual({ offsets: '', bytes: '', characters: '' })
})
