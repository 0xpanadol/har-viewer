import { Columns3Cog } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { DropdownMenuNodes, type MenuNode } from '@/components/ui/menu-nodes'
import { Tooltip } from '@/components/ui/tooltip'
import { useAppStore } from '@/store'
import { buildColumnsMenu } from './column-menu'
import type { ColumnLayout } from './columns'

function ColumnsMenuItems({ layout }: { layout: ColumnLayout }) {
  const state = useAppStore()
  const nodes: MenuNode[] = [
    ...buildColumnsMenu(state, layout),
    { kind: 'separator', id: 'more' },
    {
      kind: 'checkbox',
      id: 'previews',
      label: 'URL preview on hover',
      checked: state.urlPreviews,
      onChange: state.setUrlPreviews,
    },
  ]
  return <DropdownMenuNodes nodes={nodes} />
}

export function ColumnsMenu({ layout }: { layout: ColumnLayout }) {
  return (
    <DropdownMenu>
      <Tooltip content="Columns">
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Columns">
            <Columns3Cog />
          </Button>
        </DropdownMenuTrigger>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-60">
        <ColumnsMenuItems layout={layout} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
