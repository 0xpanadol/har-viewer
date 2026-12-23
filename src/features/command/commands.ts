import {
  ArrowDownToLine,
  Bookmark,
  CircleAlert,
  Code,
  Columns3,
  Download,
  Eye,
  EyeOff,
  FileBraces,
  FileStack,
  FileUp,
  FlaskConical,
  FolderOpen,
  Funnel,
  Layers,
  GitCompareArrows,
  Keyboard,
  Link,
  Monitor,
  MonitorDown,
  Moon,
  NotebookPen,
  PanelLeft,
  Pin,
  Send,
  RefreshCw,
  Regex,
  RotateCcw,
  Save,
  SquareCheck,
  Sun,
  Timer,
  Trash,
  X,
  type LucideIcon,
} from 'lucide-react'
import { GithubIcon, REPO_URL } from '@/components/brand'
import { MARKS } from '@/har/annotations'
import { toCurl } from '@/har/export/snippets'
import { FACET_VALUES } from '@/har/facets'
import { pickFile } from '@/lib/file-picker'
import { formatAgo } from '@/lib/format'
import { copyText } from '@/lib/clipboard'
import { MOD } from '@/lib/platform'
import {
  closeCapture,
  compareWithSaved,
  deleteOpenCapture,
  loadComparison,
  mergeFile,
  openFiles,
  openSample,
  openSaved,
  persistSession,
} from '@/services/capture'
import { copyUrls, deleteEntries, deleteSelection } from '@/services/entry-actions'
import { EXPORT_FORMATS, exportEntries, exportTarget } from '@/services/export'
import { installApp } from '@/services/installation'
import { updateApp } from '@/services/updates'
import { useAppStore, type AppState } from '@/store'
import {
  selectAnnotations,
  selectFacets,
  selectFollowedSide,
  selectPages,
  selectSelectedEntry,
  selectVisibleCheckedIds,
  selectVisibleEntries,
} from '@/store/selectors'
import { diffPartner, openDiff, tickedPair } from '../diff/diff-partner'
import { facetText, filterRequests, hide, showOnly } from '../filters/filter-actions'
import { areFiltersShown, toggleFilters } from '../filters/filter-panel'
import { COLUMNS } from '../requests/columns'
import { VIEWS, viewById } from '../shell/views'

export interface Command {
  id: string
  label: string
  icon?: LucideIcon | typeof GithubIcon
  /** What tells it from others with the same label. */
  detail?: string
  shortcut?: readonly string[]
  keywords?: string[]
  run: () => void
}

export interface CommandGroup {
  heading: string
  commands: Command[]
}

const store = useAppStore.getState

export async function openFromPicker(): Promise<void> {
  const file = await pickFile()
  if (file) openFiles([file])
}

/** Every palette action, derived from current state so only applicable commands appear. */
export function buildCommands(state: AppState): CommandGroup[] {
  const selected = selectSelectedEntry(state)
  const partner = selected && diffPartner(state, selected)
  const ticked = tickedPair(state)
  const checkedCount = state.checkedIds.length
  const deletable = selectVisibleCheckedIds(state).length
  const pages = selectPages(state)
  const following = selectFollowedSide(state) !== null
  const { notes, pins } = selectAnnotations(state)
  const target = checkedCount ? `${checkedCount} selected` : `${selectVisibleEntries(state).length} visible`

  const groups: CommandGroup[] = [
    {
      heading: 'Go to',
      commands: VIEWS.map((view, i) => ({
        id: `view-${view.id}`,
        label: view.label,
        icon: view.icon,
        shortcut: [String(i + 1)],
        keywords: [view.description],
        run: () => store().setView(view.id),
      })),
    },
  ]

  if (selected) {
    const pinned = state.pinnedIds.includes(selected.id)
    groups.push({
      heading: `Request #${selected.id + 1}`,
      commands: [
        { id: 'req-url', label: 'Copy URL', icon: Link, run: () => copyText(selected.url, 'URL copied') },
        {
          id: 'req-curl',
          label: 'Copy as cURL',
          icon: Code,
          run: () => copyText(toCurl(selected.raw), 'Copied as cURL'),
        },
        {
          id: 'req-pin',
          label: pinned ? 'Unpin request' : 'Pin request',
          icon: Pin,
          shortcut: ['P'],
          run: () => store().togglePinned(selected.id),
        },
        {
          id: 'req-note',
          label: 'Add or edit note',
          icon: NotebookPen,
          shortcut: ['N'],
          run: () => store().openDialog({ type: 'note', entryId: selected.id }),
        },
        {
          id: 'req-replay',
          label: 'Edit and resend request…',
          icon: Send,
          shortcut: ['R'],
          keywords: ['replay', 'repeat'],
          run: () => store().openDialog({ type: 'replay', entryId: selected.id }),
        },
        ...(partner
          ? [
              {
                id: 'req-diff',
                label: `Diff with ${partner.label}`,
                icon: GitCompareArrows,
                keywords: ['compare'],
                run: () => openDiff(partner.entry, selected),
              },
            ]
          : []),
        ...(['urls', 'domains'] as const).flatMap((kind) => {
          const name = kind === 'urls' ? 'URL' : 'domain'
          const value = FACET_VALUES[kind](selected)
          return [
            {
              id: `req-only-${kind}`,
              label: `Show only this ${name}`,
              icon: Funnel,
              keywords: [value],
              run: () => showOnly(kind, value),
            },
            {
              id: `req-hide-${kind}`,
              label: `Hide this ${name}`,
              icon: EyeOff,
              keywords: [value, 'exclude'],
              run: () => hide(kind, value),
            },
          ]
        }),
        {
          id: 'req-delete',
          label: 'Delete request',
          icon: Trash,
          shortcut: ['Del'],
          run: () => deleteEntries([selected.id]),
        },
      ],
    })
  }

  groups.push({
    heading: 'Filter',
    commands: [
      {
        id: 'f-errors',
        label: 'Show only failed requests',
        icon: CircleAlert,
        keywords: ['errors', '4xx', '5xx'],
        run: () => filterRequests((s) => s.setFacet('statuses', ['4xx', '5xx', 'failed'])),
      },
      {
        id: 'f-slow',
        label: 'Show slow requests (over 1 s)',
        icon: Timer,
        run: () => filterRequests((s) => s.setTimeRange(1000, null)),
      },
      ...MARKS.filter((mark) => (mark === 'note' ? notes : pins) > 0).map((mark) => ({
        id: `f-mark-${mark}`,
        label: mark === 'note' ? 'Show only requests with a note' : 'Show only pinned requests',
        icon: mark === 'note' ? NotebookPen : Pin,
        keywords: ['marked', 'annotations'],
        run: () => filterRequests((s) => s.setMarks([mark])),
      })),
      ...selectFacets(state).kinds.map(({ value }) => ({
        id: `f-kind-${value}`,
        label: `Show only ${facetText(state, 'kinds', value)}`,
        icon: Funnel,
        run: () => showOnly('kinds', value),
      })),
      ...(pages.length > 1
        ? pages.map((page) => ({
            id: `f-page-${page.id}`,
            label: page.number
              ? `Show only page ${page.number}: ${page.title}`
              : 'Show only what has no page',
            icon: Funnel,
            keywords: ['page', page.url],
            run: () => showOnly('pages', page.id),
          }))
        : []),
      {
        id: 'f-regex',
        label: state.useRegex ? 'Turn off regex search' : 'Search with regular expressions',
        icon: Regex,
        run: () => store().setUseRegex(!state.useRegex),
      },
      { id: 'f-reset', label: 'Reset all filters', icon: RotateCcw, run: () => store().resetFilters() },
      ...state.savedViews.map((view) => ({
        id: `saved-${view.id}`,
        label: `Apply view: ${view.name}`,
        icon: Bookmark,
        run: () => filterRequests((s) => s.applyView(view.id)),
      })),
    ],
  })

  groups.push({
    heading: 'Selection',
    commands: [
      {
        id: 's-all',
        label: 'Tick all visible requests',
        icon: SquareCheck,
        run: () =>
          store().setChecked(
            selectVisibleEntries(store()).map((e) => e.id),
            true,
          ),
      },
      ...(checkedCount
        ? [
            { id: 's-clear', label: 'Clear ticked requests', icon: X, run: () => store().clearChecked() },
            {
              id: 's-urls',
              label: `Copy URLs (${target})`,
              icon: Link,
              run: () => copyUrls(exportTarget().entries),
            },
          ]
        : []),
      ...(deletable
        ? [
            {
              id: 's-delete',
              label: `Delete ${deletable} selected`,
              icon: Trash,
              run: () => void deleteSelection(),
            },
          ]
        : []),
      ...(ticked
        ? [
            {
              id: 's-diff',
              label: 'Diff the two ticked requests',
              icon: GitCompareArrows,
              keywords: ['compare'],
              run: () => openDiff(...ticked),
            },
          ]
        : []),
    ],
  })

  groups.push({
    heading: `Export ${target}`,
    commands: EXPORT_FORMATS.map((format) => ({
      id: `export-${format.id}`,
      label: `Export as ${format.label}`,
      icon: Download,
      keywords: [format.hint],
      run: () => {
        const { entries, label } = exportTarget()
        exportEntries(format.id, entries, label)
      },
    })),
  })

  groups.push({
    heading: 'File',
    commands: [
      {
        id: 'file-open',
        label: 'Open HAR file…',
        icon: FileUp,
        shortcut: [MOD, 'O'],
        run: () => void openFromPicker(),
      },
      {
        id: 'file-merge',
        label: 'Merge another HAR into this one…',
        icon: FileStack,
        run: async () => {
          const f = await pickFile()
          if (f) await mergeFile(f)
        },
      },
      {
        id: 'file-compare',
        label: 'Compare with another HAR…',
        icon: GitCompareArrows,
        run: async () => {
          const f = await pickFile()
          if (f) await loadComparison(f)
        },
      },
      {
        id: 'file-save',
        label: 'Save session',
        icon: Save,
        shortcut: [MOD, 'S'],
        run: () => void persistSession({ notify: true }),
      },
      { id: 'file-sample', label: 'Load sample capture', icon: FlaskConical, run: openSample },
      {
        id: 'file-all',
        label: 'All captures…',
        icon: FolderOpen,
        shortcut: ['O'],
        keywords: ['recent', 'history', 'switch'],
        run: () => store().openDialog({ type: 'captures' }),
      },
      { id: 'file-close', label: 'Close capture', icon: X, run: closeCapture },
      ...(state.source === 'live'
        ? []
        : [{ id: 'file-delete', label: 'Delete capture', icon: Trash, run: deleteOpenCapture }]),
    ],
  })

  const others = state.savedCaptures?.filter((capture) => !capture.isOpen) ?? []
  const listed = (capture: (typeof others)[number]) => ({
    icon: FileBraces,
    detail: capture.isOpenElsewhere ? 'open in another tab' : formatAgo(capture.usedAt),
    keywords: [capture.host],
  })
  groups.push(
    {
      heading: 'Open capture',
      commands: others
        .filter((capture) => !capture.isOpenElsewhere)
        .map((capture) => ({
          ...listed(capture),
          id: `open-${capture.id}`,
          label: capture.fileName,
          run: () => openSaved(capture),
        })),
    },
    {
      heading: 'Compare',
      commands: others.map((capture) => ({
        ...listed(capture),
        id: `compare-${capture.id}`,
        label: `Compare with ${capture.fileName}`,
        run: () => void compareWithSaved(capture),
      })),
    },
  )

  groups.push({
    heading: 'Preferences',
    commands: [
      { id: 'p-light', label: 'Theme: Light', icon: Sun, run: () => store().setTheme('light') },
      { id: 'p-dark', label: 'Theme: Dark', icon: Moon, run: () => store().setTheme('dark') },
      { id: 'p-system', label: 'Theme: System', icon: Monitor, run: () => store().setTheme('system') },
      ...(viewById(state.view).filtered
        ? [
            {
              id: 'p-sidebar',
              label: areFiltersShown(state) ? 'Hide filters' : 'Show filters',
              icon: PanelLeft,
              shortcut: ['F'],
              run: toggleFilters,
            },
          ]
        : []),
      {
        id: 'p-preview',
        label: state.urlPreviews ? 'Disable URL previews on hover' : 'Enable URL previews on hover',
        icon: Eye,
        run: () => store().setUrlPreviews(!state.urlPreviews),
      },
      {
        id: 'p-export-notes',
        label: state.exportAnnotations ? 'Leave notes and pins out of exports' : 'Export notes and pins too',
        icon: NotebookPen,
        run: () => store().setExportAnnotations(!state.exportAnnotations),
      },
      ...COLUMNS.filter(({ id }) => id !== 'url').map(({ id, label }) => ({
        id: `p-column-${id}`,
        label: `${state.columns[id] ? 'Hide' : 'Show'} column: ${label}`,
        icon: Columns3,
        run: () => {
          store().setView('requests')
          store().toggleColumn(id)
        },
      })),
      ...(state.source === 'live'
        ? [
            {
              id: 'p-follow',
              label: following ? 'Stop following new requests' : 'Follow new requests',
              icon: ArrowDownToLine,
              shortcut: ['L'],
              keywords: ['live', 'latest', 'scroll', 'tail'],
              run: () => {
                if (!viewById(store().view).filtered) store().setView('requests')
                store().setFollowing(!following)
              },
            },
          ]
        : []),
      ...(pages.length > 1
        ? [
            {
              id: 'p-pages',
              label: state.groupByPage ? 'List all pages together' : 'Group requests by page',
              icon: Layers,
              shortcut: ['G'],
              run: () => store().setGroupByPage(!state.groupByPage),
            },
          ]
        : []),
    ],
  })

  groups.push({
    heading: 'Help',
    commands: [
      ...(state.updateReady
        ? [
            {
              id: 'h-update',
              label: 'Update HAR Viewer',
              icon: RefreshCw,
              keywords: ['reload', 'new version'],
              run: () => void updateApp(),
            },
          ]
        : []),
      ...(state.canInstall
        ? [
            {
              id: 'h-install',
              label: 'Install HAR Viewer as an app…',
              icon: MonitorDown,
              keywords: ['offline', 'desktop', 'pwa', 'home screen'],
              run: installApp,
            },
          ]
        : []),
      {
        id: 'h-shortcuts',
        label: 'Keyboard shortcuts',
        icon: Keyboard,
        shortcut: ['?'],
        run: () => store().openDialog({ type: 'shortcuts' }),
      },
      {
        id: 'h-github',
        label: 'View source on GitHub',
        icon: GithubIcon,
        run: () => window.open(REPO_URL, '_blank', 'noopener,noreferrer'),
      },
    ],
  })

  return groups.filter((g) => g.commands.length > 0)
}
