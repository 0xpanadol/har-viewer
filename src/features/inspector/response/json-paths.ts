import type { JsonNode } from '@/har/json'

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/

/** JSONPath-style child path: `$.data[0]["content-type"]`. */
export const childPath = (parent: string, key: string | number) =>
  typeof key === 'number'
    ? `${parent}[${key}]`
    : IDENTIFIER.test(key)
      ? `${parent}.${key}`
      : `${parent}[${JSON.stringify(key)}]`

/** Every object/array path — used by "collapse all". */
export function containerPaths(node: JsonNode, path = '$', out: string[] = []): string[] {
  if (node.type === 'array') {
    out.push(path)
    node.items.forEach((item, i) => containerPaths(item, childPath(path, i), out))
  } else if (node.type === 'object') {
    out.push(path)
    for (const { key, value } of node.members) containerPaths(value, childPath(path, key), out)
  }
  return out
}
