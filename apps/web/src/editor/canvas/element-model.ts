import type { Point } from './viewport-math'

export const MIN_ELEMENT_SIZE = 1
export const DEFAULT_TEXT_WIDTH = 220
export const STICKY_SIZE = 180
export const TEXT_LINE_HEIGHT = 1.25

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
  stroke: '#4f46e5',
  strokeWidth: 2,
  opacity: 1,
  fontSize: 18,
  fontFamily: 'system-ui, sans-serif',
  textAlign: 'left',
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
  '#4f46e5',
  '#171a21',
  '#dc2626',
  '#059669',
  '#d97706',
  '#0891b2',
  '#7c3aed',
  '#64748b',
] as const

export const STICKY_FILLS = [
  '#fef3c7',
  '#e0e7ff',
  '#dcfce7',
  '#fee2e2',
  '#cffafe',
  '#f3e8ff',
] as const
