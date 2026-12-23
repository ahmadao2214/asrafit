import { useCallback, useMemo, useRef } from 'react'
import { BOARD_INK } from '../../lib/boardInk'
import { drawBrokenKit, type KitMoment } from '../../lib/brokenKit'
import { createInk, sizeCanvas } from '../boardInk/webInk'
import { webPen } from '../boardInk/webPen'
import { UNDER_FLOOR, useKitFrames, type BrokenKitProps } from './brokenKitProps'

/** The sport's kit, broken, drawn on the board. Native's is BrokenKit.tsx. */
export function BrokenKit({ sport, scheme, width, height, ground, fixing, still }: BrokenKitProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const ink = useMemo(() => createInk(scheme), [scheme])
  const draw = useCallback(
    (moment: KitMoment) => {
      const context = ref.current && sizeCanvas(ref.current, width, height)
      if (!context) return
      const board = { width, floor: height - UNDER_FLOOR, colors: BOARD_INK[scheme], ground }
      context.clearRect(0, 0, width, height)
      ink(context, { x: 0, y: 0, width, height }, 1, (sheet, extra) =>
        drawBrokenKit(webPen(sheet, { scheme, detail: 1, extra }), sport, board, moment)
      )
    },
    [sport, scheme, width, height, ground, ink]
  )
  useKitFrames(draw, { fixing, still })
  return (
    <canvas
      ref={ref}
      aria-hidden
      data-testid="broken-kit"
      style={{ position: 'absolute', left: 0, top: 0, width, height, pointerEvents: 'none' }}
    />
  )
}
