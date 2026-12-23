import { dataUrl } from '@/har/decode'
import type { HarContent } from '@/har/types'

interface ImagePreviewProps {
  content: HarContent
  /** Gets the size of the picture itself, in pixels. */
  onMeasure: (size: string) => void
  onError?: () => void
}

export function ImagePreview({ content, onMeasure, onError }: ImagePreviewProps) {
  return (
    <div className="grid h-full place-items-center overflow-auto bg-[conic-gradient(var(--muted)_25%,transparent_0_50%,var(--muted)_0_75%,transparent_0)] bg-size-[16px_16px] p-6">
      <img
        src={dataUrl(content)}
        alt="Response preview"
        onLoad={({ currentTarget: image }) => onMeasure(`${image.naturalWidth} × ${image.naturalHeight}`)}
        onError={onError}
        className="max-h-full max-w-full rounded-sm object-contain shadow-sm"
      />
    </div>
  )
}
