import type { Hint } from '@/har/decode'
import { findTokens, type Token } from '@/har/jwt'
import { matchesQuery, MIN_QUERY, useFindQuery } from './find-query'

export interface Decoded<T> {
  item: T
  hint: Hint | null
  tokens: readonly Token[]
}

/**
 * Names and values with what is hidden in the values. While the user looks for something, only those
 * that have it, like the filter for headers in browser dev tools.
 */
export function useDecoded<T extends { name: string; value: string }>(
  items: readonly T[],
  { hint, tokens }: { hint?: (value: string) => Hint | null; tokens: boolean },
): Array<Decoded<T>> {
  const query = useFindQuery()
  const rows = items.map((item) => ({
    item,
    hint: hint?.(item.value) ?? null,
    tokens: tokens ? findTokens(item.value) : [],
  }))
  if (query.length < MIN_QUERY) return rows
  return rows.filter(({ item, hint, tokens }) =>
    [item.name, item.value, hint?.text, ...tokens.flatMap(({ header, claims }) => [header, claims])].some(
      (text) => text && matchesQuery(text, query),
    ),
  )
}
