/** Bytes the way that hex editors show them: in rows, with their positions and as characters. */
export interface HexDump {
  offsets: string
  bytes: string
  characters: string
}

const hex = (value: number, digits: number) => value.toString(16).padStart(digits, '0')
const isPrintable = (byte: number) => byte >= 0x20 && byte < 0x7f

export function hexDump(bytes: Uint8Array, columns: number): HexDump {
  const rows = Array.from({ length: Math.ceil(bytes.length / columns) }, (_, i) =>
    Array.from(bytes.subarray(i * columns, (i + 1) * columns)),
  )
  return {
    offsets: rows.map((_, i) => hex(i * columns, 6)).join('\n'),
    bytes: rows.map((row) => row.map((byte) => hex(byte, 2)).join(' ')).join('\n'),
    characters: rows
      .map((row) => row.map((byte) => (isPrintable(byte) ? String.fromCharCode(byte) : '·')).join(''))
      .join('\n'),
  }
}
