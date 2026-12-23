import { useEffect } from 'react'
import { isEditableTarget, isModKey, isOverlayOpen } from '@/lib/platform'
import { persistSession } from '@/services/capture'
import { deleteSelected, deleteSelection, undoDelete } from '@/services/entry-actions'
import { moveSelection } from '@/services/navigation'
import { useAppStore } from '@/store'
import { selectFollowedSide, selectPages, selectSelectedEntry } from '@/store/selectors'
import { openFromPicker } from '../command/commands'
import { SEARCH_INPUT_ID } from '../filters/search-field'
import { toggleFilters } from '../filters/filter-panel'
import { FIND_INPUT_ID } from '../inspector/find-bar'
import { inspectorTabs } from '../inspector/inspector-tabs'
import { VIEWS, viewById } from '../shell/views'

const store = useAppStore.getState

const isWithin = (target: EventTarget | null, selector: string) =>
  target instanceof Element && target.closest(selector) !== null

/** Whether arrow keys do something else there. Widgets that say so by preventing the default need no mention. */
const usesArrows = (target: EventTarget | null) => isWithin(target, '[role="tree"],video,audio')

const usesEnter = (target: EventTarget | null) => isWithin(target, 'button,a,[role="button"],video,audio')

const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'])

/** Whether a key scrolls the text that has the focus, as it does after a click in it. */
function scrollsText({ key, target }: KeyboardEvent): boolean {
  const text = target instanceof Element ? target.closest('[data-scroller]') : null
  return text !== null && text.scrollHeight > text.clientHeight && SCROLL_KEYS.has(key)
}

function focusById(id: string): boolean {
  const el = document.getElementById(id)
  if (!(el instanceof HTMLInputElement)) return false
  el.focus()
  el.select()
  return true
}

function focusSearch() {
  const s = store()
  if (!viewById(s.view).filtered) s.setView('requests')
  requestAnimationFrame(() => focusById(SEARCH_INPUT_ID))
}

function cycleInspectorTab(direction: 1 | -1) {
  const s = store()
  const entry = selectSelectedEntry(s)
  if (!entry || !s.inspectorOpen) return
  const tabs = inspectorTabs(entry).map((t) => t.id)
  const index = Math.max(0, tabs.indexOf(s.inspectorTab))
  s.setInspectorTab(tabs[(index + direction + tabs.length) % tabs.length]!)
}

function handleChord(e: KeyboardEvent): boolean {
  const s = store()
  switch (e.key.toLowerCase()) {
    case 'k':
      if (s.dialog.type === 'palette') s.closeDialog()
      else s.openDialog({ type: 'palette' })
      return true
    case 's':
      void persistSession({ notify: true })
      return true
    case 'o':
      void openFromPicker()
      return true
    case 'f':
      // A dialog is on top of both fields. It has its own, or else the browser's will do.
      if (s.dialog.type !== 'none') return false
      if (s.inspectorOpen && s.selectedId !== null && focusById(FIND_INPUT_ID)) return true
      focusSearch()
      return true
    case 'z':
      if (isEditableTarget(e.target)) return false
      undoDelete()
      return true
    default:
      return false
  }
}

function handleKey(e: KeyboardEvent): boolean {
  const s = store()
  const selected = s.selectedId
  const navigable = viewById(s.view).filtered

  if (/^[1-7]$/.test(e.key)) {
    s.setView(VIEWS[Number(e.key) - 1]!.id)
    return true
  }

  switch (e.key) {
    case '?':
      s.openDialog({ type: 'shortcuts' })
      return true
    case '/':
      focusSearch()
      return true
    case 'o':
      s.openDialog({ type: 'captures' })
      return true
    case 'f':
      if (!navigable) return false
      toggleFilters()
      return true
    case 'g':
      if (!navigable || selectPages(s).length < 2) return false
      s.setGroupByPage(!s.groupByPage)
      return true
    case 'l':
      if (!navigable || s.source !== 'live') return false
      s.setFollowing(selectFollowedSide(s) === null)
      return true
    case 'j':
    case 'k':
      if (!navigable) return false
      moveSelection(e.key === 'j' ? 1 : -1)
      return true
    case 'ArrowDown':
    case 'ArrowUp':
      if (!navigable || usesArrows(e.target)) return false
      moveSelection(e.key === 'ArrowDown' ? 1 : -1)
      return true
    case 'Home':
    case 'End':
      if (!navigable) return false
      moveSelection(e.key === 'Home' ? 'first' : 'last')
      return true
    case 'PageDown':
    case 'PageUp':
      if (!navigable) return false
      moveSelection(e.key === 'PageDown' ? 20 : -20)
      return true
    case 'Enter':
      if (selected === null || usesEnter(e.target)) return false
      s.setInspectorOpen(!s.inspectorOpen)
      return true
    case 'Escape':
      if (s.inspectorOpen) s.setInspectorOpen(false)
      else if (navigable && s.checkedIds.length) s.clearChecked()
      else if (selected !== null) s.clearSelection()
      else return false
      return true
    case '[':
    case ']':
      cycleInspectorTab(e.key === ']' ? 1 : -1)
      return true
    case 'Delete':
    case 'Backspace':
      // Which rows are ticked can't be seen in the other views.
      return navigable ? deleteSelection() : deleteSelected()
  }

  if (selected === null) return false
  switch (e.key) {
    case 'x':
      s.toggleChecked(selected)
      return true
    case 'p':
      s.togglePinned(selected)
      return true
    case 'n':
      s.openDialog({ type: 'note', entryId: selected })
      return true
    case 'r':
      s.openDialog({ type: 'replay', entryId: selected })
      return true
  }
  return false
}

export function useGlobalShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      const chord = isModKey(e) && !e.altKey && !e.shiftKey
      // Without a capture only "open" makes sense.
      if (store().log === null) {
        if (chord && e.key.toLowerCase() === 'o') {
          e.preventDefault()
          void openFromPicker()
        }
        return
      }
      const handled = chord
        ? handleChord(e)
        : !isModKey(e) &&
          !e.altKey &&
          !isEditableTarget(e.target) &&
          !scrollsText(e) &&
          !isOverlayOpen() &&
          handleKey(e)
      if (handled) e.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
