import { Arrow, Ellipse, Group, Line, Rect, Text } from 'react-konva'
import {
  TEXT_LINE_HEIGHT,
  glassFill,
  isLinear,
  isTextual,
  type CanvasElement,
} from './element-model'
import {
  textFontStyle,
  textHighlightColor,
  textHighlightRects,
  wrapTextLines,
} from './text-metrics'

const STICKY_PADDING = 12

function flatten(points: { x: number; y: number }[]) {
  return points.flatMap((point) => [point.x, point.y])
}

function ElementBody({ element }: { element: CanvasElement }) {
  const { width, height, style } = element

  if (isLinear(element)) {
    const points = flatten(element.points)
    if (element.type === 'arrow') {
      return (
        <Arrow
          points={points}
          stroke={style.stroke}
          fill={style.stroke}
          strokeWidth={style.strokeWidth}
          pointerLength={Math.max(8, style.strokeWidth * 3.5)}
          pointerWidth={Math.max(8, style.strokeWidth * 3)}
          lineCap="round"
          lineJoin="round"
          listening={false}
        />
      )
    }
    return (
      <Line
        points={points}
        stroke={style.stroke}
        strokeWidth={style.strokeWidth}
        lineCap="round"
        lineJoin="round"
        listening={false}
      />
    )
  }

  if (isTextual(element)) {
    const sticky = element.type === 'sticky'
    const padding = sticky ? STICKY_PADDING : 0
    const textWidth = Math.max(1, width - padding * 2)
    const textHeight = Math.max(1, height - padding * 2)
    return (
      <>
        {sticky && (
          <Rect
            width={width}
            height={height}
            fill={style.fill}
            stroke={style.stroke}
            strokeWidth={style.strokeWidth}
            cornerRadius={10}
            listening={false}
          />
        )}
        {style.highlight && (
          <Group
            x={padding}
            y={padding}
            clipWidth={textWidth}
            clipHeight={textHeight}
          >
            {textHighlightRects(
              wrapTextLines(element.text, textWidth, style),
              textWidth,
              style,
            ).map((rect) => (
              <Rect
                key={rect.y}
                {...rect}
                fill={textHighlightColor(style)}
                listening={false}
              />
            ))}
          </Group>
        )}
        <Text
          text={element.text || ' '}
          x={padding}
          y={padding}
          width={textWidth}
          {...(sticky
            ? {
                height: textHeight,
                verticalAlign: 'top' as const,
              }
            : {})}
          fontSize={style.fontSize}
          fontFamily={style.fontFamily}
          fontStyle={textFontStyle(style)}
          textDecoration={style.underline ? 'underline' : ''}
          align={style.textAlign}
          fill={style.stroke}
          lineHeight={TEXT_LINE_HEIGHT}
          wrap="word"
          listening={false}
        />
      </>
    )
  }

  if (element.type === 'ellipse') {
    return (
      <Ellipse
        x={width / 2}
        y={height / 2}
        radiusX={Math.max(0, width / 2)}
        radiusY={Math.max(0, height / 2)}
        fill={glassFill(style.fill)}
        stroke={style.stroke}
        strokeWidth={style.strokeWidth}
        listening={false}
      />
    )
  }

  if (element.type === 'diamond') {
    return (
      <Line
        points={[
          width / 2,
          0,
          width,
          height / 2,
          width / 2,
          height,
          0,
          height / 2,
        ]}
        closed
        fill={glassFill(style.fill)}
        stroke={style.stroke}
        strokeWidth={style.strokeWidth}
        lineJoin="round"
        listening={false}
      />
    )
  }

  return (
    <Rect
      width={width}
      height={height}
      fill={glassFill(style.fill)}
      stroke={style.stroke}
      strokeWidth={style.strokeWidth}
      cornerRadius={4}
      listening={false}
    />
  )
}

export function ElementShape({ element }: { element: CanvasElement }) {
  const center = {
    x: element.x + element.width / 2,
    y: element.y + element.height / 2,
  }
  return (
    <Group
      x={center.x}
      y={center.y}
      rotation={(element.rotation * 180) / Math.PI}
      offsetX={element.width / 2}
      offsetY={element.height / 2}
      opacity={element.style.opacity}
      listening={false}
    >
      <ElementBody element={element} />
    </Group>
  )
}
