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
import { FINISH_COLORS, type ChalkDust, type FinishPaint, type Layer } from '../../lib/finish'
import { skiaPen } from '../boardInk/skiaPen'
import type { FinishCanvasProps } from './finishCanvasProps'

const blank = createPicture(() => {})
/** Every part's own drawing fits in this, the long forearms and the floor included. */
const LAYER_BOUNDS = Skia.XYWHRect(-3000, -3000, 6000, 6000)
/** Grains are drawn in this many sizes, so a whole cloud takes a dozen calls. */
const GRAIN_SIZES = 6
/** Half the width of the biggest grain, in the drawing's units. */
const BIGGEST_GRAIN = 1.87

/** Flat shapes with plain lines on both boards: no chalk edge, no chisel tip. */
const penFor = (canvas: SkCanvas) => skiaPen(canvas, { scheme: 'chalkboard', detail: 1, extra: 0 })

/** Draws the parts, keeping the picture of each one that is the same as last time. */
function layerPainter(paint: FinishPaint) {
  const kept = new Map<string, { key: string | number; picture: SkPicture }>()
  const pictureOf = ({ name, key = 0, draw }: Layer) => {
    const last = kept.get(name)
    if (last?.key === key) return last.picture
    const picture = createPicture((canvas) => draw(penFor(canvas), paint), LAYER_BOUNDS)
    kept.set(name, { key, picture })
    return picture
  }
  return (canvas: SkCanvas, layers: readonly Layer[]) => {
    for (const layer of layers) {
      const { x = 0, y = 0, angle = 0, scaleX = 1, scaleY = 1 } = layer
      canvas.save()
      canvas.translate(x, y)
      canvas.rotate((angle * 180) / Math.PI, 0, 0)
      canvas.scale(scaleX, scaleY)
      if (layer.key === undefined) layer.draw(penFor(canvas), paint)
      else canvas.drawPicture(pictureOf(layer))
      canvas.restore()
    }
  }
}

/** Draws the grains of one size and shade together. The points are kept and moved, not remade. */
function grainPainter() {
  const points: { x: number; y: number }[] = []
  const groups: SkPoint[][] = Array.from({ length: GRAIN_SIZES * 2 }, () => [])
  const paint = Skia.Paint()
  paint.setAntiAlias(true)
  return (canvas: SkCanvas, dust: ChalkDust, scale: number, colors: readonly string[]) => {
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

/** A finish in Skia. The browser's is FinishCanvas.web.tsx. */
export function FinishCanvas({ width, height, scheme, tone, drawRef }: FinishCanvasProps) {
  // The UI thread may still hold an earlier picture, so none is disposed here
  const picture = useSharedValue<SkPicture>(blank)
  const paintLayers = useMemo(() => layerPainter({ scheme, tone }), [scheme, tone])
  const paintGrains = useMemo(() => grainPainter(), [])

  useLayoutEffect(() => {
    drawRef.current = (play) => {
      picture.set(
        createPicture(
          (canvas) => {
            paintLayers(canvas, play.layers())
            if (play.dust) paintGrains(canvas, play.dust, play.scale, FINISH_COLORS[scheme].dust)
          },
          { width, height }
        )
      )
    }
    return () => {
      drawRef.current = null
    }
  }, [drawRef, picture, paintLayers, paintGrains, scheme, width, height])

  return (
    <Canvas style={[StyleSheet.absoluteFill, { width, height }]} pointerEvents="none">
      <Picture picture={picture} />
    </Canvas>
  )
}
