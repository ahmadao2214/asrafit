import { useLayoutEffect, useMemo } from 'react'
import { StyleSheet } from 'react-native'
import {
  Canvas,
  Picture,
  PointMode,
  Skia,
  createPicture,
  type SkCanvas,
  type SkPicture,
  type SkPoint,
} from '@shopify/react-native-skia'
import { useSharedValue } from 'react-native-reanimated'
import {
  BUMP_COLORS,
  drawAthleteFist,
  drawBurst,
  drawCoachFist,
  drawKnuckleChalk,
  type BumpPart,
  type BumpPlay,
} from '../../lib/bump'
import type { Pen } from '../../lib/boardInk'
import type { SkinTone } from '../../lib/exerciseFigure/skinTone'
import type { Scheme } from '../../lib/sportTokens'
import { skiaPen } from '../boardInk/skiaPen'
import type { BumpCanvasProps } from './bumpCanvasProps'

const blank = createPicture(() => {})
/** Every part's own drawing fits in this, the long forearms included. */
const PART_BOUNDS = Skia.XYWHRect(-1700, -400, 2200, 800)
/** Grains are drawn in this many sizes, so a whole cloud takes a dozen calls. */
const GRAIN_SIZES = 6
/** Half the width of the biggest grain, in the drawing's units. */
const BIGGEST_GRAIN = 1.87

/** Flat shapes with plain lines on both boards: no chalk edge, no chisel tip. */
const record = (draw: (pen: Pen) => void) =>
  createPicture(
    (canvas) => draw(skiaPen(canvas, { scheme: 'chalkboard', detail: 1, extra: 0 })),
    PART_BOUNDS
  )

/** Every part as a picture, drawn once and then only moved. */
function partPictures(scheme: Scheme, tone: SkinTone) {
  const chalk = new Map<number, SkPicture>()
  const fixed = {
    burst: record((pen) => drawBurst(pen, scheme)),
    coach: record((pen) => drawCoachFist(pen, scheme)),
    athlete: record((pen) => drawAthleteFist(pen, scheme, tone)),
  }
  return (part: BumpPart, knuckleChalk: number): SkPicture => {
    if (part !== 'knuckles') return fixed[part]
    let picture = chalk.get(knuckleChalk)
    if (!picture) {
      picture = record((pen) => drawKnuckleChalk(pen, scheme, knuckleChalk))
      chalk.set(knuckleChalk, picture)
    }
    return picture
  }
}

/** Draws the grains of one size and shade together. The points are kept and moved, not remade. */
function grainPainter() {
  const points: { x: number; y: number }[] = []
  const groups: SkPoint[][] = Array.from({ length: GRAIN_SIZES * 2 }, () => [])
  const paint = Skia.Paint()
  paint.setAntiAlias(true)
  return (canvas: SkCanvas, { dust }: BumpPlay, scale: number, colors: readonly string[]) => {
    for (const group of groups) group.length = 0
    const step = (BIGGEST_GRAIN * scale) / GRAIN_SIZES
    dust.eachGrain((i, half) => {
      const point = (points[i] ??= { x: 0, y: 0 })
      point.x = dust.x[i]
      point.y = dust.y[i]
      const size = Math.min(GRAIN_SIZES - 1, Math.floor(half / step))
      groups[dust.shaded[i] * GRAIN_SIZES + size].push(point)
    })
    for (const shaded of [1, 0]) {
      paint.setColor(Skia.Color(colors[shaded]))
      dust.eachCore((x, y, radius) =>
        canvas.drawCircle(x + shaded * 4, y + shaded * 6, radius, paint)
      )
    }
    for (const shaded of [1, 0]) {
      paint.setColor(Skia.Color(colors[shaded]))
      for (let size = 0; size < GRAIN_SIZES; size++) {
        const group = groups[shaded * GRAIN_SIZES + size]
        if (!group.length) continue
        paint.setStrokeWidth((size + 0.5) * step * 2)
        canvas.drawPoints(PointMode.Points, group, paint)
      }
    }
  }
}

/** The Bump in Skia. The browser's is BumpCanvas.web.tsx. */
export function BumpCanvas({ width, height, scheme, tone, drawRef }: BumpCanvasProps) {
  // The UI thread may still hold an earlier picture, so none is disposed here
  const picture = useSharedValue<SkPicture>(blank)
  const parts = useMemo(() => partPictures(scheme, tone), [scheme, tone])
  const paintGrains = useMemo(() => grainPainter(), [])

  useLayoutEffect(() => {
    drawRef.current = (play) => {
      picture.set(
        createPicture(
          (canvas) => {
            for (const { part, x, y, angle, scaleX, scaleY } of play.placements()) {
              canvas.save()
              canvas.translate(x, y)
              canvas.rotate((angle * 180) / Math.PI, 0, 0)
              canvas.scale(scaleX, scaleY)
              canvas.drawPicture(parts(part, play.knuckleChalk))
              canvas.restore()
            }
            paintGrains(canvas, play, play.scale, BUMP_COLORS[scheme].dust)
          },
          { width, height }
        )
      )
    }
    return () => {
      drawRef.current = null
    }
  }, [drawRef, picture, parts, paintGrains, scheme, width, height])

  return (
    <Canvas style={[StyleSheet.absoluteFill, { width, height }]} pointerEvents="none">
      <Picture picture={picture} />
    </Canvas>
  )
}
