import { LoaderCircle } from 'lucide-react'
import { useEffect, useEffectEvent, useId, useState } from 'react'
import { Input } from '@/components/ui/input'
import { BLANK_FONT, charactersOf } from '@/lib/font-characters'
import { formatNumber, pluralize } from '@/lib/format'

const SAMPLE = 'The quick brown fox jumps over the lazy dog'
const SIZES = [40, 28, 20, 16, 13]
const MOST_CHARACTERS = 1000

const codeOf = (character: string) => character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')

interface FontPreviewProps {
  bytes: Uint8Array<ArrayBuffer>
  onError: () => void
}

/** Text in a font, and all of the characters in it, which for an icon font are the icons. */
export function FontPreview({ bytes, onError }: FontPreviewProps) {
  const family = `preview${useId().replace(/\W/g, '-')}`
  const [characters, setCharacters] = useState<string[]>()
  const [sample, setSample] = useState(SAMPLE)
  const onFailure = useEffectEvent(onError)

  useEffect(() => {
    const face = new FontFace(family, bytes)
    const controller = new AbortController()
    const { signal } = controller
    const open = async () => {
      await face.load()
      signal.throwIfAborted()
      document.fonts.add(face)
      setCharacters(await charactersOf(family, signal))
    }
    open().catch(() => {
      if (!signal.aborted) onFailure()
    })
    return () => {
      controller.abort()
      document.fonts.delete(face)
    }
  }, [family, bytes])

  if (!characters) {
    return (
      <p
        className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground"
        role="status"
      >
        <LoaderCircle className="size-4 animate-spin" /> Opening the font…
      </p>
    )
  }
  const hasLetters = characters.includes('a') || characters.includes('A')
  const style = { fontFamily: `${family}, ${BLANK_FONT}` }
  return (
    <div className="h-full overflow-y-auto p-4" data-scroller="">
      {hasLetters && (
        <>
          <Input
            value={sample}
            onChange={(e) => setSample(e.target.value)}
            aria-label="Text to see in this font"
            placeholder={SAMPLE}
          />
          <div className="my-4 flex flex-col gap-3">
            {SIZES.map((size) => (
              <p
                key={size}
                className="leading-tight wrap-anywhere"
                style={{ ...style, fontSize: size }}
                aria-label={`${size} pixels`}
              >
                {sample || SAMPLE}
              </p>
            ))}
          </div>
        </>
      )}
      <p className="mb-2 text-xs text-muted-foreground">
        {pluralize(characters.length, 'character')}
        {characters.length > MOST_CHARACTERS &&
          `, of which these are the first ${formatNumber(MOST_CHARACTERS)}`}
      </p>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(56px,1fr))] gap-1">
        {characters.slice(0, MOST_CHARACTERS).map((character) => (
          <li
            key={character}
            className="flex flex-col items-center gap-1 rounded-md border bg-background py-2"
            title={`U+${codeOf(character)}`}
          >
            <span className="h-8 text-2xl leading-8" style={style}>
              {character}
            </span>
            <span className="font-mono text-2xs text-subtle-foreground">{codeOf(character)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
