/** A round distance between ticks (1/2/5 × 10ⁿ) that puts no more than about `target` on this length. */
export function tickStep(length: number, target: number): number {
  const rough = length / target
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  return ([1, 2, 5].find((m) => m * magnitude >= rough) ?? 10) * magnitude
}

/** Where ticks go between two points, both included. */
export function ticksBetween(from: number, to: number, step: number): number[] {
  // Points that are on a tick can miss it by a rounding error.
  const first = Math.ceil(from / step - 1e-6)
  const last = Math.floor(to / step + 1e-6)
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => (first + i) * step)
}

/** How many ticks have room for their labels on an axis of this many pixels. */
export const tickCountFor = (width: number) => (width ? Math.min(8, Math.max(2, Math.floor(width / 72))) : 8)
