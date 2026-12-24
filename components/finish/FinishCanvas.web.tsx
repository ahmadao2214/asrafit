import { useLayoutEffect, useRef } from 'react'
import { FINISH_COLORS, type ChalkDust } from '../../lib/finish'
import { sizeCanvas } from '../boardInk/webInk'
import { webPen } from '../boardInk/webPen'
import type { FinishCanvasProps } from './finishCanvasProps'

function paintDust(context: CanvasRenderingContext2D, dust: ChalkDust, colors: readonly string[]) {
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

/** A finish on the browser's canvas. Native's is FinishCanvas.tsx. */
export function FinishCanvas({ width, height, scheme, tone, drawRef }: FinishCanvasProps) {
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
      for (const layer of play.layers()) {
        const { x = 0, y = 0, angle = 0, scaleX = 1, scaleY = 1 } = layer
        context.save()
        context.translate(x, y)
        context.rotate(angle)
        context.scale(scaleX, scaleY)
        layer.draw(pen, { scheme, tone })
        context.restore()
      }
      if (play.dust) paintDust(context, play.dust, FINISH_COLORS[scheme].dust)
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
