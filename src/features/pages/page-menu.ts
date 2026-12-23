import { ChevronsDownUp, ChevronsUpDown, Download, EyeOff, Funnel, Link, Trash } from 'lucide-react'
import type { MenuNode } from '@/components/ui/menu-nodes'
import type { PageHeading } from '@/har/pages'
import { copyText } from '@/lib/clipboard'
import { deleteEntries } from '@/services/entry-actions'
import { EXPORT_FORMATS, exportEntries } from '@/services/export'
import { useAppStore, type AppState } from '@/store'
import { selectPages } from '@/store/selectors'
import { hide, showOnly } from '../filters/filter-actions'

/** Everything you can do to a page in the request list. */
export function buildPageMenu({ page, entries }: PageHeading, state: AppState): MenuNode[] {
  const pages = selectPages(state)
  const store = useAppStore.getState
  const label = page.number ? `page-${page.number}` : 'no-page'

  return [
    {
      kind: 'item',
      id: 'only',
      label: page.number ? 'Show only this page' : 'Show only these',
      icon: Funnel,
      onSelect: () => showOnly('pages', page.id),
    },
    {
      kind: 'item',
      id: 'hide',
      label: page.number ? 'Hide this page' : 'Hide these',
      icon: EyeOff,
      onSelect: () => hide('pages', page.id),
    },
    { kind: 'separator', id: 'sep-fold' },
    {
      kind: 'item',
      id: 'collapse',
      label: 'Collapse all pages',
      icon: ChevronsDownUp,
      disabled: pages.every((other) => state.collapsedPages.includes(other.id)),
      onSelect: () => store().setCollapsedPages(pages.map((other) => other.id)),
    },
    {
      kind: 'item',
      id: 'expand',
      label: 'Expand all pages',
      icon: ChevronsUpDown,
      disabled: !state.collapsedPages.length,
      onSelect: () => store().setCollapsedPages([]),
    },
    { kind: 'separator', id: 'sep-page' },
    ...(page.url
      ? [
          {
            kind: 'item' as const,
            id: 'copy-url',
            label: 'Copy page URL',
            icon: Link,
            onSelect: () => copyText(page.url, 'Page URL copied'),
          },
        ]
      : []),
    {
      kind: 'submenu',
      id: 'export',
      label: 'Export its requests',
      icon: Download,
      items: EXPORT_FORMATS.map((format) => ({
        kind: 'item' as const,
        id: format.id,
        label: format.label,
        onSelect: () => exportEntries(format.id, entries, label),
      })),
    },
    {
      kind: 'item',
      id: 'delete',
      label: 'Delete its requests',
      icon: Trash,
      danger: true,
      onSelect: () => deleteEntries(entries.map((e) => e.id)),
    },
  ]
}
