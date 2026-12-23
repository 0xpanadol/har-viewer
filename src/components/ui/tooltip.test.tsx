import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DropdownMenu, DropdownMenuTrigger } from './dropdown-menu'
import { Tabs, TabsList, TabsTrigger, Toggle } from './tabs'
import { Tooltip, TooltipProvider } from './tooltip'

const render = (children: ReactNode) => renderToStaticMarkup(<TooltipProvider>{children}</TooltipProvider>)
const states = (html: string) => [...html.matchAll(/data-state="([^"]*)"/g)].map((match) => match[1])

describe('Tooltip', () => {
  it('leaves the active tab marked as active', () => {
    const html = render(
      <Tabs value="b">
        <TabsList>
          {['a', 'b'].map((value) => (
            <Tooltip key={value} content="Hint">
              <TabsTrigger value={value}>{value}</TabsTrigger>
            </Tooltip>
          ))}
        </TabsList>
      </Tabs>,
    )
    expect(states(html)).toEqual(['inactive', 'active'])
  })

  it('leaves a pressed toggle marked as on', () => {
    const html = render(
      <Tooltip content="Hint">
        <Toggle pressed>Regex</Toggle>
      </Tooltip>,
    )
    expect(states(html)).toEqual(['on'])
  })

  it('leaves an open menu button marked as open', () => {
    const html = render(
      <DropdownMenu open>
        <Tooltip content="Hint">
          <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
        </Tooltip>
      </DropdownMenu>,
    )
    expect(states(html)).toEqual(['open'])
  })
})
