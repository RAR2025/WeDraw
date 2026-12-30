import { TEXT_LINE_HEIGHT, type ElementStyle } from './element-model'

let context: CanvasRenderingContext2D | null | undefined

function measureContext() {
  if (context !== undefined) return context
  context =
    typeof document === 'undefined'
      ? null
      : document.createElement('canvas').getContext('2d')
  return context
}

export function textFontStyle(style: ElementStyle) {
  if (style.italic) return style.bold ? 'italic bold' : 'italic'
  return style.bold ? 'bold' : 'normal'
}

export function textHighlightColor(style: ElementStyle) {
  const color = style.stroke.replace(
    /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i,
    '#$1$1$2$2$3$3',
  )
  if (!/^#[0-9a-f]{6}$/i.test(color)) return '#fde68a'
  const red = parseInt(color.slice(1, 3), 16)
  const green = parseInt(color.slice(3, 5), 16)
  const blue = parseInt(color.slice(5, 7), 16)
  return red * 0.299 + green * 0.587 + blue * 0.114 >= 150
    ? '#78350f'
    : '#fde68a'
}

export function measureTextWidth(text: string, style: ElementStyle) {
  const ctx = measureContext()
  if (!ctx) return text.length * style.fontSize * 0.55
  ctx.font = `${textFontStyle(style)} ${style.fontSize}px ${style.fontFamily}`
  return ctx.measureText(text).width
}

export function wrapTextLines(
  text: string,
  width: number,
  style: ElementStyle,
) {
  if (width <= 0) return text.split('\n')
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    if (!paragraph.trim()) {
      lines.push('')
      continue
    }
    let current = ''
    for (const word of paragraph.split(/\s+/)) {
      const candidate = current ? current + ' ' + word : word
      if (current && measureTextWidth(candidate, style) > width) {
        lines.push(current)
        current = word
      } else {
        current = candidate
      }
    }
    lines.push(current)
  }
  return lines
}

export function textHeight(text: string, width: number, style: ElementStyle) {
  return (
    wrapTextLines(text, width, style).length * style.fontSize * TEXT_LINE_HEIGHT
  )
}

export function textLineOffset(
  lineWidth: number,
  width: number,
  align: ElementStyle['textAlign'],
) {
  if (align === 'center') return (width - lineWidth) / 2
  return align === 'right' ? width - lineWidth : 0
}

export function textHighlightRects(
  lines: readonly string[],
  width: number,
  style: ElementStyle,
) {
  if (!style.highlight) return []
  const lineHeight = style.fontSize * TEXT_LINE_HEIGHT
  return lines.flatMap((line, index) => {
    if (!line.trim()) return []
    const lineWidth = Math.min(width, measureTextWidth(line, style))
    return [
      {
        x: textLineOffset(lineWidth, width, style.textAlign),
        y: index * lineHeight,
        width: lineWidth,
        height: lineHeight,
      },
    ]
  })
}
