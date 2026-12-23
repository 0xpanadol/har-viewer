import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { hasChanged, type FieldDiff, type FieldGroup } from '@/har/compare'
import { cn } from '@/lib/cn'
import { diffWords, type TextRange } from '@/lib/diff'
import { formatNumber, pluralize } from '@/lib/format'
import { CodeLine } from './code-line'

interface ValueProps {
  value: string | undefined
  marks: readonly TextRange[] | undefined
  tone: 'danger' | 'success' | null
}

function Value({ value, marks, tone }: ValueProps) {
  return (
    <td
      className={cn(
        'px-3 py-1.5 wrap-anywhere whitespace-pre-wrap',
        value === undefined && 'text-subtle-foreground italic',
        value !== undefined && tone === 'danger' && 'bg-danger/8',
        value !== undefined && tone === 'success' && 'bg-success/8',
      )}
    >
      {value === undefined ? (
        'absent'
      ) : (
        <CodeLine
          text={value}
          language="text"
          marks={marks}
          markClassName={tone === 'danger' ? 'rounded-xs bg-danger/28' : 'rounded-xs bg-success/28'}
        />
      )}
    </td>
  )
}

function FieldRow({ field }: { field: FieldDiff }) {
  const { name, before, after } = field
  const changed = hasChanged(field)
  const words = changed && before !== undefined && after !== undefined ? diffWords(before, after) : null
  return (
    <tr className="border-b border-border/60 align-top last:border-0">
      <th
        scope="row"
        className={cn(
          'py-1.5 pr-3 pl-5 text-left font-normal wrap-anywhere',
          changed ? 'text-foreground' : 'text-muted-foreground',
        )}
      >
        {name}
      </th>
      <Value value={before} marks={words?.a} tone={changed ? 'danger' : null} />
      <Value value={after} marks={words?.b} tone={changed ? 'success' : null} />
    </tr>
  )
}

function Group({ group: { title, fields }, showAll }: { group: FieldGroup; showAll: boolean }) {
  const changed = fields.filter(hasChanged)
  const shown = showAll ? fields : changed
  return (
    <section aria-label={title} className="border-b last:border-b-0">
      <h3 className="flex h-9 items-center gap-2 px-5 text-xs font-semibold">
        {title}
        <span className="font-normal text-muted-foreground tabular">
          {changed.length
            ? `${formatNumber(changed.length)} of ${formatNumber(fields.length)} differ`
            : `${formatNumber(fields.length)}, all the same`}
        </span>
      </h3>
      {shown.length > 0 && (
        <table className="mb-2 w-full table-fixed border-t border-border/60 font-mono text-xs">
          <thead className="sr-only">
            <tr>
              <th>Name</th>
              <th>A</th>
              <th>B</th>
            </tr>
          </thead>
          <colgroup>
            <col className="w-1/4 md:w-56" />
            <col />
            <col />
          </colgroup>
          <tbody>
            {shown.map((field) => (
              <FieldRow key={field.name} field={field} />
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

export function OverviewDiff({ groups }: { groups: readonly FieldGroup[] }) {
  const [showAll, setShowAll] = useState(false)
  const same = groups.flatMap((group) => group.fields).filter((field) => !hasChanged(field)).length
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {groups.map((group) => (
        <Group key={group.title} group={group} showAll={showAll} />
      ))}
      {same > 0 && (
        <div className="px-3 py-2">
          <Button variant="ghost" size="sm" onClick={() => setShowAll(!showAll)}>
            {showAll ? 'Show only what differs' : `Show ${pluralize(same, 'unchanged field')} too`}
          </Button>
        </div>
      )}
    </div>
  )
}
