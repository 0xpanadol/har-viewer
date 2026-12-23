import type { LucideIcon } from 'lucide-react'
import { shortenStart } from '@/lib/format'
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from './context-menu'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from './dropdown-menu'

export type MenuNode =
  | {
      kind: 'item'
      id: string
      label: string
      /** What exactly the item applies to, shown beside the label. */
      detail?: string
      icon?: LucideIcon
      shortcut?: string
      danger?: boolean
      disabled?: boolean
      onSelect: () => void
    }
  | { kind: 'submenu'; id: string; label: string; icon?: LucideIcon; items: MenuNode[] }
  | { kind: 'separator'; id: string }

function ItemDetail({ text }: { text: string }) {
  return (
    <span title={text} className="ml-auto max-w-56 truncate pl-4 text-xs text-muted-foreground">
      {shortenStart(text, 36)}
    </span>
  )
}

/** The items of a context menu. */
export function ContextMenuNodes({ nodes }: { nodes: MenuNode[] }) {
  return nodes.map((node) => {
    if (node.kind === 'separator') return <ContextMenuSeparator key={node.id} />
    if (node.kind === 'submenu') {
      return (
        <ContextMenuSub key={node.id}>
          <ContextMenuSubTrigger>
            {node.icon && <node.icon />}
            {node.label}
          </ContextMenuSubTrigger>
          <ContextMenuSubContent>
            <ContextMenuNodes nodes={node.items} />
          </ContextMenuSubContent>
        </ContextMenuSub>
      )
    }
    return (
      <ContextMenuItem
        key={node.id}
        variant={node.danger ? 'danger' : 'default'}
        disabled={node.disabled}
        onSelect={node.onSelect}
      >
        {node.icon && <node.icon />}
        {node.label}
        {node.detail && <ItemDetail text={node.detail} />}
        {node.shortcut && <ContextMenuShortcut>{node.shortcut}</ContextMenuShortcut>}
      </ContextMenuItem>
    )
  })
}

/** The same items in a dropdown menu. */
export function DropdownMenuNodes({ nodes }: { nodes: MenuNode[] }) {
  return nodes.map((node) => {
    if (node.kind === 'separator') return <DropdownMenuSeparator key={node.id} />
    if (node.kind === 'submenu') {
      return (
        <DropdownMenuSub key={node.id}>
          <DropdownMenuSubTrigger>
            {node.icon && <node.icon />}
            {node.label}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuNodes nodes={node.items} />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )
    }
    return (
      <DropdownMenuItem
        key={node.id}
        variant={node.danger ? 'danger' : 'default'}
        disabled={node.disabled}
        onSelect={node.onSelect}
      >
        {node.icon && <node.icon />}
        {node.label}
        {node.detail && <ItemDetail text={node.detail} />}
        {node.shortcut && <DropdownMenuShortcut>{node.shortcut}</DropdownMenuShortcut>}
      </DropdownMenuItem>
    )
  })
}
