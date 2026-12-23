import { FileX, Inbox } from 'lucide-react'
import { EmptyState } from '@/components/ui/empty-state'
import { detectLanguage, isEmptyResponse } from '@/har/body'
import { responseText } from '@/har/decode'
import type { Entry } from '@/har/types'
import { downloadResponseBody } from '@/services/entry-actions'
import { ImagePreview } from '../response/image-preview'
import { ResponseViewer } from '../response/response-viewer'

export function ResponseTab({ entry }: { entry: Entry }) {
  const content = entry.raw.response?.content
  if (!content?.text) {
    return isEmptyResponse(entry) ? (
      <EmptyState icon={<Inbox />} title="Empty response" description="The server sent no body." />
    ) : (
      <EmptyState
        icon={<FileX />}
        title="No response body captured"
        description="The capture doesn’t include this body. In Chrome DevTools use “Save all as HAR (with content)” to keep bodies."
      />
    )
  }

  const mime = content.mimeType ?? ''
  const download = () => downloadResponseBody(entry)
  if (/^image\//i.test(mime)) return <ImagePreview content={content} onDownload={download} />

  const text = responseText(content)
  return (
    <ResponseViewer
      key={entry.id}
      text={text}
      language={detectLanguage(mime, text)}
      size={content.size}
      onDownload={download}
    />
  )
}
