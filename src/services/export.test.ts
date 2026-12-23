import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { harEntry } from '@/har/test-utils'
import type { HarFile } from '@/har/types'
import { downloadJson, downloadText } from '@/lib/download'
import { useAppStore } from '@/store'
import { selectVisibleEntries } from '@/store/selectors'
import { exportEntries, exportTarget, type ExportFormat } from './export'

vi.mock(import('@/lib/download'), async (original) => ({
  ...(await original()),
  downloadJson: vi.fn(),
  downloadText: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const store = useAppStore.getState

function exported(format: ExportFormat) {
  const { entries, label } = exportTarget()
  exportEntries(format, entries, label)
}
const exportedEntries = () => (vi.mocked(downloadJson).mock.lastCall![0] as HarFile).log.entries
const exportedText = () => vi.mocked(downloadText).mock.lastCall![0]
const description = () => vi.mocked(toast.success).mock.lastCall![1]?.description

describe('notes and pins in exports', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    store().openCapture({
      log: {
        entries: [
          harEntry(),
          harEntry({ extra: { comment: 'came with it', _pinned: true } }),
          harEntry({ extra: { comment: 'gone' } }),
        ],
      },
      fileName: 'shop.har',
    })
    store().setExportAnnotations(true)
    store().setNote(0, 'slow since Monday')
    store().removeNote(2)
  })

  it.each(['har', 'har-sanitized'] as const)('are in a %s file as they are now', (format) => {
    exported(format)
    const [noted, pinned, plain] = exportedEntries()
    expect(noted).toMatchObject({ comment: 'slow since Monday' })
    expect(pinned).toMatchObject({ comment: 'came with it', _pinned: true })
    expect(plain).not.toHaveProperty('comment')
    expect(description()).toBe('With 2 notes and 1 pin.')
  })

  it('are read again by whoever opens the file', () => {
    exported('har')
    store().openCapture({
      log: JSON.parse(JSON.stringify({ entries: exportedEntries() })),
      fileName: 'theirs.har',
    })
    expect(store()).toMatchObject({
      notes: { 0: { text: 'slow since Monday' }, 1: { text: 'came with it' } },
      pinnedIds: [1],
    })
  })

  it('stay out when they are not wanted, also those that the file came with', () => {
    store().setExportAnnotations(false)
    exported('har')
    for (const raw of exportedEntries()) {
      expect(raw).not.toHaveProperty('comment')
      expect(raw).not.toHaveProperty('_pinned')
    }
    expect(description()).toBeUndefined()
    exported('csv')
    expect(exportedText()).not.toContain('Note')
  })

  it('are only mentioned for formats that have a place for them', () => {
    exported('postman')
    expect(description()).toBe('With 2 notes.')
    exported('cookies-json')
    expect(description()).toBeUndefined()
    store().setChecked([2], true)
    exported('har')
    expect(description()).toBeUndefined()
  })

  it('make a CSV file say that it is UTF-8 when it has to', () => {
    exported('csv')
    expect(exportedText()).toMatch(/^#/)
    store().setNote(0, 'zu früh')
    exported('csv')
    expect(exportedText()).toMatch(/^\uFEFF#/)
  })

  it('do not change the order of the requests in a HAR file, nor does sorting', () => {
    const starts = () => exportedEntries().map((raw) => Date.parse(raw.startedDateTime) % 1000)
    store().openCapture({ log: { entries: [1, 2, 3].map((start) => harEntry({ start })) }, fileName: 'a' })
    store().togglePinned(1)
    store().setSort({ column: 'start', direction: 'desc' })
    expect(selectVisibleEntries(store()).map((e) => e.id)).toEqual([1, 2, 0])
    exported('har')
    expect(starts()).toEqual([1, 2, 3])
    store().setSort({ column: null, direction: 'asc' })
  })

  it('narrow down what is shown, and with it what is exported', () => {
    store().setMarks(['note'])
    expect(selectVisibleEntries(store()).map((e) => e.id)).toEqual([1, 0])
    store().removeNote(0)
    expect(exportTarget().entries.map((e) => e.id)).toEqual([1])
  })
})
