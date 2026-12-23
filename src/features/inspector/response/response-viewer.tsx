import {
  Braces,
  ChevronsDownUp,
  ChevronsUpDown,
  Code,
  Image,
  ListOrdered,
  LoaderCircle,
  TextWrap,
  type LucideIcon,
} from 'lucide-react'
import { useState, type MouseEvent } from 'react'
import { Button } from '@/components/ui/button'
import { SegmentedControl, SegmentedItem, Toggle } from '@/components/ui/tabs'
import { Tooltip } from '@/components/ui/tooltip'
import { needsFormatting, type Source } from '@/har/source'
import type { HarContent } from '@/har/types'
import { useSource } from '@/hooks/use-source'
import type { Language } from '@/lib/code/scan'
import { formatBytes, pluralize } from '@/lib/format'
import { useAppStore } from '@/store'
import { ImagePreview } from './image-preview'
import { JsonPlace } from './json-place'
import { SourceView } from './source-view'
import { TokensButton } from './tokens-button'
import { useFolds, type Folding } from './use-folds'
import { ViewerToolbar } from './viewer-toolbar'

type View = 'picture' | 'source'

interface ToolbarToggleProps {
  icon: LucideIcon
  label: string
  pressed: boolean
  onPressedChange: (pressed: boolean) => void
  /** Whether what it does takes a while, and isn't done yet. */
  busy?: boolean
}

function ToolbarToggle({ icon: Icon, label, busy, ...props }: ToolbarToggleProps) {
  return (
    <Tooltip content={label}>
      <Toggle aria-label={label} aria-busy={busy} className="size-7" {...props}>
        {busy ? <LoaderCircle className="animate-spin" /> : <Icon />}
      </Toggle>
    </Tooltip>
  )
}

interface SourcePanelProps {
  source: Source
  folds: Folding
  wrap: boolean
  lineNumbers: boolean
}

/** A source to read, and for JSON also where in it the user is. */
function SourcePanel(props: SourcePanelProps) {
  const { source } = props
  const hasPaths = source.language === 'json' && source.formatted
  const [picked, setPicked] = useState<{ source: Source; line: number }>()
  const [hovered, setHovered] = useState<number>()
  const pickedLine = picked?.source === source ? picked.line : undefined

  const lineAt = ({ target }: MouseEvent) => {
    const line = (target as HTMLElement).closest<HTMLElement>('[data-line]')?.dataset.line
    return line === undefined ? undefined : Number(line)
  }
  const onClick = (e: MouseEvent) => {
    const line = lineAt(e)
    // It is also a click that ends the selection of text.
    if (line === undefined || getSelection()?.isCollapsed === false) return
    if ((e.target as HTMLElement).closest('button')) return
    setPicked(line === pickedLine ? undefined : { source, line })
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {hasPaths && <JsonPlace source={source} picked={pickedLine} hovered={hovered} />}
      <div
        className="min-h-0 flex-1"
        onMouseOver={hasPaths ? (e) => setHovered(lineAt(e)) : undefined}
        onMouseLeave={() => setHovered(undefined)}
        onClick={hasPaths ? onClick : undefined}
      >
        <SourceView {...props} label="Response body" picked={pickedLine} />
      </div>
    </div>
  )
}

interface ResponseViewerProps {
  text: string
  language: Language
  /** In bytes, or not known if that isn't above zero. */
  size: number
  /** When the request was sent, or zero. */
  sentAt: number
  /** What the text is a picture of, if it is one. */
  picture?: HarContent
  onDownload: () => void
}

/** A body as text, laid out to be easy to read, or as the picture that it describes. */
export function ResponseViewer({ text, language, size, sentAt, picture, onDownload }: ResponseViewerProps) {
  const [view, setView] = useState<View>(picture ? 'picture' : 'source')
  const [measured, setMeasured] = useState('')

  const canFormat = language !== 'text'
  // What the user chose, for this body only: the next one may be readable as it is.
  const [chosen, setChosen] = useState<boolean | null>(null)
  const format = chosen ?? needsFormatting(text, language)
  const layout = canFormat && format ? 'formatted' : 'original'
  const { source, pending } = useSource(view === 'source' ? { text, language, layout } : null)
  const folds = useFolds(source)
  const isUnformattable = layout === 'formatted' && !pending && source?.formatted === false

  const wrap = useAppStore((s) => s.wrapLines)
  const setWrap = useAppStore((s) => s.setWrapLines)
  const lineNumbers = useAppStore((s) => s.lineNumbers)
  const setLineNumbers = useAppStore((s) => s.setLineNumbers)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewerToolbar
        facts={[
          view === 'picture' && measured,
          formatBytes(size > 0 ? size : text.length),
          source && !pending && pluralize(source.lines.length - 1, 'line'),
          picture ? 'SVG' : language.toUpperCase(),
        ]}
        copy={
          source?.formatted && !source.cut
            ? { value: source.text, label: 'Copy formatted body' }
            : { value: text, label: 'Copy body' }
        }
        onDownload={onDownload}
      >
        {picture && (
          <SegmentedControl
            type="single"
            value={view}
            onValueChange={(value) => value && setView(value as View)}
            aria-label="Display mode"
          >
            <SegmentedItem value="picture" aria-label="Picture">
              <Image /> <span className="hidden @md:inline">Picture</span>
            </SegmentedItem>
            <SegmentedItem value="source" aria-label="Source">
              <Code /> <span className="hidden @md:inline">Source</span>
            </SegmentedItem>
          </SegmentedControl>
        )}
        {view === 'source' && (
          <>
            {canFormat && (
              <ToolbarToggle
                icon={Braces}
                label={isUnformattable ? 'Nested too deeply to format' : 'Format'}
                pressed={format && !isUnformattable}
                onPressedChange={setChosen}
                busy={pending}
              />
            )}
            <ToolbarToggle icon={TextWrap} label="Wrap lines" pressed={wrap} onPressedChange={setWrap} />
            <ToolbarToggle
              icon={ListOrdered}
              label="Line numbers"
              pressed={lineNumbers}
              onPressedChange={setLineNumbers}
            />
            {source && source.folds.ends.length > 0 && (
              <>
                <Tooltip content="Collapse all">
                  <Button variant="ghost" size="icon-sm" onClick={folds.foldAll} aria-label="Collapse all">
                    <ChevronsDownUp />
                  </Button>
                </Tooltip>
                <Tooltip content="Expand all">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={folds.openAll}
                    disabled={!folds.folded.size}
                    aria-label="Expand all"
                  >
                    <ChevronsUpDown />
                  </Button>
                </Tooltip>
              </>
            )}
            <TokensButton text={text} sentAt={sentAt} />
          </>
        )}
      </ViewerToolbar>

      <div className="min-h-0 flex-1">
        {view === 'picture' && picture ? (
          <ImagePreview content={picture} onMeasure={setMeasured} />
        ) : source ? (
          <SourcePanel source={source} folds={folds} wrap={wrap} lineNumbers={lineNumbers} />
        ) : (
          <p
            className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground"
            role="status"
          >
            <LoaderCircle className="size-4 animate-spin" />
            {layout === 'formatted' ? 'Formatting' : 'Loading'} {formatBytes(text.length)}…
          </p>
        )}
      </div>
    </div>
  )
}
