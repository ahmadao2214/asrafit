import { useEffect, useRef } from 'react'
import { MAX_FIGURE_PIXEL_RATIO } from '../exercise-figure/ExerciseFigure'
import type { WebglToyProps } from './webglToyProps'

type RendererModule = typeof import('../../lib/historyToys/webglRenderer')

export const canUseWebgl = () => typeof WebGL2RenderingContext !== 'undefined'

/** The scene in a browser that has no WebGPU, looking the same. */
export function WebglToy({ stage, width, height, running, advanceTo, onError }: WebglToyProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  /** Draws one frame. Null until there is a renderer. */
  const drawRef = useRef<((seconds: number) => void) | null>(null)
  const failed = useRef(onError)
  useEffect(() => {
    failed.current = onError
  })

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_FIGURE_PIXEL_RATIO)
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    const { createWebglRenderer } = require('../../lib/historyToys/webglRenderer') as RendererModule
    const renderer = createWebglRenderer(canvas, stage)
    if (!renderer) {
      failed.current(new Error('No WebGL2'))
      return
    }
    const lost = () => failed.current(new Error('WebGL context lost'))
    canvas.addEventListener('webglcontextlost', lost)
    drawRef.current = (seconds) => {
      advanceTo(seconds)
      renderer.render()
    }
    return () => {
      drawRef.current = null
      canvas.removeEventListener('webglcontextlost', lost)
      renderer.destroy()
      // Lets the drawing buffer go now, not when the browser gets round to the canvas
      canvas.width = 0
      canvas.height = 0
    }
  }, [stage, width, height, advanceTo])

  useEffect(() => {
    let frame = 0
    let start: number | null = null
    const draw = (seconds: number) => {
      try {
        drawRef.current?.(seconds)
        return true
      } catch (error) {
        failed.current(error instanceof Error ? error : new Error(String(error)))
        return false
      }
    }
    const tick = (now: number) => {
      start ??= now
      if (draw((now - start) / 1000)) frame = requestAnimationFrame(tick)
    }
    if (running) frame = requestAnimationFrame(tick)
    else draw(0)
    return () => cancelAnimationFrame(frame)
  }, [running, stage, width, height, advanceTo])

  return <canvas ref={canvasRef} aria-hidden style={{ display: 'block', width, height }} />
}
