import { describe, expect, it } from 'vitest'
import { createElement } from './element-ops'
import { DEFAULT_STYLE, type CanvasElement } from './element-model'
import {
  ExportError,
  exportDimensions,
  renderPdf,
  renderSvg,
} from './export-renderer'

function sampleElements(): CanvasElement[] {
  const box = { x: 10, y: 20, width: 120, height: 80 }
  return [
    {
      ...createElement({ type: 'rectangle', box }),
      id: 'rectangle-1',
      order: 10,
      rotation: Math.PI / 4,
    },
    {
      ...createElement({ type: 'ellipse', box }),
      id: 'ellipse-1',
      order: 20,
    },
    {
      ...createElement({ type: 'diamond', box }),
      id: 'diamond-1',
      order: 30,
    },
    {
      ...createElement({
        type: 'line',
        box,
        points: [
          { x: 0, y: 0 },
          { x: 120, y: 80 },
        ],
      }),
      id: 'line-1',
      order: 40,
    },
    {
      ...createElement({
        type: 'arrow',
        box,
        points: [
          { x: 0, y: 0 },
          { x: 120, y: 80 },
        ],
      }),
      id: 'arrow-1',
      order: 50,
    },
    {
      ...createElement({
        type: 'freehand',
        box,
        points: [
          { x: 0, y: 0 },
          { x: 40, y: 20 },
          { x: 120, y: 80 },
        ],
      }),
      id: 'freehand-1',
      order: 60,
    },
    {
      ...createElement({
        type: 'text',
        box,
        text: 'Hello board',
      }),
      id: 'text-1',
      order: 70,
    },
    {
      ...createElement({
        type: 'sticky',
        box,
        text: 'Sticky note',
      }),
      id: 'sticky-1',
      order: 80,
    },
  ]
}

describe('export renderer', () => {
  it('renders text formatting in SVG and PDF', async () => {
    const element = createElement({
      type: 'text',
      box: { x: 0, y: 0, width: 220, height: 24 },
      text: 'Formatted text',
      style: {
        ...DEFAULT_STYLE,
        bold: true,
        italic: true,
        underline: true,
        highlight: true,
      },
    })
    const { svg } = renderSvg([element], { transparent: true })
    expect(svg).toContain(
      'font-weight="bold" font-style="italic" text-decoration="underline"',
    )
    expect(svg).toContain('fill="#fde68a"/><text')

    const pdf = await renderPdf([element], { transparent: true }).text()
    expect(pdf).toContain('/BaseFont /Helvetica-BoldOblique')
    expect(pdf).toContain('/F4 18 Tf')
    expect(pdf).toMatch(/re f\nBT[\s\S]*\(Formatted text\) Tj\nET\n[^\n]+ re f/)
  })

  it('renders every element type as vector SVG with padding and background', () => {
    const elements = sampleElements()
    const result = renderSvg(elements, { background: '#ff00aa' })
    expect(result.width).toBe(Math.ceil(result.bounds.width + 48))
    expect(result.height).toBe(Math.ceil(result.bounds.height + 48))
    expect(result.bounds.width).toBeGreaterThan(120)
    expect(result.svg).toContain(
      'viewBox="' +
        (result.bounds.x - 24) +
        ' ' +
        (result.bounds.y - 24) +
        ' ' +
        result.width +
        ' ' +
        result.height +
        '"',
    )
    expect(result.svg).toContain('fill="#ff00aa"')
    expect(result.svg).toContain('<polyline')
    expect(result.svg).toContain('<polygon')
    expect(result.svg).toContain('<ellipse')
    expect(result.svg).toContain('<rect')
    expect(result.svg).toContain('rotate(45 ')
    expect(result.svg).toContain('Hello board')
    expect(result.svg).toContain('>Sticky</tspan>')
    expect(result.svg).toContain('>note</tspan>')
    expect(result.svg).not.toContain('canvas-grid')
  })

  it('omits the background when transparent is requested', () => {
    const result = renderSvg(sampleElements(), {
      transparent: true,
      background: '#ff00aa',
    })
    expect(result.svg).not.toContain('#ff00aa')
    expect(result.svg).toContain('<svg')
  })

  it('rejects empty exports', () => {
    expect(() => renderSvg([])).toThrow(ExportError)
    expect(() => renderPdf([])).toThrow(ExportError)
  })

  it('enforces raster export size limits', () => {
    expect(exportDimensions({ width: 1000, height: 500 }, 2)).toEqual({
      width: 2000,
      height: 1000,
    })
    expect(() => exportDimensions({ width: 6000, height: 5000 }, 2)).toThrow(
      ExportError,
    )
    expect(() => exportDimensions({ width: 14000, height: 10 }, 1)).toThrow(
      ExportError,
    )
  })

  it('renders a valid self-contained vector PDF with all element types', async () => {
    const blob = renderPdf(sampleElements(), { background: '#ff00aa' })
    const text = await blob.text()
    expect(blob.type).toBe('application/pdf')
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(text).toContain('/Type /Catalog')
    expect(text).toContain('/BaseFont /Helvetica')
    expect(text).toContain('1 0 0.6667 rg')
    expect(text).toContain('(Hello board) Tj')
    expect(text).toContain('(Sticky) Tj')
    expect(text).toContain('(note) Tj')
    expect(text).toMatch(/\/Length \d+/)
    expect(text).toContain('startxref')
    expect(text).toContain('%%EOF')
    expect(text).not.toContain('NaN')
    expect(text).not.toContain('undefined')
  })

  it('omits the PDF background fill when transparent', async () => {
    const withBackground = await renderPdf(sampleElements()).text()
    const transparent = await renderPdf(sampleElements(), {
      transparent: true,
    }).text()
    expect(withBackground).toContain('1 1 1 rg')
    expect(transparent).not.toContain('1 1 1 rg')
  })

  it('scales oversized PDF pages down to the format limit', async () => {
    const big = {
      ...createElement({
        type: 'rectangle',
        box: { x: 0, y: 0, width: 20000, height: 10000 },
      }),
      id: 'big-1',
      order: 10,
    }
    const text = await renderPdf([big]).text()
    expect(text).toContain('/MediaBox [0 0 14400 ')
    expect(text).not.toContain('NaN')
  })

  it('escapes XML characters in SVG and PDF text', async () => {
    const element = {
      ...createElement({
        type: 'text',
        box: { x: 0, y: 0, width: 800, height: 80 },
        text: 'Hello <world> & "friends"',
      }),
      id: 'text-1',
      order: 10,
    }
    const svg = renderSvg([element]).svg
    expect(svg).toContain('Hello &lt;world&gt; &amp; &quot;friends&quot;')
    const pdf = await renderPdf([element]).text()
    expect(pdf).toContain('(Hello <world> & "friends") Tj')
  })

  it('escapes non-ASCII text safely in PDF content streams', async () => {
    const element = {
      ...createElement({
        type: 'text',
        box: { x: 0, y: 0, width: 800, height: 80 },
        text: 'Café — “quote”',
      }),
      id: 'text-1',
      order: 10,
    }
    const text = await renderPdf([element]).text()
    expect(text).toContain('Caf' + String.fromCharCode(92) + '351')
    expect(text).toContain('?')
  })
})
