import type { Point } from './viewport-math'

export const MIN_ELEMENT_SIZE = 1
export const DEFAULT_TEXT_WIDTH = 220
export const STICKY_SIZE = 180
export const TEXT_LINE_HEIGHT = 1.25
export const SHAPE_FILL_WHITEN = 0.72

export function glassFill(color: string): string {
  if (color === 'transparent') return color
  const short = /^#([0-9a-f]{3})$/i.exec(color)
  const long = /^#([0-9a-f]{6})$/i.exec(color)
  const hex = short
    ? short[1]!
        .split('')
        .map((channel) => channel + channel)
        .join('')
    : long?.[1]
  if (!hex) return color
  return (
    '#' +
    [0, 2, 4]
      .map((offset) =>
        Math.round(
          parseInt(hex.slice(offset, offset + 2), 16) +
            (255 - parseInt(hex.slice(offset, offset + 2), 16)) *
              SHAPE_FILL_WHITEN,
        )
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

export type ElementType =
  | 'rectangle'
  | 'ellipse'
  | 'diamond'
  | 'line'
  | 'arrow'
  | 'freehand'
  | 'text'
  | 'sticky'

export type TextAlign = 'left' | 'center' | 'right'

export interface ElementStyle {
  fill: string
  stroke: string
  strokeWidth: number
  opacity: number
  fontSize: number
  fontFamily: string
  textAlign: TextAlign
  bold: boolean
  italic: boolean
  underline: boolean
  highlight: boolean
}

export interface ElementGeometry {
  x: number
  y: number
  width: number
  height: number
  rotation: number
}

export interface ElementBase extends ElementGeometry {
  id: string
  order: number
  groupId: string | null
  style: ElementStyle
}

export interface ShapeElement extends ElementBase {
  type: 'rectangle' | 'ellipse' | 'diamond'
}

export interface TextElement extends ElementBase {
  type: 'text'
  text: string
}

export interface StickyElement extends ElementBase {
  type: 'sticky'
  text: string
}

export interface LinearElement extends ElementBase {
  type: 'line' | 'arrow' | 'freehand'
  points: Point[]
}

export type CanvasElement =
  ShapeElement | TextElement | StickyElement | LinearElement

export type TextualElement = TextElement | StickyElement

export interface ElementPatch {
  x?: number
  y?: number
  width?: number
  height?: number
  rotation?: number
  order?: number
  groupId?: string | null
  style?: Partial<ElementStyle>
  text?: string
  points?: Point[]
}

export const SHAPE_TYPES = ['rectangle', 'ellipse', 'diamond'] as const
export const LINEAR_TYPES = ['line', 'arrow', 'freehand'] as const

export function isShape(element: CanvasElement): element is ShapeElement {
  return (
    element.type === 'rectangle' ||
    element.type === 'ellipse' ||
    element.type === 'diamond'
  )
}

export function isLinear(element: CanvasElement): element is LinearElement {
  return (
    element.type === 'line' ||
    element.type === 'arrow' ||
    element.type === 'freehand'
  )
}

export function isTextual(element: CanvasElement): element is TextualElement {
  return element.type === 'text' || element.type === 'sticky'
}

export const DEFAULT_STYLE: ElementStyle = {
  fill: '#e0e7ff',
  stroke: '#000000',
  strokeWidth: 2,
  opacity: 1,
  fontSize: 18,
  fontFamily: 'system-ui, sans-serif',
  textAlign: 'left',
  bold: false,
  italic: false,
  underline: false,
  highlight: false,
}

export function defaultStrokeFor(theme: 'light' | 'dark'): string {
  return theme === 'dark' ? '#ffffff' : '#000000'
}

export const FILL_SWATCHES = [
  'transparent',
  '#e0e7ff',
  '#fee2e2',
  '#dcfce7',
  '#fef3c7',
  '#cffafe',
  '#f3e8ff',
  '#f1f5f9',
] as const

export const STROKE_SWATCHES = [
  '#000000',
  '#ffffff',
  '#64748b',
  '#dc2626',
  '#ea580c',
  '#ca8a04',
  '#16a34a',
  '#0d9488',
  '#2563eb',
  '#7c3aed',
  '#db2777',
] as const

export const STICKY_FILLS = [
  '#fef3c7',
  '#e0e7ff',
  '#dcfce7',
  '#fee2e2',
  '#cffafe',
  '#f3e8ff',
] as const
