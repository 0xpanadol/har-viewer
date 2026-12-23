import type { EntrySeries, HistogramSeries } from '@/har/metrics'
import type { StatusGroup } from '@/har/types'

/** Status dot fills. Always paired with the printed code, never color alone. */
export const STATUS_DOT: Record<StatusGroup, string> = {
  pending: 'bg-subtle-foreground/60',
  '1xx': 'bg-success',
  '2xx': 'bg-success',
  '3xx': 'bg-info',
  '4xx': 'bg-warning',
  '5xx': 'bg-danger',
  failed: 'bg-danger',
}

export const STATUS_TEXT: Record<StatusGroup, string> = {
  pending: 'text-muted-foreground',
  '1xx': 'text-foreground',
  '2xx': 'text-foreground',
  '3xx': 'text-foreground',
  '4xx': 'text-warning',
  '5xx': 'text-danger',
  failed: 'text-danger',
}

/** The same hues for larger areas. A color means the same in every chart and list. */
export const SERIES_FILL: Record<EntrySeries, string> = {
  ok: 'bg-chart-success',
  redirect: 'bg-chart-series',
  clientError: 'bg-chart-warning',
  serverError: 'bg-chart-critical',
  pending: STATUS_DOT.pending,
}

interface Series<K> {
  key: K
  label: string
  swatch: string
}

/** Status classes grouped for charts, bottom-to-top in stacks. Always paired with these labels. */
export const STATUS_SERIES: ReadonlyArray<Series<HistogramSeries>> = [
  { key: 'ok', label: '1xx–2xx', swatch: SERIES_FILL.ok },
  { key: 'redirect', label: '3xx', swatch: SERIES_FILL.redirect },
  { key: 'clientError', label: '4xx', swatch: SERIES_FILL.clientError },
  { key: 'serverError', label: '5xx / failed', swatch: SERIES_FILL.serverError },
]

/** With the requests that wait for a response, for charts that show those, too. */
export const ENTRY_SERIES: ReadonlyArray<Series<EntrySeries>> = [
  { key: 'pending', label: 'Pending', swatch: SERIES_FILL.pending },
  ...STATUS_SERIES,
]
