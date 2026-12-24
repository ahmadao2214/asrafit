import { useLayoutEffect, useRef } from 'react'
import { sizeCanvas } from '../boardInk/webInk'
import { webPen } from '../boardInk/webPen'
import type { PenCanvasProps } from './penCanvasProps'

/** Flat shapes on the browser's canvas, over its parent. Native's is PenCanvas.tsx. */
export function PenCanvas({ width, height, drawRef }: PenCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    drawRef.current = (paint) => {
      const context = ref.current && sizeCanvas(ref.current, width, height)
      if (!context) return
      context.clearRect(0, 0, width, height)
      paint(webPen(context, { scheme: 'chalkboard', detail: 1, extra: 0 }))
    }
    return () => {
      drawRef.current = null
    }
  }, [drawRef, width, height])
  return (
    <canvas
      ref={ref}
      aria-hidden
      style={{ position: 'absolute', left: 0, top: 0, width, height, pointerEvents: 'none' }}
    />
  )
}
