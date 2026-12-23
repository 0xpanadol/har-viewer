import { ChevronsDownUp, ChevronsUpDown, ListTree } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { buildInitiatorTree, initiatorRows } from '@/har/initiators'
import { formatNumber } from '@/lib/format'
import { useAppStore } from '@/store'
import { InitiatorTree } from './initiator-tree'

export function InitiatorsView() {
  const entries = useAppStore((s) => s.entries)
  const tree = buildInitiatorTree(entries)
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set())
  const rows = initiatorRows(tree, collapsed)
  const linked = entries.length - tree.length

  const collapseAll = () => {
    const parents = initiatorRows(tree, new Set()).filter(({ node }) => node.children.length > 0)
    setCollapsed(new Set(parents.map(({ node }) => node.entry.id)))
  }
  const onToggle = (id: number) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })

  if (!linked) {
    return (
      <EmptyState
        icon={<ListTree />}
        title="No initiator data"
        titleAs="h1"
        description="This capture has no _initiator fields or Referer headers linking requests together. Chrome captures include them."
        className="h-full"
      />
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-[13px] font-semibold">Initiator chain</h1>
          <p className="truncate text-xs text-muted-foreground">
            {formatNumber(linked)} of {formatNumber(entries.length)} requests were triggered by another
            request in this capture
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setCollapsed(new Set())}>
          <ChevronsUpDown /> Expand all
        </Button>
        <Button variant="ghost" size="sm" onClick={collapseAll}>
          <ChevronsDownUp /> Collapse all
        </Button>
      </div>
      <InitiatorTree rows={rows} collapsed={collapsed} onToggle={onToggle} />
    </div>
  )
}
