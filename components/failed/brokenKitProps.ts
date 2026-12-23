import { useEffect, useRef } from 'react'
import { KIT_FIX_MS, type KitMoment } from '../../lib/brokenKit'
import type { Scheme, SportSlug } from '../../lib/sportTokens'

export interface BrokenKitProps {
  sport: SportSlug
  scheme: Scheme
  /** The room for the drawing, in points. The floor is a little above its foot. */
  width: number
  height: number
  /** The CSS color it stands on. */
  ground: string
  /** Mends the kit, from the moment this turns true. */
  fixing: boolean
  /** Holds the finished picture, for Reduce Motion or a screen that is behind another. */
  still: boolean
}

/** Room under the floor for the chalk's grains. */
export const UNDER_FLOOR = 12

/** The mend runs this much faster than it was drawn: the athlete is waiting for it. */
const FIX_SPEED = 1.6
/** How long a mend shows, with a beat at the end to see the kit whole. */
export const FIX_SHOWS_MS = Math.round(KIT_FIX_MS / FIX_SPEED + 100)

/** Calls `draw` for every frame, or once when the picture holds still. */
export function useKitFrames(
  draw: (moment: KitMoment) => void,
  { fixing, still }: Pick<BrokenKitProps, 'fixing' | 'still'>
): void {
  /** When the kit broke or its mend began. A resize carries on from there. */
  const began = useRef<{ fixing: boolean; at: number } | null>(null)
  const opened = useRef<number | null>(null)
  useEffect(() => {
    if (still) {
      draw({ ms: KIT_FIX_MS, fixing, clock: 0, still: true })
      return
    }
    const now = performance.now()
    const start = (opened.current ??= now)
    if (began.current?.fixing !== fixing) began.current = { fixing, at: now }
    const from = began.current?.at ?? now
    let frame = 0
    const tick = () => {
      const time = performance.now()
      const ms = (time - from) * (fixing ? FIX_SPEED : 1)
      draw({ ms, fixing, clock: time - start, still: false })
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [draw, fixing, still])
}
