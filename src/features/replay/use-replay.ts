import { useEffect, useRef, useState } from 'react'
import { isEdited, toDraft, toRequest, type RequestDraft } from '@/har/draft'
import { comparableOriginal, replayedEntry, type ReplayResult } from '@/har/replay'
import type { Entry, HarEntry, HarRequest } from '@/har/types'
import { likelyCause, replay, senderOf, type Sender } from '@/services/replay'
import { defaultStreamLabel } from '@/services/stream'

interface AttemptBase {
  /** Counts from 1. */
  number: number
  sentAt: number
  request: HarRequest
}

export interface Answered extends AttemptBase {
  entry: Entry
  /** The captured request, with only what is known about the replay too. */
  original: Entry
  result: ReplayResult
}

export interface Unanswered extends AttemptBase {
  error: string
  /** What probably went wrong, which the error itself rarely says. */
  cause: string
}

export type Attempt = Answered | Unanswered

/** Bodies can be large, so the oldest attempts are forgotten. */
const ATTEMPT_LIMIT = 20

interface Session {
  draft: RequestDraft
  attempts: readonly Attempt[]
  /** The number of the attempt on screen, or 0 for the original. */
  shown: number
  withCookies: boolean
}

/** Closing the dialog, or looking at a comparison, keeps the edits for as long as the capture is open. */
const sessions = new WeakMap<HarEntry, Session>()

const startSession = (draft: RequestDraft): Session => ({ draft, attempts: [], shown: 0, withCookies: false })

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error))

export interface Replay {
  draft: RequestDraft
  edited: boolean
  edit: (change: Partial<RequestDraft>) => void
  reset: () => void
  sender: Sender
  withCookies: boolean
  setWithCookies: (withCookies: boolean) => void
  attempts: readonly Attempt[]
  shown: number
  show: (attempt: number) => void
  sending: boolean
  send: () => Promise<void>
  /** Gives up waiting, but keeps what already arrived. */
  stop: () => void
}

/** Editing one captured request and sending it, as often as it takes. */
export function useReplay(entry: Entry): Replay {
  const captured = toDraft(entry.raw.request)
  const [session, setSession] = useState(() => sessions.get(entry.raw) ?? startSession(captured))
  const [sending, setSending] = useState(false)
  const current = useRef<AbortController | null>(null)
  const { draft, attempts, withCookies } = session

  const update = (change: Partial<Session>) => setSession((before) => ({ ...before, ...change }))
  const edited = isEdited(draft, captured)
  const sender = senderOf(edited)

  useEffect(() => {
    sessions.set(entry.raw, session)
  }, [entry.raw, session])

  useEffect(
    () => () => {
      const pending = current.current
      current.current = null
      pending?.abort()
    },
    [],
  )

  const send = async () => {
    if (current.current) return
    const controller = (current.current = new AbortController())
    const { signal } = controller
    const sentAt = Date.now()
    const request = toRequest(draft, entry.raw.request)
    const base = { number: (attempts.at(-1)?.number ?? 0) + 1, sentAt, request }
    setSending(true)

    const attempt = await replay({ entry, request, edited, withCookies, signal }).then(
      (result): Attempt => {
        const replayed = replayedEntry(entry, request, result, sentAt)
        return { ...base, result, entry: replayed, original: comparableOriginal(entry, replayed, result) }
      },
      (error: unknown): Attempt => ({
        ...base,
        error: errorMessage(error),
        cause: sender === 'page' ? likelyCause(request) : `${defaultStreamLabel()} couldn’t send it.`,
      }),
    )
    // Closed in the meantime.
    if (current.current !== controller) return
    current.current = null
    setSending(false)
    if (signal.aborted && 'error' in attempt) return
    update({ attempts: [...attempts, attempt].slice(-ATTEMPT_LIMIT), shown: attempt.number })
  }

  return {
    ...session,
    edited,
    edit: (change) => setSession((before) => ({ ...before, draft: { ...before.draft, ...change } })),
    reset: () => update({ draft: captured }),
    sender,
    setWithCookies: (value) => update({ withCookies: value }),
    show: (attempt) => update({ shown: attempt }),
    sending,
    send,
    stop: () => current.current?.abort(),
  }
}
