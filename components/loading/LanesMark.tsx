import { useEffect, useMemo } from 'react'
import { StyleSheet } from 'react-native'
import {
  Canvas,
  PaintStyle,
  Picture,
  Skia,
  StrokeCap,
  StrokeJoin,
  createPicture,
  type SkCanvas,
  type SkPath,
} from '@shopify/react-native-skia'
import {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { BOARD_INK, rgba } from '../../lib/boardInk'
import {
  LANES_LINE,
  LANES_LOOP_MS,
  LANES_PASSES,
  laneSpan,
  lanesFill,
  lanesPlan,
  speckAt,
  type ChalkSpeck,
  type LaneStroke,
} from '../../lib/loadingLanes'
import type { Scheme, SportSlug } from '../../lib/sportTokens'
import { chalkTooth, inkInChalk, strokeWithNib, type ChalkTooth } from '../boardInk/skiaInk'
import { lanesLayout, SMUDGE_PASSES, smudgeStroke, type LanesMarkProps } from './lanesMarkProps'

type InkColors = (typeof BOARD_INK)[Scheme]

/** Everything one frame needs, worked out before the first: the UI thread only draws. */
interface Drawing {
  lines: readonly (Pick<LaneStroke, 'length' | 'from' | 'rate' | 'lane' | 'fine'> & {
    path: SkPath
  })[]
  fills: readonly SkPath[]
  dust: readonly ChalkSpeck[]
  travel: number
  colors: InkColors
  chalk: boolean
  tooth: ChalkTooth
  layout: ReturnType<typeof lanesLayout>
  detail: number
}

const parsed = new Map<string, SkPath | null>()
function pathOf(d: string): SkPath | null {
  let path = parsed.get(d)
  if (path === undefined) parsed.set(d, (path = Skia.Path.MakeFromSVGString(d)))
  return path
}

function drawingFor(
  sport: SportSlug | null,
  scheme: Scheme,
  layout: Drawing['layout'],
  detail: number
): Drawing {
  const plan = lanesPlan(sport)
  const chalk = scheme === 'chalkboard'
  return {
    lines: plan.strokes.flatMap(({ d, length, from, rate, lane, fine }) => {
      const path = pathOf(d)
      return path ? [{ path, length, from, rate, lane, fine }] : []
    }),
    fills: plan.fills.flatMap((d) => pathOf(d) ?? []),
    dust: chalk && detail === 1 ? plan.dust : [],
    travel: plan.travel,
    colors: BOARD_INK[scheme],
    chalk,
    tooth: chalk ? chalkTooth(detail) : null,
    layout,
    detail,
  }
}

function linePaint() {
  'worklet'
  const paint = Skia.Paint()
  paint.setAntiAlias(true)
  paint.setStyle(PaintStyle.Stroke)
  paint.setStrokeCap(StrokeCap.Round)
  paint.setStrokeJoin(StrokeJoin.Round)
  return paint
}

/** The lines at `ms` in the loop, or all of them, finished, for null. */
function drawLines(canvas: SkCanvas, drawing: Drawing, ms: number | null, extra: number): void {
  'worklet'
  const { lines, fills, travel, colors, chalk, layout, detail } = drawing
  const { scale } = layout
  const paint = linePaint()
  const stroke = (path: SkPath) => {
    if (chalk) {
      canvas.drawPath(path, paint)
      return
    }
    strokeWithNib(canvas, LANES_LINE, scale, 0, detail, (width) => {
      paint.setStrokeWidth(width)
      canvas.drawPath(path, paint)
    })
  }
  if (chalk) paint.setStrokeWidth((LANES_LINE + extra) / scale)
  canvas.save()
  canvas.translate(layout.x, layout.y)
  canvas.scale(scale, scale)
  if (ms === null) {
    for (const line of lines) {
      paint.setColor(Skia.Color(rgba(line.lane ? colors.ink : colors.mark)))
      stroke(line.path)
    }
  } else {
    for (let pass = 0; pass < LANES_PASSES.length; pass++) {
      paint.setColor(Skia.Color(rgba(colors[LANES_PASSES[pass]])))
      for (const line of lines) {
        const [from, to] = laneSpan(line, travel, pass, ms)
        if (to - from < 0.05) continue
        // One dash as long as the stretch, pushed along to where it starts
        const gap = line.length + 10
        paint.setPathEffect(Skia.PathEffect.MakeDash([to - from, gap], to - from + gap - from))
        stroke(line.path)
      }
    }
  }
  const fill = ms === null ? 1 : lanesFill(ms)
  if (fill > 0 && fills.length) {
    const solid = Skia.Paint()
    solid.setAntiAlias(true)
    solid.setColor(Skia.Color(rgba(colors.mark, fill)))
    for (const path of fills) canvas.drawPath(path, solid)
  }
  canvas.restore()
}

function drawDust(canvas: SkCanvas, { dust, colors, layout }: Drawing, ms: number): void {
  'worklet'
  const paint = Skia.Paint()
  for (const speck of dust) {
    const now = speckAt(speck, ms)
    if (!now) continue
    paint.setColor(Skia.Color(rgba(colors[speck.color], now.alpha)))
    canvas.drawRect(
      Skia.XYWHRect(
        layout.x + speck.x * layout.scale + now.x,
        layout.y + speck.y * layout.scale + now.y,
        speck.size,
        speck.size * 0.8
      ),
      paint
    )
  }
}

function drawMark(canvas: SkCanvas, drawing: Drawing, ms: number | null): void {
  'worklet'
  const { region } = drawing.layout
  if (drawing.chalk) {
    inkInChalk(
      canvas,
      Skia.XYWHRect(region.x, region.y, region.width, region.height),
      drawing.tooth,
      drawing.detail,
      (sheet, extra) => {
        'worklet'
        drawLines(sheet, drawing, ms, extra)
      }
    )
  } else {
    drawLines(canvas, drawing, ms, 0)
  }
  if (ms !== null) drawDust(canvas, drawing, ms)
}

function drawSmudge(canvas: SkCanvas, scheme: Scheme, drawing: Drawing): void {
  const { lines, colors, layout, detail } = drawing
  const paint = linePaint()
  canvas.save()
  canvas.translate(layout.x, layout.y)
  canvas.scale(layout.scale, layout.scale)
  for (let pass = 0; pass < SMUDGE_PASSES; pass++) {
    const { color, width, alpha } = smudgeStroke(scheme, pass)
    for (const line of lines) {
      if (line.lane) continue
      const share = line.fine ? 0.5 : 1
      paint.setColor(Skia.Color(rgba(colors[color], alpha * share)))
      paint.setStrokeWidth((width * detail * share) / layout.scale)
      canvas.drawPath(line.path, paint)
    }
  }
  canvas.restore()
}

/**
 * The loading mark, drawn line by line on the board. Every frame is recorded on
 * the UI thread, so the pen keeps moving while JavaScript is busy with the data
 * this waits for. The browser's is LanesMark.web.tsx.
 */
export function LanesMark({
  sport,
  scheme,
  width,
  height,
  size,
  centerY,
  startMs = 0,
  still = false,
  detail = 1,
}: LanesMarkProps) {
  const drawing = useMemo(
    () => drawingFor(sport, scheme, lanesLayout({ width, size, centerY }), detail),
    [sport, scheme, width, size, centerY, detail]
  )
  const smudge = useMemo(
    () => createPicture((canvas) => drawSmudge(canvas, scheme, drawing), { width, height }),
    [scheme, drawing, width, height]
  )
  const ms = useSharedValue(startMs % LANES_LOOP_MS)
  useEffect(() => {
    if (still) return
    const linear = (duration: number) => ({
      duration,
      easing: Easing.linear,
      // Reanimated keeps the setting it read at startup; `still` is the current one.
      reduceMotion: ReduceMotion.Never,
    })
    // Finish the loop it came in on, then go round from a clean board
    ms.value = withSequence(
      ReduceMotion.Never,
      withTiming(LANES_LOOP_MS, linear(LANES_LOOP_MS - ms.value)),
      withTiming(0, linear(0)),
      withRepeat(
        withTiming(LANES_LOOP_MS, linear(LANES_LOOP_MS)),
        -1,
        false,
        undefined,
        ReduceMotion.Never
      )
    )
    return () => cancelAnimation(ms)
  }, [still, ms])

  const picture = useDerivedValue(() => {
    const now = ms.value
    return createPicture(
      (canvas) => {
        'worklet'
        drawMark(canvas, drawing, still ? null : now)
      },
      Skia.XYWHRect(0, 0, width, height)
    )
  }, [drawing, still, width, height])

  return (
    <>
      <Canvas
        style={[StyleSheet.absoluteFill, { width, height }]}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Picture picture={smudge} />
      </Canvas>
      <Canvas
        testID="loading-lanes"
        style={[StyleSheet.absoluteFill, { width, height }]}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Picture picture={picture} />
      </Canvas>
    </>
  )
}
