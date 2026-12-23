import { Color } from '@/lib/code/scan'

export const syntaxClass = {
  plain: undefined,
  key: 'text-syntax-key',
  string: 'text-syntax-string',
  number: 'text-syntax-number',
  literal: 'text-syntax-literal',
  tag: 'text-syntax-tag',
  attr: 'text-syntax-attr',
  comment: 'text-syntax-comment italic',
  punct: 'text-subtle-foreground',
} satisfies Record<keyof typeof Color, string | undefined>

const CLASSES = Object.entries(Color).reduce<Array<string | undefined>>((classes, [name, color]) => {
  classes[color] = syntaxClass[name as keyof typeof Color]
  return classes
}, [])

export const colorClass = (color: number) => CLASSES[color]
