import {
  TEXT_LINE_HEIGHT,
  glassFill,
  isLinear,
  isTextual,
  type CanvasElement,
  type ElementStyle,
} from './element-model'
import { elementsBounds } from './element-geometry'
import {
  measureTextWidth,
  textHighlightColor,
  textHighlightRects,
  textLineOffset,
  wrapTextLines,
} from './text-metrics'
import type { Bounds, Point } from './viewport-math'

export const EXPORT_PADDING = 24
export const MAX_EXPORT_DIMENSION = 12000
export const MAX_EXPORT_PIXELS = 24_000_000
const PDF_MAX_PAGE = 14400
const KAPPA = 0.5522847498
const STICKY_PADDING = 12

export class ExportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ExportError'
  }
}

export type SvgOptions = {
  transparent?: boolean
  background?: string
  padding?: number
}

export type SvgResult = {
  svg: string
  width: number
  height: number
  bounds: Bounds
  padding: number
}

function ordered(elements: readonly CanvasElement[]) {
  return [...elements].sort(
    (a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id === b.id ? 0 : 1),
  )
}

function requireBounds(elements: readonly CanvasElement[]) {
  if (elements.length === 0) {
    throw new ExportError(
      'There is nothing to export yet. Draw something first.',
    )
  }
  const bounds = elementsBounds(elements)
  if (
    !bounds ||
    !Number.isFinite(bounds.x) ||
    !Number.isFinite(bounds.y) ||
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height)
  ) {
    throw new ExportError('The drawing bounds could not be calculated.')
  }
  return bounds
}

function escapeXml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function paint(color: string | undefined) {
  if (!color || color === 'transparent') return 'none'
  return color
}

function textLayout(
  element: CanvasElement & { text: string },
  sticky: boolean,
) {
  const padding = sticky ? STICKY_PADDING : 0
  const left = element.x + padding
  const top = element.y + padding
  const width = Math.max(1, element.width - padding * 2)
  const fontSize = element.style.fontSize
  const lineHeight = fontSize * TEXT_LINE_HEIGHT
  const lines = wrapTextLines(element.text || ' ', width, element.style)
  return { left, top, width, fontSize, lineHeight, lines, padding }
}

function textSvg(element: CanvasElement & { text: string }, sticky: boolean) {
  const { left, top, width, fontSize, lineHeight, lines } = textLayout(
    element,
    sticky,
  )
  const align = element.style.textAlign
  const anchor =
    align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start'
  const x =
    align === 'center'
      ? left + width / 2
      : align === 'right'
        ? left + width
        : left
  const firstBaseline = top + fontSize * 0.85
  const tspans = lines
    .map(
      (line, index) =>
        `<tspan x="${x}" dy="${index === 0 ? 0 : lineHeight}">${escapeXml(line || ' ')}</tspan>`,
    )
    .join('')
  const { style } = element
  const highlight = textHighlightRects(lines, width, style)
    .map(
      (rect) =>
        `<rect x="${left + rect.x}" y="${top + rect.y}" width="${rect.width}" height="${rect.height}" fill="${textHighlightColor(style)}"/>`,
    )
    .join('')
  const formatting = [
    style.bold ? ' font-weight="bold"' : '',
    style.italic ? ' font-style="italic"' : '',
    style.underline ? ' text-decoration="underline"' : '',
  ].join('')
  return `${highlight}<text x="${x}" y="${firstBaseline}" font-size="${fontSize}" font-family="${escapeXml(element.style.fontFamily)}" fill="${escapeXml(paint(element.style.stroke))}" text-anchor="${anchor}" xml:space="preserve"${formatting}>${tspans}</text>`
}

function linearPoints(element: CanvasElement & { points: Point[] }) {
  return element.points.map((point) => ({
    x: element.x + point.x,
    y: element.y + point.y,
  }))
}

function arrowHead(
  points: Point[],
  strokeWidth: number,
): [Point, Point, Point] | null {
  if (points.length < 2) return null
  const end = points[points.length - 1]!
  const previous = points[points.length - 2]!
  const dx = end.x - previous.x
  const dy = end.y - previous.y
  const length = Math.hypot(dx, dy)
  if (length < 0.001) return null
  const ux = dx / length
  const uy = dy / length
  const pointerLength = Math.max(8, strokeWidth * 3.5)
  const pointerWidth = Math.max(8, strokeWidth * 3)
  const base = {
    x: end.x - ux * pointerLength,
    y: end.y - uy * pointerLength,
  }
  const px = -uy * (pointerWidth / 2)
  const py = ux * (pointerWidth / 2)
  return [
    end,
    { x: base.x + px, y: base.y + py },
    { x: base.x - px, y: base.y - py },
  ]
}

function elementSvg(element: CanvasElement) {
  const rotation = (element.rotation * 180) / Math.PI
  const transform = rotation
    ? ` transform="rotate(${rotation} ${element.x + element.width / 2} ${element.y + element.height / 2})"`
    : ''
  const opacity =
    element.style.opacity < 1 ? ` opacity="${element.style.opacity}"` : ''
  const strokeAttrs = `stroke="${escapeXml(paint(element.style.stroke))}" stroke-width="${element.style.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"`

  let body = ''
  if (isLinear(element)) {
    const points = linearPoints(element)
    const flat = points.map((point) => `${point.x},${point.y}`).join(' ')
    body = `<polyline points="${flat}" fill="none" stroke="${escapeXml(paint(element.style.stroke))}" stroke-width="${element.style.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`
    if (element.type === 'arrow') {
      const head = arrowHead(points, element.style.strokeWidth)
      if (head)
        body += `<polygon points="${head.map((point) => `${point.x},${point.y}`).join(' ')}" fill="${escapeXml(paint(element.style.stroke))}"/>`
    }
  } else if (isTextual(element)) {
    const sticky = element.type === 'sticky'
    if (sticky) {
      body += `<rect x="${element.x}" y="${element.y}" width="${element.width}" height="${element.height}" rx="10" fill="${escapeXml(paint(element.style.fill))}" stroke="${escapeXml(paint(element.style.stroke))}" stroke-width="${element.style.strokeWidth}"/>`
    }
    body += textSvg(element, sticky)
  } else if (element.type === 'ellipse') {
    body = `<ellipse cx="${element.x + element.width / 2}" cy="${element.y + element.height / 2}" rx="${Math.max(0, element.width / 2)}" ry="${Math.max(0, element.height / 2)}" fill="${escapeXml(paint(glassFill(element.style.fill)))}" ${strokeAttrs}/>`
  } else if (element.type === 'diamond') {
    const cx = element.x + element.width / 2
    const cy = element.y + element.height / 2
    body = `<polygon points="${cx},${element.y} ${element.x + element.width},${cy} ${cx},${element.y + element.height} ${element.x},${cy}" fill="${escapeXml(paint(glassFill(element.style.fill)))}" ${strokeAttrs}/>`
  } else {
    body = `<rect x="${element.x}" y="${element.y}" width="${element.width}" height="${element.height}" rx="4" fill="${escapeXml(paint(glassFill(element.style.fill)))}" ${strokeAttrs}/>`
  }
  return `<g${transform}${opacity}>${body}</g>`
}

function svgDocument(
  elements: readonly CanvasElement[],
  viewBox: Bounds,
  width: number,
  height: number,
  background: string | null,
) {
  const backgroundMarkup = background
    ? `<rect x="${viewBox.x}" y="${viewBox.y}" width="${viewBox.width}" height="${viewBox.height}" fill="${escapeXml(background)}"/>`
    : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}">${backgroundMarkup}${ordered(elements).map(elementSvg).join('')}</svg>`
}

export function renderSvg(
  elements: readonly CanvasElement[],
  options: SvgOptions = {},
): SvgResult {
  const bounds = requireBounds(elements)
  const padding = options.padding ?? EXPORT_PADDING
  const width = Math.max(1, Math.ceil(bounds.width + padding * 2))
  const height = Math.max(1, Math.ceil(bounds.height + padding * 2))
  if (width > MAX_EXPORT_DIMENSION || height > MAX_EXPORT_DIMENSION) {
    throw new ExportError(
      'This drawing is too large to export as a single image. Export SVG or enlarge less of the board.',
    )
  }
  const viewBox = {
    x: bounds.x - padding,
    y: bounds.y - padding,
    width,
    height,
  }
  return {
    svg: svgDocument(
      elements,
      viewBox,
      width,
      height,
      options.transparent ? null : (options.background ?? '#ffffff'),
    ),
    width,
    height,
    bounds,
    padding,
  }
}

export function exportDimensions(
  result: Pick<SvgResult, 'width' | 'height'>,
  scale: number,
) {
  const width = Math.max(1, Math.ceil(result.width * scale))
  const height = Math.max(1, Math.ceil(result.height * scale))
  if (
    width > MAX_EXPORT_DIMENSION ||
    height > MAX_EXPORT_DIMENSION ||
    width * height > MAX_EXPORT_PIXELS
  ) {
    throw new ExportError(
      'This export would be too large. Choose a lower resolution or export as SVG.',
    )
  }
  return { width, height }
}

function loadSvgImage(svg: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(
      new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
    )
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new ExportError('The drawing could not be rendered for export.'))
    }
    image.src = url
  })
}

async function rasterizeSvg(svg: string, width: number, height: number) {
  const image = await loadSvgImage(svg)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new ExportError('This browser cannot render an export.')
  ctx.drawImage(image, 0, 0, width, height)
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  )
  if (!blob) throw new ExportError('PNG export failed.')
  return blob
}

export async function renderPng(
  elements: readonly CanvasElement[],
  options: {
    scale?: number
    transparent?: boolean
    background?: string
  } = {},
) {
  const scale = options.scale ?? 2
  if (!Number.isFinite(scale) || scale <= 0 || scale > 4)
    throw new ExportError('Choose a resolution between 1x and 4x.')
  const rendered = renderSvg(elements, {
    ...(options.transparent !== undefined
      ? { transparent: options.transparent }
      : {}),
    ...(options.background !== undefined
      ? { background: options.background }
      : {}),
  })
  const size = exportDimensions(rendered, scale)
  return rasterizeSvg(rendered.svg, size.width, size.height)
}

export async function renderThumbnailPng(
  elements: readonly CanvasElement[],
  options: {
    width?: number
    height?: number
    background?: string
  } = {},
) {
  const width = options.width ?? 480
  const height = options.height ?? 300
  const background = options.background ?? '#ffffff'
  if (elements.length === 0) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${escapeXml(background)}"/></svg>`
    return rasterizeSvg(svg, width, height)
  }
  const bounds = requireBounds(elements)
  const padding = 18
  const scale = Math.min(
    (width - padding * 2) / Math.max(bounds.width, 0.001),
    (height - padding * 2) / Math.max(bounds.height, 0.001),
  )
  const viewWidth = width / scale
  const viewHeight = height / scale
  const viewBox = {
    x: bounds.x + bounds.width / 2 - viewWidth / 2,
    y: bounds.y + bounds.height / 2 - viewHeight / 2,
    width: viewWidth,
    height: viewHeight,
  }
  const svg = svgDocument(elements, viewBox, width, height, background)
  return rasterizeSvg(svg, width, height)
}

type Rgb = { r: number; g: number; b: number }

function rgb(color: string | undefined): Rgb | null {
  if (!color || color === 'transparent') return null
  const short = /^#([0-9a-f]{3})$/i.exec(color)
  const long = /^#([0-9a-f]{6})$/i.exec(color)
  const hex = short
    ? short[1]!
        .split('')
        .map((channel) => channel + channel)
        .join('')
    : long?.[1]
  if (!hex) return { r: 0, g: 0, b: 0 }
  return {
    r: parseInt(hex.slice(0, 2), 16) / 255,
    g: parseInt(hex.slice(2, 4), 16) / 255,
    b: parseInt(hex.slice(4, 6), 16) / 255,
  }
}

function num(value: number) {
  if (!Number.isFinite(value)) return '0'
  return Number(value.toFixed(4)).toString()
}

function colorCommand(color: Rgb, stroke: boolean) {
  return `${num(color.r)} ${num(color.g)} ${num(color.b)} ${stroke ? 'RG' : 'rg'}`
}

function opacityCommands(style: ElementStyle, alpha: Map<number, string>) {
  if (style.opacity >= 1) return ''
  const key = Math.round(style.opacity * 1000) / 1000
  const name = alpha.get(key)
  return name ? `/${name} gs\n` : ''
}

function roundedRectPath(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  const k = radius * KAPPA
  return [
    `${num(x + radius)} ${num(y)} m`,
    `${num(x + w - radius)} ${num(y)} l`,
    `${num(x + w - radius + k)} ${num(y)} ${num(x + w)} ${num(y + radius - k)} ${num(x + w)} ${num(y + radius)} c`,
    `${num(x + w)} ${num(y + h - radius)} l`,
    `${num(x + w)} ${num(y + h - radius + k)} ${num(x + w - radius + k)} ${num(y + h)} ${num(x + w - radius)} ${num(y + h)} c`,
    `${num(x + radius)} ${num(y + h)} l`,
    `${num(x + radius - k)} ${num(y + h)} ${num(x)} ${num(y + h - radius + k)} ${num(x)} ${num(y + h - radius)} c`,
    `${num(x)} ${num(y + radius)} l`,
    `${num(x)} ${num(y + radius - k)} ${num(x + radius - k)} ${num(y)} ${num(x + radius)} ${num(y)} c`,
    'h',
  ].join('\n')
}

function ellipsePath(cx: number, cy: number, rx: number, ry: number) {
  const kx = rx * KAPPA
  const ky = ry * KAPPA
  return [
    `${num(cx + rx)} ${num(cy)} m`,
    `${num(cx + rx)} ${num(cy + ky)} ${num(cx + kx)} ${num(cy + ry)} ${num(cx)} ${num(cy + ry)} c`,
    `${num(cx - kx)} ${num(cy + ry)} ${num(cx - rx)} ${num(cy + ky)} ${num(cx - rx)} ${num(cy)} c`,
    `${num(cx - rx)} ${num(cy - ky)} ${num(cx - kx)} ${num(cy - ry)} ${num(cx)} ${num(cy - ry)} c`,
    `${num(cx + kx)} ${num(cy - ry)} ${num(cx + rx)} ${num(cy - ky)} ${num(cx + rx)} ${num(cy)} c`,
    'h',
  ].join('\n')
}

function polygonPath(points: Point[]) {
  if (points.length === 0) return ''
  const [first, ...rest] = points
  return [
    `${num(first!.x)} ${num(first!.y)} m`,
    ...rest.map((point) => `${num(point.x)} ${num(point.y)} l`),
    'h',
  ].join('\n')
}

function pathPaint({
  path,
  fill,
  stroke,
  strokeWidth,
}: {
  path: string
  fill: Rgb | null
  stroke: Rgb | null
  strokeWidth: number
}) {
  if (!path) return ''
  const hasStroke = Boolean(stroke) && strokeWidth > 0
  const lines = [path]
  if (fill) lines.unshift(colorCommand(fill, false))
  if (hasStroke) {
    lines.unshift(
      `${num(strokeWidth)} w\n1 J\n1 j\n${colorCommand(stroke!, true)}`,
    )
  }
  if (fill && hasStroke) lines.push('B')
  else if (fill) lines.push('f')
  else if (hasStroke) lines.push('S')
  else return ''
  return lines.join('\n') + '\n'
}

function pdfText(value: string) {
  let result = ''
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0x3f
    if (char === '\\' || char === '(' || char === ')') result += '\\' + char
    else if (code >= 32 && code <= 126) result += char
    else if (code <= 255) result += '\\' + code.toString(8).padStart(3, '0')
    else result += '?'
  }
  return result
}

function pdfTextCommands(
  element: CanvasElement & { text: string },
  sticky: boolean,
) {
  const { left, top, width, fontSize, lineHeight, lines } = textLayout(
    element,
    sticky,
  )
  const { style } = element
  const fill = rgb(style.stroke)
  const commands: string[] = []
  if (style.highlight) {
    commands.push(colorCommand(rgb(textHighlightColor(style))!, false))
    for (const rect of textHighlightRects(lines, width, style)) {
      commands.push(
        `${num(left + rect.x)} ${num(top + rect.y)} ${num(rect.width)} ${num(rect.height)} re f`,
      )
    }
  }
  if (!fill) return commands.join('\n') + '\n'
  const font = style.bold
    ? style.italic
      ? 'F4'
      : 'F2'
    : style.italic
      ? 'F3'
      : 'F1'
  commands.push('BT', `/${font} ${num(fontSize)} Tf`, colorCommand(fill, false))
  const underlines: string[] = []
  lines.forEach((line, index) => {
    const lineWidth = measureTextWidth(line, style)
    const x = left + textLineOffset(lineWidth, width, style.textAlign)
    const baseline = top + fontSize * 0.85 + index * lineHeight
    commands.push(
      `1 0 0 -1 ${num(x)} ${num(baseline)} Tm`,
      `(${pdfText(line)}) Tj`,
    )
    if (style.underline && line.trim()) {
      underlines.push(
        `${num(x)} ${num(baseline + fontSize * 0.09)} ${num(lineWidth)} ${num(fontSize / 15)} re f`,
      )
    }
  })
  commands.push('ET', ...underlines)
  return commands.join('\n') + '\n'
}

function pdfElementBody(element: CanvasElement) {
  const style = element.style
  const strokeWidth = style.strokeWidth
  if (isLinear(element)) {
    const points = linearPoints(element)
    if (points.length === 0) return ''
    const stroke = rgb(style.stroke)
    if (!stroke) return ''
    let out = pathPaint({
      path: polygonPath(points).replace(/\nh$/, ''),
      fill: null,
      stroke,
      strokeWidth,
    })
    if (element.type === 'arrow') {
      const head = arrowHead(points, strokeWidth)
      if (head) {
        out += pathPaint({
          path: polygonPath(head),
          fill: stroke,
          stroke: null,
          strokeWidth: 0,
        })
      }
    }
    return out
  }
  if (isTextual(element)) {
    const sticky = element.type === 'sticky'
    let out = ''
    if (sticky) {
      out += pathPaint({
        path: roundedRectPath(
          element.x,
          element.y,
          element.width,
          element.height,
          10,
        ),
        fill: rgb(style.fill),
        stroke: rgb(style.stroke),
        strokeWidth,
      })
    }
    out += pdfTextCommands(element, sticky)
    return out
  }
  if (element.type === 'ellipse') {
    return pathPaint({
      path: ellipsePath(
        element.x + element.width / 2,
        element.y + element.height / 2,
        Math.max(0, element.width / 2),
        Math.max(0, element.height / 2),
      ),
      fill: rgb(glassFill(style.fill)),
      stroke: rgb(style.stroke),
      strokeWidth,
    })
  }
  if (element.type === 'diamond') {
    const cx = element.x + element.width / 2
    const cy = element.y + element.height / 2
    return pathPaint({
      path: polygonPath([
        { x: cx, y: element.y },
        { x: element.x + element.width, y: cy },
        { x: cx, y: element.y + element.height },
        { x: element.x, y: cy },
      ]),
      fill: rgb(glassFill(style.fill)),
      stroke: rgb(style.stroke),
      strokeWidth,
    })
  }
  return pathPaint({
    path: roundedRectPath(
      element.x,
      element.y,
      element.width,
      element.height,
      4,
    ),
    fill: rgb(glassFill(style.fill)),
    stroke: rgb(style.stroke),
    strokeWidth,
  })
}

function pdfElement(element: CanvasElement, alpha: Map<number, string>) {
  const rotation = element.rotation
  const cx = element.x + element.width / 2
  const cy = element.y + element.height / 2
  const lines = ['q', opacityCommands(element.style, alpha).trimEnd()]
  if (rotation) {
    const cos = Math.cos(rotation)
    const sin = Math.sin(rotation)
    lines.push(
      `1 0 0 1 ${num(cx)} ${num(cy)} cm`,
      `${num(cos)} ${num(sin)} ${num(-sin)} ${num(cos)} 0 0 cm`,
      `1 0 0 1 ${num(-cx)} ${num(-cy)} cm`,
    )
  }
  lines.push(pdfElementBody(element).trimEnd(), 'Q')
  return lines.filter(Boolean).join('\n') + '\n'
}

export function renderPdf(
  elements: readonly CanvasElement[],
  options: { transparent?: boolean; background?: string } = {},
) {
  const bounds = requireBounds(elements)
  const padding = EXPORT_PADDING
  const baseWidth = Math.max(1, bounds.width + padding * 2)
  const baseHeight = Math.max(1, bounds.height + padding * 2)
  const scale = Math.min(1, PDF_MAX_PAGE / baseWidth, PDF_MAX_PAGE / baseHeight)
  const pageWidth = baseWidth * scale
  const pageHeight = baseHeight * scale

  const alphas = new Map<number, string>()
  for (const element of ordered(elements)) {
    if (element.style.opacity < 1) {
      const key = Math.round(element.style.opacity * 1000) / 1000
      if (!alphas.has(key)) alphas.set(key, 'GS' + (alphas.size + 1))
    }
  }
  const extGState = [...alphas]
    .map(
      ([value, name]) => `/${name} << /ca ${num(value)} /CA ${num(value)} >>`,
    )
    .join(' ')
  const resources = `/Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R /F4 8 0 R >>${extGState ? ` /ExtGState << ${extGState} >>` : ''}`

  const e = padding * scale - bounds.x * scale
  const f = pageHeight - padding * scale + bounds.y * scale
  const contentParts = [
    'q',
    `${num(scale)} 0 0 ${num(-scale)} ${num(e)} ${num(f)} cm`,
  ]
  if (!options.transparent) {
    const bg = rgb(options.background ?? '#ffffff')
    if (bg) {
      contentParts.push(
        colorCommand(bg, false),
        `${num(bounds.x - padding)} ${num(bounds.y - padding)} ${num(baseWidth)} ${num(baseHeight)} re`,
        'f',
      )
    }
  }
  for (const element of ordered(elements)) {
    contentParts.push(pdfElement(element, alphas))
  }
  contentParts.push('Q')
  const content = contentParts.join('\n') + '\n'

  const contentObject = `<< /Length ${content.length} >>\nstream\n${content}endstream`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(pageWidth)} ${num(pageHeight)}] /Resources << ${resources} >> /Contents 4 0 R >>`,
    contentObject,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-BoldOblique /Encoding /WinAnsiEncoding >>',
  ]
  const header = '%PDF-1.4\n'
  const offsets: number[] = [0]
  let body = ''
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(header.length + body.length)
    body += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`
  }
  const xrefOffset = header.length + body.length
  const xref = [
    `xref`,
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets
      .slice(1)
      .map((offset) => `${String(offset).padStart(10, '0')} 00000 n `),
  ].join('\n')
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return new Blob([header + body + xref + '\n' + trailer], {
    type: 'application/pdf',
  })
}
