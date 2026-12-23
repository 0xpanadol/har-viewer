import { ContextMenuContent } from '@/components/ui/context-menu'
import { DropdownMenuContent } from '@/components/ui/dropdown-menu'
import { ContextMenuNodes, DropdownMenuNodes } from '@/components/ui/menu-nodes'
import type { PageHeading } from '@/har/pages'
import { useAppStore } from '@/store'
import { buildPageMenu } from './page-menu'

export function PageContextMenuContent({ heading }: { heading: PageHeading }) {
  const state = useAppStore()
  return (
    <ContextMenuContent className="w-56">
      <ContextMenuNodes nodes={buildPageMenu(heading, state)} />
    </ContextMenuContent>
  )
}

export function PageDropdownMenuContent({ heading }: { heading: PageHeading }) {
  const state = useAppStore()
  return (
    <DropdownMenuContent align="end" className="w-56">
      <DropdownMenuNodes nodes={buildPageMenu(heading, state)} />
    </DropdownMenuContent>
  )
}
