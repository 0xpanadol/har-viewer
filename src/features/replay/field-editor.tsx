import { X } from 'lucide-react'
import { useId, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { GrowingInput } from '@/components/ui/input'
import { isBlank, parseLines, type Field } from '@/har/query'
import { cn } from '@/lib/cn'

const NEW_FIELD: Field = { name: '', value: '', enabled: true }

const cell =
  'block w-full min-w-0 rounded-sm bg-transparent px-1.5 py-1 font-mono text-xs leading-5 outline-none placeholder:font-sans placeholder:text-subtle-foreground hover:bg-muted/60 focus:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/40'

/** Enter leads through the fields instead of adding a line to one of them. */
function onEnter(e: KeyboardEvent<HTMLElement>, multiline: boolean) {
  if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return
  if (e.shiftKey && multiline) return
  e.preventDefault()
  const cells = [...e.currentTarget.closest('ul')!.querySelectorAll<HTMLElement>('[data-cell]')]
  cells[cells.indexOf(e.currentTarget) + 1]?.focus()
}

interface FieldEditorProps {
  /** What one field is called, such as "header". */
  label: string
  fields: readonly Field[]
  onChange: (fields: readonly Field[]) => void
  /** Whether values can have line breaks. */
  multiline?: boolean
  /** Whether fields can be added below the ones there are. */
  extensible?: boolean
  noteOn?: (field: Field) => ReactNode
  /** Names to choose from. */
  suggestions?: readonly string[]
}

/** Names and values to change, switch off, remove and add. A blank row at the end takes new ones. */
export function FieldEditor({
  label,
  fields,
  onChange,
  multiline = false,
  extensible = true,
  noteOn,
  suggestions,
}: FieldEditorProps) {
  const suggestionsId = useId()
  const rows = extensible ? [...fields, NEW_FIELD] : fields

  const change = (at: number, { name, value, enabled }: Field) =>
    onChange(
      // Leaves out `source`, which is how the previous name and value were written.
      at < fields.length ? fields.with(at, { name, value, enabled }) : [...fields, { name, value, enabled }],
    )

  /** Lines copied from dev tools or a script become a field each. */
  const onPaste = (e: ClipboardEvent, at: number, field: Field) => {
    const pasted = parseLines(e.clipboardData.getData('text'))
    if (pasted.length < 2 && !(isBlank(field) && pasted[0]?.value)) return
    e.preventDefault()
    onChange(isBlank(field) ? fields.toSpliced(at, 1, ...pasted) : fields.toSpliced(at + 1, 0, ...pasted))
  }

  return (
    <>
      {suggestions && (
        <datalist id={suggestionsId}>
          {suggestions.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      )}
      <ul>
        {rows.map((field, i) => {
          const isNew = i === fields.length
          const title = `${label} ${i + 1}`
          const note = !isNew && field.enabled && !isBlank(field) ? noteOn?.(field) : null
          return (
            <li
              // Rows hold nothing but what is in `fields`, so typing in the last one must not remount it.
              key={i}
              className="group/field grid grid-cols-[1.75rem_minmax(0,2fr)_minmax(0,3fr)_1.75rem] items-start gap-x-1 border-b border-border/60 px-3 py-1 last:border-b-0"
            >
              <span className="grid h-7 place-items-center">
                {!isNew && (
                  <Checkbox
                    checked={field.enabled}
                    onCheckedChange={(checked) =>
                      onChange(fields.with(i, { ...field, enabled: checked === true }))
                    }
                    aria-label={`Send ${field.name || title}`}
                  />
                )}
              </span>
              <input
                data-cell=""
                value={field.name}
                onChange={(e) => change(i, { ...field, name: e.target.value })}
                onKeyDown={(e) => onEnter(e, false)}
                onPaste={(e) => onPaste(e, i, field)}
                list={suggestions && suggestionsId}
                placeholder={isNew ? `Add ${label}` : undefined}
                aria-label={`Name of ${title}`}
                autoCapitalize="off"
                autoComplete="off"
                spellCheck={false}
                className={cn(cell, 'text-muted-foreground', !field.enabled && 'line-through opacity-50')}
              />
              <GrowingInput
                data-cell=""
                value={field.value}
                onValueChange={(value) => change(i, { ...field, value })}
                onKeyDown={(e) => onEnter(e, multiline)}
                multiline={multiline}
                placeholder={isNew ? 'Value' : undefined}
                aria-label={`Value of ${title}`}
                className={cn(cell, 'max-h-45', !field.enabled && 'line-through opacity-50')}
              />
              {!isNew && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="mt-0.5 opacity-0 group-hover/field:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                  aria-label={`Remove ${field.name || title}`}
                  onClick={() => onChange(fields.toSpliced(i, 1))}
                >
                  <X />
                </Button>
              )}
              {note && <p className="col-span-2 col-start-2 px-1.5 pb-1 text-xs text-warning">{note}</p>}
            </li>
          )
        })}
      </ul>
    </>
  )
}
