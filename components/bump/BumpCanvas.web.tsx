import { useLayoutEffect, useRef } from 'react'
import {
  BUMP_COLORS,
  drawAthleteFist,
  drawBurst,
  drawCoachFist,
  drawKnuckleChalk,
  type BumpPlay,
} from '../../lib/bump'
import { sizeCanvas } from '../boardInk/webInk'
import { webPen } from '../boardInk/webPen'
import type { BumpCanvasProps } from './bumpCanvasProps'

function paintDust(
  context: CanvasRenderingContext2D,
  { dust }: BumpPlay,
  colors: readonly string[]
) {
  for (const shaded of [1, 0]) {
    context.fillStyle = colors[shaded]
    dust.eachCore((x, y, radius) => {
      context.beginPath()
      context.arc(x + shaded * 4, y + shaded * 6, radius, 0, Math.PI * 2)
      context.fill()
    })
  }
  for (const shaded of [1, 0]) {
    context.fillStyle = colors[shaded]
    dust.eachGrain((i, half) => {
      if (dust.shaded[i] === shaded)
        context.fillRect(dust.x[i] - half, dust.y[i] - half, half * 2, half * 2)
    })
  }
}

/** The Bump on the browser's canvas. Native's is BumpCanvas.tsx. */
export function BumpCanvas({ width, height, scheme, tone, drawRef }: BumpCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    drawRef.current = (play) => {
      const context = ref.current && sizeCanvas(ref.current, width, height)
      if (!context) return
      context.clearRect(0, 0, width, height)
      // Flat shapes with plain lines on both boards: no chalk edge, no chisel tip
      const pen = webPen(context, {
        scheme: 'chalkboard',
        detail: 1,
        extra: 0,
      })
      const parts = {
        burst: () => drawBurst(pen, scheme),
        coach: () => drawCoachFist(pen, scheme),
        athlete: () => drawAthleteFist(pen, scheme, tone),
        knuckles: () => drawKnuckleChalk(pen, scheme, play.knuckleChalk),
      }
      for (const { part, x, y, angle, scaleX, scaleY } of play.placements()) {
        context.save()
        context.translate(x, y)
        context.rotate(angle)
        context.scale(scaleX, scaleY)
        parts[part]()
        context.restore()
      }
      paintDust(context, play, BUMP_COLORS[scheme].dust)
    }
    return () => {
      drawRef.current = null
    }
  }, [drawRef, scheme, tone, width, height])
  return (
    <canvas
      ref={ref}
      aria-hidden
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width,
        height,
        pointerEvents: 'none',
      }}
    />
  )
}
