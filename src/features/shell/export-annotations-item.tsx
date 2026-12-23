import { DropdownMenuCheckboxItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { annotationsText } from '@/har/annotations'
import { useAppStore } from '@/store'
import { selectTargetAnnotations } from '@/store/selectors'

/** Whether notes and pins go along. Only asked when what gets exported has any. */
export function ExportAnnotationsItem() {
  const included = annotationsText(useAppStore(selectTargetAnnotations))
  const checked = useAppStore((s) => s.exportAnnotations)
  const setChecked = useAppStore((s) => s.setExportAnnotations)
  if (!included) return null

  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuCheckboxItem
        checked={checked}
        onCheckedChange={setChecked}
        // Stays open, because what to export comes next.
        onSelect={(e) => e.preventDefault()}
      >
        Include {included}
      </DropdownMenuCheckboxItem>
    </>
  )
}
