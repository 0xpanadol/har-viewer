import { Binary, Eye, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { SegmentedControl, SegmentedItem } from '@/components/ui/tabs'
import { responseBytes } from '@/har/decode'
import { extensionOf } from '@/har/file-name'
import { isDamaged, whyUnplayable, type Media } from '@/har/media'
import type { Entry } from '@/har/types'
import { formatBytes, formatDuration } from '@/lib/format'
import { FontPreview } from './font-preview'
import { HexView } from './hex-view'
import { ImagePreview } from './image-preview'
import { ViewerToolbar } from './viewer-toolbar'

type View = 'preview' | 'bytes'

interface PreviewProps {
  bytes: Uint8Array<ArrayBuffer>
  media: Media
  /** Gets what is only known once it is open, such as how long it takes to play. */
  onMeasure: (facts: string) => void
  onError: () => void
}

/** Has the element with this ref load bytes, for as long as it is on the page. */
function useSourceRef<T extends HTMLMediaElement | HTMLIFrameElement>(
  bytes: Uint8Array<ArrayBuffer>,
  type: string,
  options = '',
) {
  const elementRef = useRef<T>(null)
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([bytes], { type }))
    elementRef.current!.src = url + options
    return () => URL.revokeObjectURL(url)
  }, [bytes, type, options])
  return elementRef
}

/** As wide as there is room for, and without the list of pages next to it. */
const PDF_OPTIONS = '#view=FitH&navpanes=0'

function PdfPreview({ bytes }: { bytes: Uint8Array<ArrayBuffer> }) {
  // Always as a PDF, whatever the server said: a page of the same origin could do anything here.
  const frameRef = useSourceRef<HTMLIFrameElement>(bytes, 'application/pdf', PDF_OPTIONS)
  return <iframe ref={frameRef} title="The PDF in the response" className="size-full" />
}

function Player({ bytes, media, onMeasure, onError }: PreviewProps) {
  const Element = media.kind === 'audio' ? 'audio' : 'video'
  const playerRef = useSourceRef<HTMLVideoElement>(bytes, media.mimeType)
  return (
    <div className="grid h-full place-items-center overflow-hidden bg-muted/60 p-4">
      <Element
        ref={playerRef}
        controls
        aria-label={`The ${media.kind} in the response`}
        onLoadedMetadata={({ currentTarget: player }) => {
          const { videoWidth = 0, videoHeight = 0 } = player as Partial<HTMLVideoElement>
          const time = Number.isFinite(player.duration) && formatDuration(player.duration * 1000)
          onMeasure([videoWidth && `${videoWidth} × ${videoHeight}`, time].filter(Boolean).join(' · '))
        }}
        onError={onError}
        className="max-h-full w-full max-w-full rounded-sm"
      />
    </div>
  )
}

function Preview(props: PreviewProps) {
  const { bytes, media, onError } = props
  if (media.kind === 'font') return <FontPreview bytes={bytes} onError={onError} />
  if (media.kind === 'pdf') return <PdfPreview bytes={bytes} />
  return <Player {...props} />
}

interface MediaViewerProps {
  entry: Entry
  media: Media
  onDownload: () => void
}

/** A body that isn't text: shown, played, or as the bytes that it has. */
export function MediaViewer({ entry, media, onDownload }: MediaViewerProps) {
  const { content } = entry.raw.response
  const { kind, mimeType } = media
  // Kept, because a player starts over when it gets others, even if they are the same.
  const [bytes] = useState(() => responseBytes(content))
  const [measured, setMeasured] = useState('')
  const [chosen, setChosen] = useState<View>('preview')
  const [failed, setFailed] = useState(isDamaged(content))

  // Some browsers, mostly on phones, leave PDFs to other apps.
  const isUnsupported = kind === 'pdf' && navigator.pdfViewerEnabled === false
  const problem = failed
    ? whyUnplayable(entry)
    : isUnsupported && 'This browser has no viewer for PDFs. Download it to open it in another app.'
  const canPreview = kind !== 'other' && !problem
  const view = canPreview ? chosen : 'bytes'
  const onError = () => setFailed(true)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewerToolbar
        facts={[
          measured,
          formatBytes(bytes.length),
          extensionOf(mimeType)?.toUpperCase() ?? (mimeType || 'Unknown type'),
        ]}
        onDownload={onDownload}
      >
        {canPreview && (
          <SegmentedControl
            type="single"
            value={view}
            onValueChange={(value) => value && setChosen(value as View)}
            aria-label="Display mode"
          >
            <SegmentedItem value="preview" aria-label="Preview">
              <Eye /> <span className="hidden @md:inline">Preview</span>
            </SegmentedItem>
            <SegmentedItem value="bytes" aria-label="Bytes">
              <Binary /> <span className="hidden @md:inline">Bytes</span>
            </SegmentedItem>
          </SegmentedControl>
        )}
      </ViewerToolbar>
      {problem && kind !== 'other' && (
        <p role="status" className="flex gap-2 border-b bg-warning/10 px-3 py-2 text-xs">
          <TriangleAlert className="mt-px size-3.5 shrink-0 text-warning" />
          {problem}
        </p>
      )}
      <div className="min-h-0 flex-1">
        {view === 'bytes' ? (
          <HexView bytes={bytes} />
        ) : kind === 'image' ? (
          <ImagePreview content={{ ...content, mimeType }} onMeasure={setMeasured} onError={onError} />
        ) : (
          <Preview bytes={bytes} media={media} onMeasure={setMeasured} onError={onError} />
        )}
      </div>
    </div>
  )
}
