import { describe, expect, it } from 'vitest'
import { DEFAULT_COLUMNS, type ColumnId } from '@/store/ui-slice'
import { fitColumns } from './columns'

describe('fitColumns', () => {
  const visible = (width: number, preferred = DEFAULT_COLUMNS) =>
    Object.entries(fitColumns(preferred, width))
      .filter(([, shown]) => shown)
      .map(([id]) => id as ColumnId)

  it('keeps the chosen columns while they fit, or before the width is known', () => {
    expect(fitColumns(DEFAULT_COLUMNS, 1200)).toBe(DEFAULT_COLUMNS)
    expect(fitColumns(DEFAULT_COLUMNS, 0)).toBe(DEFAULT_COLUMNS)
  })

  it('drops the least important ones first', () => {
    expect(visible(700)).toEqual(['method', 'url', 'status', 'type', 'size', 'time'])
    expect(visible(510)).toEqual(['method', 'url', 'status', 'time'])
    expect(visible(432)).toEqual(['url', 'status', 'time'])
  })

  it('squeezes the name on a phone, and leaves out the time on a tiny one', () => {
    expect(visible(390)).toEqual(['url', 'status', 'time'])
    expect(visible(360)).toEqual(['url', 'status'])
  })
})
