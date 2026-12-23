/**
 * A font of its own making that has every character there is, all of them empty and equally wide. Behind
 * another font it shows what that one is missing, where browsers would otherwise take a system font.
 */
export const BLANK_FONT = 'har-viewer-blank'
const BLANK_DATA =
  'd09GRgABAAAAAAHsAAoAAAAAAhQAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAABPUy8yAAABXAAAACMAAABgQPleMmNtYXAAAAGIAAAAKwAAADQAIrhCZ2x5ZgAAAbwAAAABAAAAAQAAAABoZWFkAAAA9AAAADYAAAA2wo1JM2hoZWEAAAEsAAAAGwAAACQDIh4paG10eAAAAYAAAAAGAAAABh7vAABsb2NhAAABtAAAAAYAAAAGAAAAAG1heHAAAAFIAAAAEwAAACAAAwACbmFtZQAAAcAAAAAgAAAAIgB3CGBwb3N0AAAB4AAAAAwAAAAgAAMAAAABAAAAAQAAWSmRPl8PPPUAAwPoAAAAAHwlsIAAAAAA51FX0wAAAAAAAAAAAAAAAwACAAAAAAAAeJxjYGRgYFb4b8HAIPeeAQIYGVABIwBDNgJrAHicY2BkYGBgYoABBAsKAACXAAYAeJxjYJZ7zziBgZWBhYEwYETm2AMBSOz/f5zqFRgYAPleBMcAHu8AAAAAAAB4nGNgYGBkYGbgYmBg4GHgZQABDQYIYGIAyTFc/w+hHzAwCPwHswFASgUZAAAAAAAAAAAAAAAAAHicY2BgYGKQY2BmYGThZGAEshmgbCYwdGIIAgAHqQDgeJxjYGbACwAAfQAE'

/** Together, so that parts that a font has nothing of are done quickly. */
const BLOCK = 64
/** How long to go on before the page gets to do something else, in milliseconds. */
const SLICE = 12

/** All but the parts of Unicode that hardly any font on a web page has. The last is for icons. */
const RANGES = [
  [0, 0xd7ff],
  [0xe000, 0x1ffff],
  [0xf0000, 0xf3fff],
] as const

let blankFont: Promise<unknown> | undefined

function loadBlankFont(): Promise<unknown> {
  blankFont ??= new FontFace(BLANK_FONT, `url(data:font/woff;base64,${BLANK_DATA})`)
    .load()
    .then((face) => document.fonts.add(face))
  return blankFont
}

/** Characters that can be seen by themselves, unlike spaces and the marks that go on others. */
const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}\p{Co}]/u
/** Browsers prefer the emoji of the system, whatever fonts they are to use. */
const EMOJI = /\p{Emoji_Presentation}/u

/**
 * The characters that a font on the page can show, also by putting an accent on a letter. Browsers
 * don't tell, so this goes by which of them aren't blank.
 */
export async function charactersOf(family: string, signal: AbortSignal): Promise<string[]> {
  await loadBlankFont()
  const context = document.createElement('canvas').getContext('2d')
  if (!context) return []
  const measure = (text: string, font: string) => {
    context.font = `16px ${font}`
    return context.measureText(text).width
  }
  const blankWidth = measure('a', BLANK_FONT)
  const isBlank = (width: number) => {
    const characters = width / blankWidth
    return Math.abs(characters - Math.round(characters)) < 0.001
  }
  const font = `${family}, ${BLANK_FONT}`
  const isShown = (character: string) => {
    const width = measure(character, font)
    return !isBlank(width) && !(EMOJI.test(character) && width === measure(character, BLANK_FONT))
  }

  const found: string[] = []
  let pauseAt = performance.now() + SLICE
  for (const [first, last] of RANGES) {
    for (let start = first; start <= last; start += BLOCK) {
      const block = Array.from({ length: BLOCK }, (_, i) => String.fromCodePoint(start + i))
      const visible = block.filter((character) => VISIBLE.test(character))
      if (!isBlank(measure(visible.join(''), font))) found.push(...visible.filter(isShown))
      if (performance.now() < pauseAt) continue
      await new Promise((resolve) => setTimeout(resolve))
      signal.throwIfAborted()
      pauseAt = performance.now() + SLICE
    }
  }
  return found
}
