import { FileX, Inbox, Unplug } from 'lucide-react'
import { EmptyState } from '@/components/ui/empty-state'
import { detectLanguage, isEmptyResponse, isSvg } from '@/har/body'
import { responseText } from '@/har/decode'
import { failureDetail } from '@/har/failure'
import { detectMedia } from '@/har/media'
import type { Entry } from '@/har/types'
import { downloadResponseBody } from '@/services/entry-actions'
import { MediaViewer } from '../response/media-viewer'
import { ResponseViewer } from '../response/response-viewer'

export function ResponseTab({ entry }: { entry: Entry }) {
  const content = entry.raw.response?.content
  if (!content?.text && entry.status === 0 && !entry.pending) {
    return (
      <EmptyState
        icon={<Unplug />}
        title="No response"
        description={failureDetail(entry.error) || 'The request failed. The capture doesn’t say why.'}
        className="whitespace-pre-line"
      />
    )
  }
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

  const download = () => downloadResponseBody(entry)
  const media = detectMedia(content)
  if (media) return <MediaViewer key={entry.id} entry={entry} media={media} onDownload={download} />

  const mime = content.mimeType ?? ''
  const text = responseText(content)
  return (
    <ResponseViewer
      key={entry.id}
      text={text}
      language={detectLanguage(mime, text, entry.url)}
      size={content.size}
      sentAt={entry.startTime}
      picture={isSvg(mime, text) ? { ...content, mimeType: 'image/svg+xml' } : undefined}
      onDownload={download}
    />
  )
}
