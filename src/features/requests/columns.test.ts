import { describe, expect, it } from 'vitest'
import { DEFAULT_COLUMNS, type ColumnId, type ColumnWidths } from '@/store/ui-slice'
import { COLUMNS, gridTemplate, keepWidths, layoutColumns, widthLimits } from './columns'

const column = (id: ColumnId) => COLUMNS.find((c) => c.id === id)!
const ids = (room: number, chosen = DEFAULT_COLUMNS, dragged: ColumnWidths = {}) =>
  layoutColumns(chosen, dragged, room).columns.map((c) => c.id)

/** What the checkbox, the number and all columns take together. */
function total(room: number, dragged: ColumnWidths = {}): number {
  const { columns, widths } = layoutColumns(DEFAULT_COLUMNS, dragged, room)
  return columns.reduce((sum, { id }) => sum + widths[id], 84)
}

describe('layoutColumns', () => {
  it('shows the chosen columns while they fit, or before the width is known', () => {
    const chosen = ['method', 'url', 'status', 'type', 'size', 'time', 'waterfall']
    expect(ids(1200)).toEqual(chosen)
    expect(ids(0)).toEqual(chosen)
  })

  it('drops the least important ones first', () => {
    expect(ids(700)).toEqual(['method', 'url', 'status', 'type', 'size', 'time'])
    expect(ids(510)).toEqual(['method', 'url', 'status', 'time'])
    expect(ids(432)).toEqual(['url', 'status', 'time'])
  })

  it('keeps those that somebody asked for longer', () => {
    expect(ids(620, { ...DEFAULT_COLUMNS, error: true, cache: true })).toEqual([
      'url',
      'status',
      'error',
      'cache',
      'time',
    ])
  })

  it('squeezes the name on a phone, and leaves out the time on a tiny one', () => {
    expect(ids(390)).toEqual(['url', 'status', 'time'])
    expect(ids(360)).toEqual(['url', 'status'])
  })

  it('gives the name what the others leave, and always shows it', () => {
    expect(layoutColumns(DEFAULT_COLUMNS, { waterfall: 300 }, 1200).widths.url).toBe(1200 - 84 - 660)
    expect(ids(1200, { ...DEFAULT_COLUMNS, url: false })).toContain('url')
    for (const room of [500, 700, 800, 1000, 1600]) expect(total(room)).toBe(room)
  })

  it('narrows columns that were made wider before it drops any', () => {
    const dragged = { type: 260, size: 180 }
    expect(layoutColumns(DEFAULT_COLUMNS, dragged, 1600).widths).toMatchObject(dragged)

    const { columns, widths } = layoutColumns(DEFAULT_COLUMNS, dragged, 900)
    expect(columns).toHaveLength(7)
    expect(widths.type).toBeGreaterThanOrEqual(60)
    expect(widths.type).toBeLessThan(260)
    expect(widths.size).toBeGreaterThanOrEqual(80)
    expect(widths.size).toBeLessThan(180)
    // Those that nobody touched give way first, and the name keeps its 200.
    expect(widths.waterfall).toBe(140)
    expect(widths.url).toBeGreaterThanOrEqual(200)
    expect(widths.url).toBeLessThan(204)
    expect(total(900, dragged)).toBe(900)
  })

  it('fits more when columns were made narrower', () => {
    expect(ids(770)).not.toContain('waterfall')
    expect(ids(770, DEFAULT_COLUMNS, { method: 50 })).toContain('waterfall')
  })

  it('hands out the same list for the same columns, whatever their widths', () => {
    const { columns } = layoutColumns(DEFAULT_COLUMNS, {}, 1200)
    expect(layoutColumns(DEFAULT_COLUMNS, { type: 90 }, 1400).columns).toBe(columns)
  })
})

describe('column widths', () => {
  it('go from the minimum to what the name can spare', () => {
    const layout = layoutColumns(DEFAULT_COLUMNS, { waterfall: 140 }, 1000)
    expect(layout.widths.url).toBe(416)
    expect(widthLimits(layout, column('type'))).toEqual([44, 60 + 296])
    const tight = layoutColumns(DEFAULT_COLUMNS, {}, 400)
    expect(widthLimits(tight, column('time'))).toEqual([52, 76 + 48])
  })

  it('become a grid in which only the name is flexible', () => {
    const layout = layoutColumns(DEFAULT_COLUMNS, {}, 510)
    expect(gridTemplate(layout)).toBe('36px 48px 72px minmax(0,1fr) 72px 76px')
    expect(gridTemplate(layout, { status: 90, time: 'max-content' })).toBe(
      '36px 48px 72px minmax(0,1fr) 90px max-content',
    )
  })

  it('stay as they are shown when one of them is dragged, in a crowded table as well', () => {
    const chosen = Object.fromEntries(COLUMNS.map(({ id }) => [id, true])) as Record<ColumnId, boolean>
    for (const room of [1100, 1300, 1500, 2000]) {
      const before = layoutColumns(chosen, {}, room)
      const [min, max] = widthLimits(before, column('cache'))
      for (const width of [min, before.widths.cache - 9, max]) {
        const after = layoutColumns(chosen, keepWidths(before, {}, { cache: width }), room)
        const url = before.widths.url + before.widths.cache - width
        expect(after.widths).toEqual({ ...before.widths, cache: width, url })
      }
    }
  })

  it('leave the name its usual width in a narrower table, unless it was made narrower', () => {
    const before = layoutColumns(DEFAULT_COLUMNS, {}, 1200)
    const narrower = (type: number) => {
      const kept = keepWidths(before, {}, { type })
      return layoutColumns(DEFAULT_COLUMNS, kept, 900).widths.url
    }
    expect(before.widths.url).toBeGreaterThan(400)
    expect(narrower(90)).toBeGreaterThanOrEqual(200)
    expect(narrower(60 + before.widths.url - 130)).toBeLessThan(134)
  })

  it('are shared out when they are too much together', () => {
    const before = layoutColumns(DEFAULT_COLUMNS, {}, 900)
    const kept = keepWidths(before, {}, { type: 300, size: 300, time: 300 })
    const { columns, widths } = layoutColumns(DEFAULT_COLUMNS, kept, 900)
    expect(columns).toHaveLength(7)
    expect(widths.url).toBeGreaterThanOrEqual(200)
  })

  it('are kept for columns that have no room now', () => {
    const layout = layoutColumns(DEFAULT_COLUMNS, { waterfall: 400 }, 500)
    expect(keepWidths(layout, { waterfall: 400 }, { time: 70 })).toMatchObject({ waterfall: 400, time: 70 })
  })
})
