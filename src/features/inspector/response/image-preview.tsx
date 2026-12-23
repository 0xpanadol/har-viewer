import { useState } from 'react'
import { dataUrl } from '@/har/decode'
import type { HarContent } from '@/har/types'
import { formatBytes } from '@/lib/format'
import { ViewerToolbar } from './viewer-toolbar'

interface ImagePreviewProps {
  content: HarContent
  /** Gets the size of the picture itself, in pixels. */
  onMeasure: (size: string) => void
}

export function ImagePreview({ content, onMeasure }: ImagePreviewProps) {
  return (
    <div className="grid h-full place-items-center overflow-auto bg-[conic-gradient(var(--muted)_25%,transparent_0_50%,var(--muted)_0_75%,transparent_0)] bg-size-[16px_16px] p-6">
      <img
        src={dataUrl(content)}
        alt="Response preview"
        onLoad={({ currentTarget: image }) => onMeasure(`${image.naturalWidth} × ${image.naturalHeight}`)}
        className="max-h-full max-w-full rounded-sm object-contain shadow-sm"
      />
    </div>
  )
}

export function ImageViewer({ content, onDownload }: { content: HarContent; onDownload: () => void }) {
  const [measured, setMeasured] = useState('')
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewerToolbar
        facts={[
          measured,
          formatBytes(content.size),
          content.mimeType.replace(/^image\/|;.*/gi, '').toUpperCase(),
        ]}
        onDownload={onDownload}
      />
      <div className="min-h-0 flex-1">
        <ImagePreview content={content} onMeasure={setMeasured} />
      </div>
    </div>
  )
}
