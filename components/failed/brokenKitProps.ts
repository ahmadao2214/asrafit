import { useEffect, useRef } from 'react'
import { KIT_FIX_MS, KIT_REST_MS, type KitMoment } from '../../lib/brokenKit'
import { captureBoundaryError } from '../../lib/sentry'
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

/**
 * Calls `draw` for every frame until the picture comes to rest, or once when
 * it holds still. A drawing that throws is reported and left as it was: this is
 * the error screen, and its words and buttons matter more than its picture.
 */
export function useKitFrames(
  draw: (moment: KitMoment) => void,
  { fixing, still }: Pick<BrokenKitProps, 'fixing' | 'still'>
): void {
  /** When the kit broke or its mend began. A resize carries on from there. */
  const began = useRef<{ fixing: boolean; at: number } | null>(null)
  const opened = useRef<number | null>(null)
  const broken = useRef(false)
  useEffect(() => {
    /** Draws one moment, and says whether another would look different. */
    const show = (ms: number, clock: number): boolean => {
      if (broken.current) return false
      // Only a kit with something still moving, like water, asks for the clock at rest
      let moves = ms < KIT_REST_MS
      const moment: KitMoment = {
        ms,
        fixing,
        still,
        get clock() {
          moves = true
          return clock
        },
      }
      try {
        draw(moment)
      } catch (error) {
        broken.current = true
        captureBoundaryError(error instanceof Error ? error : new Error(String(error)), {
          boundary: 'broken-kit',
        })
        return false
      }
      return moves
    }
    if (still) {
      show(KIT_REST_MS, 0)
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
      if (show(ms, time - start)) frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [draw, fixing, still])
}
