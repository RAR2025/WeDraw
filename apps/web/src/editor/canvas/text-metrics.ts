import { TEXT_LINE_HEIGHT } from './element-model'

let context: CanvasRenderingContext2D | null | undefined

function measureContext() {
  if (context !== undefined) return context
  context =
    typeof document === 'undefined'
      ? null
      : document.createElement('canvas').getContext('2d')
  return context
}

function measureLine(text: string, fontSize: number, fontFamily: string) {
  const ctx = measureContext()
  if (!ctx) return text.length * fontSize * 0.55
  ctx.font = `${fontSize}px ${fontFamily}`
  return ctx.measureText(text).width
}

export function wrappedLineCount(
  text: string,
  width: number,
  fontSize: number,
  fontFamily: string,
) {
  if (width <= 0) return Math.max(1, text.split('\n').length)
  let lines = 0
  for (const paragraph of text.split('\n')) {
    if (!paragraph.trim()) {
      lines += 1
      continue
    }
    let current = ''
    let lineCount = 1
    for (const word of paragraph.split(/\s+/)) {
      const candidate = current ? current + ' ' + word : word
      if (current && measureLine(candidate, fontSize, fontFamily) > width) {
        lineCount += 1
        current = word
      } else {
        current = candidate
      }
    }
    lines += lineCount
  }
  return Math.max(1, lines)
}

export function textHeight(
  text: string,
  width: number,
  fontSize: number,
  fontFamily: string,
) {
  return (
    wrappedLineCount(text, width, fontSize, fontFamily) *
    fontSize *
    TEXT_LINE_HEIGHT
  )
}
