import { describe, expect, it } from 'vitest'
import {
  DEFAULT_STYLE,
  STROKE_SWATCHES,
  defaultStrokeFor,
  glassFill,
} from './element-model'

describe('element style defaults', () => {
  it('uses a black stroke and a preset palette that includes white', () => {
    expect(DEFAULT_STYLE.stroke).toBe('#000000')
    expect(STROKE_SWATCHES).toHaveLength(11)
    expect(new Set(STROKE_SWATCHES).size).toBe(11)
    expect(STROKE_SWATCHES).toContain('#ffffff')
    expect(STROKE_SWATCHES[0]).toBe(DEFAULT_STYLE.stroke)
  })

  it('switches the default stroke with the theme', () => {
    expect(defaultStrokeFor('light')).toBe('#000000')
    expect(defaultStrokeFor('dark')).toBe('#ffffff')
  })

  it('turns fill colours into light opaque tints', () => {
    expect(glassFill('#4f46e5')).toBe('#cecbf8')
    expect(glassFill('#000')).toBe('#b8b8b8')
    expect(glassFill('#ffffff')).toBe('#ffffff')
    expect(glassFill('transparent')).toBe('transparent')
    expect(glassFill('currentColor')).toBe('currentColor')
  })
})
